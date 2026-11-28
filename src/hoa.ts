import type { Action, ActionContext, AttemptEvent } from './index';

export type FallbackInfo = { action: string; message: string; code: string };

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

const cloner = (ctx: ActionContext | undefined): (<T>(v: T) => T) =>
  ctx && typeof ctx.clone === 'function' ? (ctx.clone as <T>(v: T) => T) : jsonClone;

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

export function withRetry<D = any, R = any, U = any>(action: Action<D, R, U>, opts: RetryOptions): Action<D, R, U> {
  if (!opts || typeof opts.maxAttempts !== 'number' || !Number.isInteger(opts.maxAttempts) || opts.maxAttempts < 1 || opts.maxAttempts > 10) {
    throw new Error('withRetry: maxAttempts must be an integer between 1 and 10');
  }
  if (opts.idempotent !== true && opts.idempotent !== 'via-key') {
    throw new Error("withRetry: `idempotent` is required (true | 'via-key'); retrying a non-idempotent action can repeat side effects");
  }

  const hoa: Action<any, any, any> = async (data, unsafe, ctx) => {
    const clone = cloner(ctx);
    const snapshot = clone(data);

    for (let attempt = 1; ; attempt++) {
      const start = now(unsafe);
      try {
        const result = await action(clone(snapshot), unsafe, ctx);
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

  return defineHoa(hoa, { wrapper: 'withRetry', inner: [action as Action], options: opts }) as Action<D, R, U>;
}

/* ---------- withFallback ---------- */

export function withFallback<D = any, R1 = any, R2 = any, U = any>(
  primary: Action<D, R1, U>,
  fallback: Action<D & { fallbackFrom: FallbackInfo }, R2, U>,
  opts: { fallbackOn?: (error: unknown) => boolean } = {}
): Action<D, R1 | R2, U> {
  const hoa: Action<any, any, any> = async (data, unsafe, ctx) => {
    const clone = cloner(ctx);
    const snapshot = clone(data);
    const start = now(unsafe);

    try {
      const result = await primary(clone(snapshot), unsafe, ctx);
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
        ...clone(snapshot),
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

  return defineHoa(hoa, { wrapper: 'withFallback', inner: [primary as Action, fallback as Action], roles: ['primary', 'fallback'], options: opts }) as Action<D, R1 | R2, U>;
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
export function withTimeout<D = any, R = any, U = any>(action: Action<D, R, U>, opts: { ms: number }): Action<D, R, U> {
  if (!opts || typeof opts.ms !== 'number' || !(opts.ms > 0)) {
    throw new Error('withTimeout: ms must be a number greater than 0');
  }

  const hoa: Action<any, any, any> = async (data, unsafe, ctx) => {
    const clone = cloner(ctx);
    const snapshot = clone(data);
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

  return defineHoa(hoa, { wrapper: 'withTimeout', inner: [action as Action], options: opts }) as Action<D, R, U>;
}

/* ---------- withGuard ---------- */

export function withGuard<D = any, R = any, U = any>(
  predicate: (data: D) => boolean,
  action: Action<D, R, U>,
  opts: { otherwise?: Action<D, any, U> } = {}
): Action<D, R | D, U> {
  const inner: Action[] = opts.otherwise ? [action as Action, opts.otherwise as Action] : [action as Action];

  const hoa: Action<any, any, any> = async (data, unsafe, ctx) => {
    const clone = cloner(ctx);
    const snapshot = clone(data);
    const start = now(unsafe);

    if (predicate(clone(snapshot))) {
      const result = await action(clone(snapshot), unsafe, ctx);
      report(ctx, { wrapper: 'withGuard', inner: action, attempt: 1, outcome: 'success', durationMs: now(unsafe) - start });
      return result;
    }

    report(ctx, { wrapper: 'withGuard', inner: action, attempt: 1, outcome: 'skipped', durationMs: now(unsafe) - start });
    return opts.otherwise ? opts.otherwise(clone(snapshot), unsafe, ctx) : data;
  };

  return defineHoa(hoa, { wrapper: 'withGuard', inner, roles: opts.otherwise ? ['guarded', 'otherwise'] : ['guarded'], options: opts }) as Action<D, R | D, U>;
}
