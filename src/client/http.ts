import { SruHttpError } from '../sru/errors.ts';
import { getDefaultLogger, type Logger } from '../util/logger.ts';

export type FetchLike = (
  url: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string> },
) => Promise<Response>;

export interface HttpOptions {
  /** Defaults to the global `fetch`. */
  fetch?: FetchLike;
  /** Timeout of each single attempt (not of all retries plus backoff). Default 30 000. */
  timeoutMs?: number;
  /** Retries after the first attempt (network error, timeout, 429, 5xx). `0` switches retrying off. Default 3. */
  retries?: number;
  /** Delay before the first retry, doubled each time (a `Retry-After` header wins). Default 500. */
  retryDelayMs?: number;
  logger?: Logger;
  /** Cancels everything, including backoff sleeps. */
  signal?: AbortSignal;
}

const MAX_RETRY_DELAY_MS = 60_000;

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/** `Retry-After` as delay in ms: delta-seconds or an HTTP date. */
function retryAfterMs(header: string | null): number | undefined {
  if (header === null) {
    return undefined;
  }
  const seconds = Number(header);
  if (header.trim() !== '' && Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }
  const date = Date.parse(header);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * GETs `url` and returns the body as text (UTF-8, B7). Retries network errors, timeouts, 429 and 5xx with
 * exponential backoff. Other non-2xx, and 429/5xx after the last retry, throw `SruHttpError`.
 * @param callSignal extra signal for this call, combined with `options.signal`.
 */
export async function fetchText(url: string, options: HttpOptions = {}, callSignal?: AbortSignal): Promise<string> {
  const doFetch: FetchLike = options.fetch ?? ((u, init) => fetch(u, init));
  const timeoutMs = options.timeoutMs ?? 30_000;
  const retries = Math.max(0, options.retries ?? 3);
  const baseDelay = options.retryDelayMs ?? 500;
  const logger = options.logger ?? getDefaultLogger();
  const signals = [options.signal, callSignal].filter((s): s is AbortSignal => s !== undefined);
  const caller = signals.length === 0 ? undefined : AbortSignal.any(signals);

  for (let attempt = 0; ; attempt++) {
    caller?.throwIfAborted();
    logger.info(`GET ${url}${attempt > 0 ? ` (retry ${attempt}/${retries})` : ''}`);
    const attemptSignal = AbortSignal.any([...(caller ? [caller] : []), AbortSignal.timeout(timeoutMs)]);
    let delay = baseDelay * 2 ** attempt;
    let failure: unknown;
    try {
      const response = await doFetch(url, { signal: attemptSignal });
      const body = await response.text();
      if (response.ok) {
        return body;
      }
      failure = new SruHttpError(response.status, url, body);
      if (!isRetryableStatus(response.status)) {
        throw failure;
      }
      delay = retryAfterMs(response.headers.get('retry-after')) ?? delay;
    } catch (error) {
      if (caller?.aborted) {
        throw caller.reason;
      }
      if (error instanceof SruHttpError && !isRetryableStatus(error.status)) {
        throw error;
      }
      failure = error;
    }
    if (attempt >= retries) {
      throw failure;
    }
    delay = Math.min(delay, MAX_RETRY_DELAY_MS);
    logger.warn(
      `Request failed (${failure instanceof Error ? failure.message : String(failure)}); retrying in ${delay} ms`,
    );
    await sleep(delay, caller);
  }
}
