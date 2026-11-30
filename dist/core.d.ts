export { deepFreeze } from './freeze';
/**
 * Minimal structural view of an AbortSignal, so the core does not depend on the DOM lib
 * or on @types/node. A real `AbortSignal` is assignable to it.
 */
export interface FlowsAbortSignal {
    readonly aborted: boolean;
    readonly reason?: unknown;
}
export interface ExecuteOptions {
    /** when aborted, the flow stops before its next action and `execute` rejects */
    signal?: FlowsAbortSignal;
    /** id of this execution, given to every hook and to `ctx`. Generated when omitted */
    runId?: string;
}
/** one module of the object returned by `import.meta.glob(pattern, { eager: true })` */
export interface FlowModule {
    default?: ReadonlyArray<Action>;
    [k: string]: unknown;
}
export interface RegisterModulesOptions {
    /** directory prefix removed from every key, e.g. './flows'. Defaults to the longest directory common to all keys */
    base?: string;
}
export interface AttemptEvent {
    wrapper: string;
    inner: Action;
    attempt: number;
    outcome: 'success' | 'error' | 'timeout' | 'fallback' | 'skipped';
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
    /** the signal given to `execute` in its options, undefined when none was given */
    signal?: FlowsAbortSignal;
    /** id of the current execution, the same one the hooks receive. Always set by the engine */
    runId?: string;
}
export type CloneOption = 'json' | 'structured' | ((v: unknown) => unknown);
export interface FlowsOptions {
    ports?: any;
    freezePorts?: boolean;
    clone?: CloneOption;
}
interface HookInput {
    [SupportedHooks.PRE_ACTION]: {
        flowName: string;
        runId: string;
        i: number;
        actionFn: Action<{}, {}>;
        input: unknown;
    };
    [SupportedHooks.POST_ACTION]: {
        flowName: string;
        runId: string;
        i: number;
        actionFn: Action<{}, {}>;
        input: unknown;
        output: unknown;
    };
    [SupportedHooks.PRE_FLOW]: {
        flowName: string;
        runId: string;
        input: unknown;
    };
    [SupportedHooks.POST_FLOW]: {
        flowName: string;
        runId: string;
        output: unknown;
    };
    [SupportedHooks.EXCEPTION]: {
        flowName: string;
        runId: string;
        i: number;
        actionFn: Action<{}, {}>;
        input: unknown;
        error: Error;
    };
    [SupportedHooks.ACTION_ATTEMPT]: {
        flowName: string;
        runId: string;
        i: number;
        actionFn: Action;
        wrapper: string;
        inner: Action;
        attempt: number;
        outcome: AttemptEvent['outcome'];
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
export type Action<ValueType = any, ReturnType = any> = (data: Partial<ValueType>, unsafe: unknown, ctx?: ActionContext) => ReturnType | PromiseLike<ReturnType>;
export declare class Flows {
    private hooks;
    private flows;
    private ports;
    private hasPorts;
    private clone;
    constructor(options?: FlowsOptions);
    private getHook;
    private getAction;
    /**
     * register flow
     */
    register(name: string, flow: ReadonlyArray<Action>): void;
    /**
     * register flows from a map of modules, the shape a bundler glob import returns:
     * `flows.registerModules(import.meta.glob('./flows/**\/*.ts', { eager: true }))`.
     * The flow name is the module key without the base directory and without the extension.
     * Modules without an array `default` export are skipped. Returns the registered names.
     */
    registerModules(modules: Record<string, unknown>, options?: RegisterModulesOptions): string[];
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
     * `options.signal` cancels the flow between actions, `options.runId` names this execution.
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
    } = {}, U = any>(flowName: string, input: T, scope?: U, options?: ExecuteOptions): Promise<S>;
}
