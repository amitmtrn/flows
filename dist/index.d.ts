export { deepFreeze } from './freeze';
export * from './hoa';
type AttemptOutcome = 'success' | 'error' | 'timeout' | 'fallback' | 'skipped';
export interface AttemptEvent {
    wrapper: string;
    inner: Action;
    attempt: number;
    outcome: AttemptOutcome;
    error?: unknown;
    durationMs: number;
}
export interface ActionContext {
    flowName: string;
    i: number;
    actionFn: Action;
    reportAttempt(ev: AttemptEvent): void;
    /** the Flows instance's resolved clone function (see the `clone` option) */
    clone(v: unknown): unknown;
}
type Opaque = Date | Map<any, any> | Set<any> | WeakMap<any, any> | WeakSet<any> | Promise<any> | RegExp | Error;
/** Recursive readonly for plain objects and arrays. Functions, Date, Map, Set and similar built-ins are left as is. */
export type DeepReadonly<T> = T extends (...args: any[]) => any ? T : T extends Opaque ? T : T extends ReadonlyArray<infer E> ? ReadonlyArray<DeepReadonly<E>> : T extends object ? {
    readonly [K in keyof T]: DeepReadonly<T[K]>;
} : T;
export type Unsafe<P = {}, S extends object = Record<string, unknown>, R = {}> = DeepReadonly<P> & R & {
    state: S;
};
export type HigherOrderAction<O = void> = (action: Action, options: O) => Action;
export type CloneOption = 'json' | 'structured' | ((v: unknown) => unknown);
export interface FlowsOptions<P = any> {
    ports?: P;
    freezePorts?: boolean;
    clone?: CloneOption;
}
interface HookInput {
    [SupportedHooks.PRE_ACTION]: {
        flowName: string;
        i: number;
        actionFn: Action<{}, {}>;
        input: unknown;
    };
    [SupportedHooks.POST_ACTION]: {
        flowName: string;
        i: number;
        actionFn: Action<{}, {}>;
        input: unknown;
        output: unknown;
    };
    [SupportedHooks.PRE_FLOW]: {
        flowName: string;
        input: unknown;
    };
    [SupportedHooks.POST_FLOW]: {
        flowName: string;
        output: unknown;
    };
    [SupportedHooks.EXCEPTION]: {
        flowName: string;
        i: number;
        actionFn: Action<{}, {}>;
        input: unknown;
        error: Error;
    };
    [SupportedHooks.ACTION_ATTEMPT]: {
        flowName: string;
        i: number;
        actionFn: Action;
        wrapper: string;
        inner: Action;
        attempt: number;
        outcome: AttemptOutcome;
        error?: unknown;
        durationMs: number;
    };
}
export declare enum SupportedHooks {
    PRE_ACTION = "PRE_ACTION",
    POST_ACTION = "POST_ACTION",
    PRE_FLOW = "PRE_FLOW",
    POST_FLOW = "POST_FLOW",
    EXCEPTION = "EXCEPTION",
    ACTION_ATTEMPT = "ACTION_ATTEMPT"
}
export type Action<D = any, R = any, U = any> = (data: D, unsafe: U, ctx?: ActionContext) => R | PromiseLike<R>;
export declare class Flows<U = any, P = any> {
    private hooks;
    private flows;
    private ports;
    private hasPorts;
    private clone;
    constructor(options?: FlowsOptions<P>);
    private getHook;
    private getAction;
    /**
     * register flow
     */
    register(name: string, flow: ReadonlyArray<Action<any, any, U>>): void;
    /**
     * register all flows in a folder
     */
    registerFolder(folder: string): Promise<void>;
    private _registerFolder;
    /**
     *  add hook
     */
    hook<T extends SupportedHooks>(name: T, fn: (v: HookInput[T]) => void): void;
    private isActionExists;
    /**
     * this method run recursively the flow in order to allow async based function and jump between flows.
     */
    private executeRepeat;
    /**
     * start the execution process on a registered flow.
     * `scope` is the caller's unsafe object. When `ports` were given to the constructor,
     * it is merged with the ports into one unsafe object (plus `state`) for this execution.
     */
    execute<T extends {
        $$?: {
            done?: boolean;
            jump?: string;
        };
    } = {}, S extends {
        $$?: {
            done?: boolean;
            jump?: string;
        };
    } = {}, X extends Partial<U> = Partial<U>>(flowName: string, input: T, scope?: X): Promise<S>;
}
