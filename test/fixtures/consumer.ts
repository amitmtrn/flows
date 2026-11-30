// Type-level fixture: how consumers (node servers, @codeinkit/flows-hoa, browser apps) use the package.
// It is type checked by test/core.test.ts against the built dist through package.json "exports".
import { Flows, SupportedHooks, deepFreeze } from '@codeinkit/flows'
import type { Action, ActionContext, AttemptEvent, FlowsOptions, CloneOption } from '@codeinkit/flows'
import { Flows as CoreFlows } from '@codeinkit/flows/core'
import type { ExecuteOptions, FlowsAbortSignal } from '@codeinkit/flows/core'
import { deepFreeze as deepFreezeDeep } from '@codeinkit/flows/dist/freeze'

const clone: CloneOption = 'json'
const options: FlowsOptions = { ports: deepFreeze({ db: {} }), clone }
const flows = new Flows(options)

// an ActionContext written by hand before 4.0.0-alpha.1 (no signal, no runId) is still valid
const legacyCtx: ActionContext = {
  flowName: 'f',
  i: 0,
  actionFn: () => ({}),
  reportAttempt: () => undefined,
  clone: (v) => v,
}

// HOA style wrapper
const wrap = (inner: Action): Action => async (data, unsafe, ctx) => {
  const ev: AttemptEvent = { wrapper: 'retry', inner, attempt: 1, outcome: 'success', durationMs: 0 }
  if (ctx) {
    ctx.reportAttempt(ev)
    ctx.clone(data)
  }
  return inner(data, unsafe, ctx || legacyCtx)
}

flows.register('f', [wrap(() => ({}))] as const)
flows.hook(SupportedHooks.PRE_ACTION, ({ flowName, i, runId }) => `${flowName}${i}${runId}`.length)

// 3.x style calls
export const legacy: Promise<{}> = flows.execute('f', {})
export const withScope: Promise<{}> = flows.execute('f', {}, { requestId: 'abc' })
export const folder: Promise<void> = flows.registerFolder('./flows')

// a real AbortSignal is assignable to the structural signal type
const controller = new AbortController()
const signal: FlowsAbortSignal = controller.signal
const executeOptions: ExecuteOptions = { signal, runId: 'run-1' }
export const cancellable: Promise<{}> = flows.execute('f', {}, {}, executeOptions)

// the node Flows is a core Flows, and both register modules
const core: CoreFlows = flows
export const names: string[] = core.registerModules({ './flows/a.ts': { default: [() => ({})] } }, { base: './flows' })
export const same: boolean = deepFreezeDeep === deepFreeze
