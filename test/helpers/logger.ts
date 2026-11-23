import { getDefaultLogger, type Logger, setDefaultLogger } from '../../src/index.ts';

/** Runs `fn` with a default logger that records warnings; restores the previous logger afterwards. */
export function captureWarnings<T>(fn: () => T): { result: T; warnings: string[] } {
  const warnings: string[] = [];
  const previous = getDefaultLogger();
  const recording: Logger = {
    debug: () => {},
    info: () => {},
    warn: (message) => {
      warnings.push(message);
    },
    error: () => {},
  };
  setDefaultLogger(recording);
  try {
    return { result: fn(), warnings };
  } finally {
    setDefaultLogger(previous);
  }
}
