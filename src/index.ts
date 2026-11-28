import * as fs from 'fs';
import * as path from 'path';
import * as debuglib from 'debug';

import { deepFreeze } from './freeze';

export { deepFreeze } from './freeze';
export * from './hoa';

const debug = debuglib('flows');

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
export type DeepReadonly<T> = T extends (...args: any[]) => any
  ? T
  : T extends Opaque
  ? T
  : T extends ReadonlyArray<infer E>
  ? ReadonlyArray<DeepReadonly<E>>
  : T extends object
  ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
  : T;

export type Unsafe<P = {}, S extends object = Record<string, unknown>, R = {}> = DeepReadonly<P> & R & { state: S };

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
  },
  [SupportedHooks.POST_ACTION]: {
    flowName: string;
    i: number;
    actionFn: Action<{}, {}>;
    input: unknown;
    output: unknown;
  },
  [SupportedHooks.PRE_FLOW]: {
    flowName: string;
    input: unknown;
  },
  [SupportedHooks.POST_FLOW]: {
    flowName: string;
    output: unknown;
  },
  [SupportedHooks.EXCEPTION]: {
    flowName: string;
    i: number;
    actionFn: Action<{}, {}>;
    input: unknown;
    error: Error;
  },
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

export type Action<D = any, R = any, U = any> = (
  data: D,
  unsafe: U,
  ctx?: ActionContext
) => R | PromiseLike<R>;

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

export class Flows<U = any, P = any> {
  private hooks: Record<SupportedHooks, Array<(v: HookInput[SupportedHooks]) => void>> = {
    [SupportedHooks.PRE_ACTION]: [],
    [SupportedHooks.POST_ACTION]: [],
    [SupportedHooks.PRE_FLOW]: [],
    [SupportedHooks.POST_FLOW]: [],
    [SupportedHooks.EXCEPTION]: [],
    [SupportedHooks.ACTION_ATTEMPT]: [],
  };
  private flows: Map<string, ReadonlyArray<Action<any, any, U>>> = new Map();
  private ports: P | undefined;
  private hasPorts = false;
  private clone: (v: unknown) => unknown;

  constructor(options: FlowsOptions<P> = {}) {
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

  private getAction(flowName: string, i: number): Action<any, any, U> {
    const flow = this.flows.get(flowName);
    
    if(!Array.isArray(flow) || !flow[i]) {
      throw new Error('flow does not exists!');
    }

    return flow[i]; 
  }

  /**
   * register flow
   */
  register(name: string, flow: ReadonlyArray<Action<any, any, U>>): void {
    debug('register', name);

    if(name.includes('init') && this.flows.has('init')) {
      const currentInit = this.flows.get('init') as ReadonlyArray<Action<any, any, U>>;

      this.flows.set('init', [...currentInit, ...flow]);
      return;
    }

    this.flows.set(name, flow);
  }

  /**
   * register all flows in a folder
   */
  public async registerFolder(folder: string) {
    await this._registerFolder(folder, folder);
  }

  private async _registerFolder(folder: string, originFolder: string) {
    const files = await fs.promises.readdir(folder);

    // sorted and sequential so that `init` fragments concatenate deterministically
    files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    for (const file of files) {
      const filePath = path.join(folder, file);
      const stats = await fs.promises.stat(filePath);

      if(stats.isDirectory()) {
        await this._registerFolder(filePath, originFolder);
      } else {
        const relativeFilePath = path.relative(originFolder, filePath);
        this.register(relativeFilePath.split('.')[0], await import(filePath).then(m => m.default));
      }
    }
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
  private async executeRepeat<T extends {$$?: {done?: boolean; jump?: string; i?: number; }}, S extends {$$?: {done?: boolean; jump?: string; i?: number; }}>(flowName: string, data: T, unsafe: U, i: number, meta: {activated: string[]} = {activated: []}): Promise<S> {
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
      
      this.getHook(SupportedHooks.POST_FLOW).forEach(fn => fn({flowName, output: actionData}));

      return this.clone(actionData) as S;
    }

    /** PRE_ACTION hook */
    this.getHook(SupportedHooks.PRE_ACTION).forEach(fn => fn({flowName, i, actionFn: this.getAction(flowName, i), input: actionData}));

    try {
      /** execution */
      const actionFn = this.getAction(flowName, i);
      const ctx: ActionContext = {
        flowName,
        i,
        actionFn,
        clone: this.clone,
        reportAttempt: (ev) => {
          this.getHook(SupportedHooks.ACTION_ATTEMPT).forEach(fn => {
            try {
              fn({ ...ev, flowName, i, actionFn });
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
      this.getHook(SupportedHooks.EXCEPTION).forEach(fn => fn({flowName, i, actionFn: this.getAction(flowName, i), input: actionData, error: error as Error}));
      
      throw error;
    }

    /** POST_ACTION hook */
    this.getHook(SupportedHooks.POST_ACTION).forEach(fn => fn({flowName, i, actionFn: this.getAction(flowName, i), input: actionData, output: nextActionData}));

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
   */
  execute<T extends {$$?: {done?: boolean; jump?: string; }} = {}, S extends {$$?: {done?: boolean; jump?: string; }} = {}, X extends Partial<U> = Partial<U>>(flowName: string, input: T, scope?: X): Promise<S>  {
    // We make sure that data is serializable
    const data = this.clone(input);

    if(!this.flows.has(flowName)) {
      console.warn(`${flowName} flow does not exists! Skipped`);
      return Promise.resolve(data as S);
    }

    let unsafe: U;

    if(this.hasPorts) {
      const ports = this.ports as unknown as Record<string, unknown>;
      const callerScope = (scope || {}) as unknown as Record<string, unknown>;

      for(const k of Object.keys(callerScope)) {
        if(k !== 'state' && Object.prototype.hasOwnProperty.call(ports, k)) {
          return Promise.reject(new Error(`unsafe key "${k}" collides with a port`));
        }
      }

      unsafe = { ...callerScope, ...ports, state: callerScope.state ? callerScope.state : {} } as unknown as U;
    } else {
      unsafe = (scope || {}) as U;
    }

    /** PRE_FLOW hook */
    this.getHook(SupportedHooks.PRE_FLOW).forEach(fn => fn({flowName: flowName, input: data as T}));

    return this.executeRepeat<T, S>(flowName, data as T, unsafe, 0);
  }
}
