import type { Action, ActionContext, AttemptEvent } from './index';

export const HOA = Symbol.for('codeinkit.flows.hoa');

export interface HoaMeta {
  wrapper: string;
  inner: Action[];
  roles?: string[];
  options?: unknown;
}

export function getHoaMeta(fn: unknown): HoaMeta | undefined {
  if (typeof fn !== 'function') return undefined;
  return (fn as any)[HOA] as HoaMeta | undefined;
}

export function innermostAction(fn: Action): Action {
  let current = fn;
  for (;;) {
    const meta = getHoaMeta(current);
    if (!meta || !meta.inner.length) return current;
    current = meta.inner[0];
  }
}

export function defineHoa<A extends Action>(fn: A, meta: HoaMeta): A {
  const names = meta.inner.map((a) => (a && a.name) || 'anonymous').join(', ');
  Object.defineProperty(fn, 'name', { value: `${meta.wrapper}(${names})`, configurable: true });
  Object.defineProperty(fn, HOA, { value: meta, enumerable: false, configurable: true, writable: false });
  return fn;
}

/* ---------- helpers (duck-typed clock / random on the unsafe object) ---------- */

const jsonClone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

function now(unsafe: any): number {
  return unsafe && unsafe.clock && typeof unsafe.clock.now === 'function' ? unsafe.clock.now() : Date.now();
}

function random(unsafe: any): number {
  return unsafe && typeof unsafe.random === 'function' ? unsafe.random() : Math.random();
}

function sleep(unsafe: any, ms: number): Promise<void> {
  if (unsafe && unsafe.clock && typeof unsafe.clock.sleep === 'function') {
    return Promise.resolve(unsafe.clock.sleep(ms));
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function report(ctx: ActionContext | undefined, ev: AttemptEvent): void {
  if (ctx && typeof ctx.reportAttempt === 'function') ctx.reportAttempt(ev);
}

/* ---------- withRetry ---------- */

export interface RetryOptions {
  maxAttempts: number;
  backoffMs?: number;
  factor?: number;
  maxBackoffMs?: number;
  jitter?: boolean;
  retryOn?: (error: unknown, attempt: number) => boolean;
  idempotent: true | 'via-key';
}

/**
 * Delay in ms to wait after failed attempt number `attempt` (1-based).
 * With jitter (default) this is full jitter: rand() * min(maxBackoffMs, backoffMs * factor^(attempt-1)).
 */
export function backoffDelay(
  attempt: number,
  opts: Pick<RetryOptions, 'backoffMs' | 'factor' | 'maxBackoffMs' | 'jitter'>,
  rand: () => number
): number {
  const base = opts.backoffMs === undefined ? 100 : opts.backoffMs;
  const factor = opts.factor === undefined ? 2 : opts.factor;
  const max = opts.maxBackoffMs === undefined ? 5000 : opts.maxBackoffMs;
  const capped = Math.min(max, base * Math.pow(factor, attempt - 1));
  return opts.jitter === false ? capped : rand() * capped;
}

export function withRetry(action: Action, opts: RetryOptions): Action {
  if (!opts || typeof opts.maxAttempts !== 'number' || !Number.isInteger(opts.maxAttempts) || opts.maxAttempts < 1 || opts.maxAttempts > 10) {
    throw new Error('withRetry: maxAttempts must be an integer between 1 and 10');
  }
  if (opts.idempotent !== true && opts.idempotent !== 'via-key') {
    throw new Error("withRetry: `idempotent` is required (true | 'via-key'); retrying a non-idempotent action can repeat side effects");
  }

  const hoa: Action = async (data, unsafe, ctx) => {
    const snapshot = jsonClone(data);

    for (let attempt = 1; ; attempt++) {
      const start = now(unsafe);
      try {
        const result = await action(jsonClone(snapshot), unsafe, ctx);
        report(ctx, { wrapper: 'withRetry', inner: action, attempt, outcome: 'success', durationMs: now(unsafe) - start });
        return result;
      } catch (error) {
        report(ctx, { wrapper: 'withRetry', inner: action, attempt, outcome: 'error', error, durationMs: now(unsafe) - start });
        if (attempt >= opts.maxAttempts || (opts.retryOn && !opts.retryOn(error, attempt))) {
          throw error;
        }
        await sleep(unsafe, backoffDelay(attempt, opts, () => random(unsafe)));
      }
    }
  };

  return defineHoa(hoa, { wrapper: 'withRetry', inner: [action], options: opts });
}

/* ---------- withFallback ---------- */

export function withFallback(primary: Action, fallback: Action, opts: { fallbackOn?: (error: unknown) => boolean } = {}): Action {
  const hoa: Action = async (data, unsafe, ctx) => {
    const snapshot = jsonClone(data);
    const start = now(unsafe);

    try {
      const result = await primary(jsonClone(snapshot), unsafe, ctx);
      report(ctx, { wrapper: 'withFallback', inner: primary, attempt: 1, outcome: 'success', durationMs: now(unsafe) - start });
      return result;
    } catch (error: any) {
      if (opts.fallbackOn && !opts.fallbackOn(error)) {
        report(ctx, { wrapper: 'withFallback', inner: primary, attempt: 1, outcome: 'error', error, durationMs: now(unsafe) - start });
        throw error;
      }
      report(ctx, { wrapper: 'withFallback', inner: primary, attempt: 1, outcome: 'fallback', error, durationMs: now(unsafe) - start });

      const fbStart = now(unsafe);
      const input = {
        ...jsonClone(snapshot),
        fallbackFrom: {
          action: primary.name,
          message: String((error && error.message) ?? error),
          code: (error && error.code) ?? 'error',
        },
      };
      try {
        const result = await fallback(input, unsafe, ctx);
        report(ctx, { wrapper: 'withFallback', inner: fallback, attempt: 1, outcome: 'success', durationMs: now(unsafe) - fbStart });
        return result;
      } catch (fbError) {
        report(ctx, { wrapper: 'withFallback', inner: fallback, attempt: 1, outcome: 'error', error: fbError, durationMs: now(unsafe) - fbStart });
        throw fbError;
      }
    }
  };

  return defineHoa(hoa, { wrapper: 'withFallback', inner: [primary, fallback], roles: ['primary', 'fallback'], options: opts });
}

/* ---------- withTimeout ---------- */

export class ActionTimeoutError extends Error {
  code = 'ETIMEOUT';
  action: string;
  ms: number;

  constructor(action: string, ms: number) {
    super(`action ${action} timed out after ${ms}ms`);
    Object.setPrototypeOf(this, ActionTimeoutError.prototype);
    this.name = 'ActionTimeoutError';
    this.action = action;
    this.ms = ms;
  }
}

/**
 * Note: the inner promise is NOT cancelled on timeout, it keeps running in the background
 * (its late result or rejection is ignored). Cancellation (e.g. an abort signal) is out of scope.
 */
export function withTimeout(action: Action, opts: { ms: number }): Action {
  if (!opts || typeof opts.ms !== 'number' || !(opts.ms > 0)) {
    throw new Error('withTimeout: ms must be a number greater than 0');
  }

  const hoa: Action = async (data, unsafe, ctx) => {
    const snapshot = jsonClone(data);
    const start = now(unsafe);
    let timer: ReturnType<typeof setTimeout> | undefined;

    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new ActionTimeoutError(action.name, opts.ms)), opts.ms);
    });

    let running: Promise<unknown>;
    try {
      running = Promise.resolve(action(snapshot, unsafe, ctx));
    } catch (e) {
      running = Promise.reject(e);
    }
    running.catch(() => undefined); // avoid unhandled rejection after a timeout

    try {
      const result = await Promise.race([running, timeout]);
      report(ctx, { wrapper: 'withTimeout', inner: action, attempt: 1, outcome: 'success', durationMs: now(unsafe) - start });
      return result;
    } catch (error) {
      const outcome = error instanceof ActionTimeoutError ? 'timeout' : 'error';
      report(ctx, { wrapper: 'withTimeout', inner: action, attempt: 1, outcome, error, durationMs: now(unsafe) - start });
      throw error;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };

  return defineHoa(hoa, { wrapper: 'withTimeout', inner: [action], options: opts });
}

/* ---------- withGuard ---------- */

export function withGuard(predicate: (data: any) => boolean, action: Action, opts: { otherwise?: Action } = {}): Action {
  const inner = opts.otherwise ? [action, opts.otherwise] : [action];

  const hoa: Action = async (data, unsafe, ctx) => {
    const snapshot = jsonClone(data);
    const start = now(unsafe);

    if (predicate(jsonClone(snapshot))) {
      const result = await action(jsonClone(snapshot), unsafe, ctx);
      report(ctx, { wrapper: 'withGuard', inner: action, attempt: 1, outcome: 'success', durationMs: now(unsafe) - start });
      return result;
    }

    report(ctx, { wrapper: 'withGuard', inner: action, attempt: 1, outcome: 'skipped', durationMs: now(unsafe) - start });
    return opts.otherwise ? opts.otherwise(jsonClone(snapshot), unsafe, ctx) : data;
  };

  return defineHoa(hoa, { wrapper: 'withGuard', inner, roles: opts.otherwise ? ['guarded', 'otherwise'] : ['guarded'], options: opts });
}
