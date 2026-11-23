import { getDefaultLogger, type Logger } from './logger.ts';

export interface MapConcurrentOptions {
  /** Caller signal: aborting stops scheduling and rejects with `signal.reason`. */
  signal?: AbortSignal;
  logger?: Logger;
}

/**
 * Runs `fn` over `items` with at most `limit` calls in flight and returns the results in input order.
 *
 * On the first error the promise rejects with it and no new work starts. Tasks already running are not awaited, but
 * the `signal` passed to `fn` is aborted so they can cancel; their later failures are swallowed (logged at `debug`).
 * @throws RangeError if `limit` is not an integer ≥ 1.
 */
export function mapConcurrent<T, R>(
  items: Iterable<T>,
  limit: number,
  fn: (item: T, index: number, signal: AbortSignal) => R | Promise<R>,
  options: MapConcurrentOptions = {},
): Promise<R[]> {
  if (!Number.isInteger(limit) || limit < 1) {
    return Promise.reject(new RangeError(`limit must be an integer ≥ 1, got ${limit}`));
  }
  const external = options.signal;
  if (external?.aborted) {
    return Promise.reject(external.reason);
  }
  const logger = options.logger ?? getDefaultLogger();
  const controller = new AbortController();
  const signal = external === undefined ? controller.signal : AbortSignal.any([external, controller.signal]);

  return new Promise<R[]>((resolve, reject) => {
    const iterator = items[Symbol.iterator]();
    const results: R[] = [];
    let nextIndex = 0;
    let running = 0;
    let exhausted = false;
    let failed = false;

    const onExternalAbort = (): void => fail(external?.reason);
    const cleanup = (): void => external?.removeEventListener('abort', onExternalAbort);

    function fail(error: unknown): void {
      if (failed) {
        return;
      }
      failed = true;
      cleanup();
      controller.abort(error);
      reject(error);
    }

    function pump(): void {
      while (!failed && !exhausted && running < limit) {
        let step: IteratorResult<T>;
        try {
          step = iterator.next();
        } catch (error) {
          fail(error);
          return;
        }
        if (step.done) {
          exhausted = true;
          break;
        }
        const index = nextIndex++;
        running++;
        let task: Promise<R>;
        try {
          task = Promise.resolve(fn(step.value, index, signal));
        } catch (error) {
          task = Promise.reject(error);
        }
        task.then(
          (value) => {
            running--;
            if (!failed) {
              results[index] = value;
              pump();
            }
          },
          (error: unknown) => {
            running--;
            if (failed) {
              logger.debug('mapConcurrent: ignoring failure of an in-flight task after the first error', error);
            } else {
              fail(error);
            }
          },
        );
      }
      if (!failed && exhausted && running === 0) {
        cleanup();
        resolve(results);
      }
    }

    external?.addEventListener('abort', onExternalAbort, { once: true });
    pump();
  });
}
