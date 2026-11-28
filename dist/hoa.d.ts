import type { Action } from './index';
export type FallbackInfo = {
    action: string;
    message: string;
    code: string;
};
export declare const HOA: unique symbol;
export interface HoaMeta {
    wrapper: string;
    inner: Action[];
    roles?: string[];
    options?: unknown;
}
export declare function getHoaMeta(fn: unknown): HoaMeta | undefined;
export declare function innermostAction(fn: Action): Action;
export declare function defineHoa<A extends Action>(fn: A, meta: HoaMeta): A;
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
export declare function backoffDelay(attempt: number, opts: Pick<RetryOptions, 'backoffMs' | 'factor' | 'maxBackoffMs' | 'jitter'>, rand: () => number): number;
export declare function withRetry<D = any, R = any, U = any>(action: Action<D, R, U>, opts: RetryOptions): Action<D, R, U>;
export declare function withFallback<D = any, R1 = any, R2 = any, U = any>(primary: Action<D, R1, U>, fallback: Action<D & {
    fallbackFrom: FallbackInfo;
}, R2, U>, opts?: {
    fallbackOn?: (error: unknown) => boolean;
}): Action<D, R1 | R2, U>;
export declare class ActionTimeoutError extends Error {
    code: string;
    action: string;
    ms: number;
    constructor(action: string, ms: number);
}
/**
 * Note: the inner promise is NOT cancelled on timeout, it keeps running in the background
 * (its late result or rejection is ignored). Cancellation (e.g. an abort signal) is out of scope.
 */
export declare function withTimeout<D = any, R = any, U = any>(action: Action<D, R, U>, opts: {
    ms: number;
}): Action<D, R, U>;
export declare function withGuard<D = any, R = any, U = any>(predicate: (data: D) => boolean, action: Action<D, R, U>, opts?: {
    otherwise?: Action<D, any, U>;
}): Action<D, R | D, U>;
