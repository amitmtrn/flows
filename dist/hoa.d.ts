import type { Action } from './index';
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
export declare function withRetry(action: Action, opts: RetryOptions): Action;
export declare function withFallback(primary: Action, fallback: Action, opts?: {
    fallbackOn?: (error: unknown) => boolean;
}): Action;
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
export declare function withTimeout(action: Action, opts: {
    ms: number;
}): Action;
export declare function withGuard(predicate: (data: any) => boolean, action: Action, opts?: {
    otherwise?: Action;
}): Action;
