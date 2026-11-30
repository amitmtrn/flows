import * as debuglib from 'debug';

import { deepFreeze } from './freeze';

export { deepFreeze } from './freeze';

const debug = debuglib('flows');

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
  },
  [SupportedHooks.POST_ACTION]: {
    flowName: string;
    runId: string;
    i: number;
    actionFn: Action<{}, {}>;
    input: unknown;
    output: unknown;
  },
  [SupportedHooks.PRE_FLOW]: {
    flowName: string;
    runId: string;
    input: unknown;
  },
  [SupportedHooks.POST_FLOW]: {
    flowName: string;
    runId: string;
    output: unknown;
  },
  [SupportedHooks.EXCEPTION]: {
    flowName: string;
    runId: string;
    i: number;
    actionFn: Action<{}, {}>;
    input: unknown;
    error: Error;
  },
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
  }
}

export enum SupportedHooks {
  PRE_ACTION = 'PRE_ACTION',
  POST_ACTION = 'POST_ACTION',
  PRE_FLOW = 'PRE_FLOW',
  POST_FLOW = 'POST_FLOW',
  EXCEPTION = 'EXCEPTION',
  ACTION_ATTEMPT = 'ACTION_ATTEMPT'
}

export type Action<ValueType = any, ReturnType = any> = (
  data: Partial<ValueType>,
  unsafe: unknown,
  ctx?: ActionContext
) => ReturnType | PromiseLike<ReturnType>;

function resolveClone(option: CloneOption | undefined): (v: unknown) => unknown {
  if (option === undefined || option === 'json') {
    return (v) => JSON.parse(JSON.stringify(v));
  }
  if (option === 'structured') {
    const sc = (globalThis as any).structuredClone;
    if (typeof sc !== 'function') {
      throw new Error("clone: 'structured' requires global structuredClone (Node >= 17, or Node 16 with flag); use 'json' or a custom function");
    }
    return (v) => sc(v);
  }
  if (typeof option === 'function') return option;
  throw new Error("clone must be 'json', 'structured' or a function");
}

let runCounter = 0;

/** unique per process, without any Node API */
function generateRunId(): string {
  runCounter += 1;
  return `${Date.now().toString(36)}-${runCounter.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function abortError(flowName: string, signal: FlowsAbortSignal): unknown {
  if (signal.reason !== undefined) return signal.reason;

  const error = new Error(`flow "${flowName}" aborted`);
  error.name = 'AbortError';
  return error;
}

/** './flows/' | 'flows/' | './flows' => 'flows' */
function normalizeModulePath(p: string): string {
  return p.replace(/^(\.\/)+/, '').replace(/\/+$/, '');
}

function commonDirectory(keys: string[]): string {
  let common: string[] | null = null;

  for (const key of keys) {
    const dirs = key.split('/').slice(0, -1);

    if (common === null) {
      common = dirs;
      continue;
    }

    let n = 0;
    while (n < common.length && n < dirs.length && common[n] === dirs[n]) n++;
    common = common.slice(0, n);
  }

  return common ? common.join('/') : '';
}

interface RunMeta {
  activated: string[];
  runId: string;
  signal?: FlowsAbortSignal;
}

export class Flows {
  private hooks: Record<SupportedHooks, Array<(v: HookInput[SupportedHooks]) => void>> = {
    [SupportedHooks.PRE_ACTION]: [],
    [SupportedHooks.POST_ACTION]: [],
    [SupportedHooks.PRE_FLOW]: [],
    [SupportedHooks.POST_FLOW]: [],
    [SupportedHooks.EXCEPTION]: [],
    [SupportedHooks.ACTION_ATTEMPT]: [],
  };
  private flows: Map<string, ReadonlyArray<Action>> = new Map();
  private ports: any;
  private hasPorts = false;
  private clone: (v: unknown) => unknown;

  constructor(options: FlowsOptions = {}) {
    this.executeRepeat = this.executeRepeat.bind(this);
    this.clone = resolveClone(options.clone);

    if (options.ports !== undefined) {
      this.hasPorts = true;
      this.ports = options.freezePorts === false ? options.ports : deepFreeze(options.ports);
    }
  }

  private getHook<T extends SupportedHooks>(hookName: T):((v: HookInput[T]) => void)[] {
    const hook: ((v: HookInput[T]) => void)[] | undefined = this.hooks[hookName];

    if(!Array.isArray(hook)) {
      throw new Error(`Hook ${hookName} is not a known hook, please read the docs regarding acceptable hooks`);
    }

    return hook;
  }

  private getAction(flowName: string, i: number): Action {
    const flow = this.flows.get(flowName);

    if(!Array.isArray(flow) || !flow[i]) {
      throw new Error('flow does not exists!');
    }

    return flow[i];
  }

  /**
   * register flow
   */
  register(name: string, flow: ReadonlyArray<Action>): void {
    debug('register', name);

    if(name.includes('init') && this.flows.has('init')) {
      const currentInit = this.flows.get('init') as ReadonlyArray<Action>;

      this.flows.set('init', [...currentInit, ...flow]);
      return;
    }

    this.flows.set(name, flow);
  }

  /**
   * register flows from a map of modules, the shape a bundler glob import returns:
   * `flows.registerModules(import.meta.glob('./flows/**\/*.ts', { eager: true }))`.
   * The flow name is the module key without the base directory and without the extension.
   * Modules without an array `default` export are skipped. Returns the registered names.
   */
  registerModules(modules: Record<string, unknown>, options: RegisterModulesOptions = {}): string[] {
    const keys = Object.keys(modules);

    for(const key of keys) {
      if(typeof modules[key] === 'function') {
        throw new TypeError(`registerModules: "${key}" is a loader function, not a module. Use import.meta.glob(pattern, { eager: true })`);
      }
    }

    const normalized = keys.map(normalizeModulePath);
    const base = options.base !== undefined ? normalizeModulePath(options.base) : commonDirectory(normalized);
    const prefix = base === '' ? '' : `${base}/`;
    const registered: string[] = [];

    keys.forEach((key, index) => {
      const mod = modules[key] as FlowModule | null | undefined;

      if(!mod || !Array.isArray(mod.default)) return;

      const filePath = normalized[index];
      const relativeFilePath = filePath.indexOf(prefix) === 0 ? filePath.slice(prefix.length) : filePath;
      const name = relativeFilePath.split('.')[0];

      this.register(name, mod.default);
      registered.push(name);
    });

    return registered;
  }

  /**
   *  add hook
   */
  hook<T extends SupportedHooks>(name: T, fn: (v: HookInput[T]) => void): void {
    const hook = this.getHook(name);

    hook.push(fn);
  }


  private isActionExists(flowName: string, i: number): boolean {
    const flow = this.flows.get(flowName);

    return Array.isArray(flow)
      && (({}).toString.call(flow[i]) === '[object Function]' || ({}).toString.call(flow[i]) === '[object AsyncFunction]');
  }

  /**
   * this method run recursively the flow in order to allow async based function and jump between flows.
   */
  private async executeRepeat<T extends {$$?: {done?: boolean; jump?: string; i?: number; }}, S extends {$$?: {done?: boolean; jump?: string; i?: number; }}>(flowName: string, data: T, unsafe: unknown, i: number, meta: RunMeta): Promise<S> {
    const { runId, signal } = meta;
    const action = this.isActionExists(flowName, i) ? this.getAction(flowName, i) : null;
    const actionData: T = this.clone(data) as T;
    let nextActionData: S = {$$: actionData.$$} as S;
    let lastFlow = meta.activated.length > 0 ? meta.activated[meta.activated.length - 1] : null;

    if(flowName !== lastFlow && meta.activated.indexOf(flowName) === -1) {
      meta.activated.push(flowName);
    } else if(flowName !== lastFlow) {
      throw new Error(`cyclic flow!!, [${meta.activated.join(', ')}, ${flowName}]`);
    }

    /** POST_FLOW hook */
    if(!action || (actionData.$$ && actionData.$$.done)) {
      if(!actionData.$$) actionData.$$ = {};

      this.getHook(SupportedHooks.POST_FLOW).forEach(fn => fn({flowName, runId, output: actionData}));

      return this.clone(actionData) as S;
    }

    /** cancellation: checked before every action, no hook is fired */
    if(signal && signal.aborted) {
      throw abortError(flowName, signal);
    }

    /** PRE_ACTION hook */
    this.getHook(SupportedHooks.PRE_ACTION).forEach(fn => fn({flowName, runId, i, actionFn: this.getAction(flowName, i), input: actionData}));

    try {
      /** execution */
      const actionFn = this.getAction(flowName, i);
      const ctx: ActionContext = {
        flowName,
        i,
        actionFn,
        clone: this.clone,
        signal,
        runId,
        reportAttempt: (ev) => {
          this.getHook(SupportedHooks.ACTION_ATTEMPT).forEach(fn => {
            try {
              fn({ ...ev, flowName, runId, i, actionFn });
            } catch (e) {
              // hooks must never break a flow
            }
          });
        },
      };
      const result = await actionFn(actionData, unsafe, ctx);

      if(typeof result !== 'object') {
        throw new Error(`in flow ${flowName} action number ${i} return "${result}" instead of object!\nactions must return object`);
      }

      Object.assign(nextActionData, result);

      /** EXCEPTION hook */
    } catch(error) {
      this.getHook(SupportedHooks.EXCEPTION).forEach(fn => fn({flowName, runId, i, actionFn: this.getAction(flowName, i), input: actionData, error: error as Error}));

      throw error;
    }

    /** POST_ACTION hook */
    this.getHook(SupportedHooks.POST_ACTION).forEach(fn => fn({flowName, runId, i, actionFn: this.getAction(flowName, i), input: actionData, output: nextActionData}));

    /** next action */
    if(nextActionData.$$ && nextActionData.$$.jump ) {
      const jumpTo = nextActionData.$$.jump;
      delete nextActionData.$$.jump;
      return await this.executeRepeat<S, S>(jumpTo, nextActionData, unsafe, nextActionData.$$.i || 0, meta);
    }

    return await this.executeRepeat<S, S>(flowName, nextActionData, unsafe, i + 1, meta);
  }

  /**
   * start the execution process on a registered flow.
   * `scope` is the caller's unsafe object. When `ports` were given to the constructor,
   * it is merged with the ports into one unsafe object (plus `state`) for this execution.
   * `options.signal` cancels the flow between actions, `options.runId` names this execution.
   */
  execute<T extends {$$?: {done?: boolean; jump?: string; }} = {}, S extends {$$?: {done?: boolean; jump?: string; }} = {}, U = any>(flowName: string, input: T, scope?: U, options: ExecuteOptions = {}): Promise<S>  {
    const signal = options.signal;

    if(signal && signal.aborted) {
      return Promise.reject(abortError(flowName, signal));
    }

    const runId = typeof options.runId === 'string' && options.runId !== '' ? options.runId : generateRunId();

    // We make sure that data is serializable
    const data = this.clone(input);

    if(!this.flows.has(flowName)) {
      console.warn(`${flowName} flow does not exists! Skipped`);
      return Promise.resolve(data as S);
    }

    let unsafe: unknown;

    if(this.hasPorts) {
      const ports = this.ports as unknown as Record<string, unknown>;
      const callerScope = (scope || {}) as unknown as Record<string, unknown>;

      for(const k of Object.keys(callerScope)) {
        if(k !== 'state' && Object.prototype.hasOwnProperty.call(ports, k)) {
          return Promise.reject(new Error(`unsafe key "${k}" collides with a port`));
        }
      }

      unsafe = { ...callerScope, ...ports, state: callerScope.state ? callerScope.state : {} };
    } else {
      unsafe = scope || {};
    }

    /** PRE_FLOW hook */
    this.getHook(SupportedHooks.PRE_FLOW).forEach(fn => fn({flowName: flowName, runId, input: data as T}));

    return this.executeRepeat<T, S>(flowName, data as T, unsafe, 0, {activated: [], runId, signal});
  }
}
