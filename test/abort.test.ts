import { Flows, SupportedHooks, Action, ActionContext, FlowsAbortSignal } from '../src/core'

const allHooks = [
  SupportedHooks.PRE_FLOW,
  SupportedHooks.PRE_ACTION,
  SupportedHooks.POST_ACTION,
  SupportedHooks.POST_FLOW,
  SupportedHooks.EXCEPTION,
  SupportedHooks.ACTION_ATTEMPT,
]

const spyHooks = (flows: Flows) => {
  const fired: string[] = []
  allHooks.forEach(name => flows.hook(name, () => { fired.push(name) }))
  return fired
}

describe('cancellation with a signal', () => {
  it('rejects a pre-aborted signal without running actions or hooks', async () => {
    const flows = new Flows({ ports: { p: 1 } })
    const action = jest.fn(() => ({}))
    const fired = spyHooks(flows)
    flows.register('f', [action])
    const controller = new AbortController()
    controller.abort()

    await expect(flows.execute('f', {}, {}, { signal: controller.signal })).rejects.toBe(controller.signal.reason)
    expect(action).not.toHaveBeenCalled()
    expect(fired).toEqual([])
  })

  it('builds an AbortError when the signal has no reason', async () => {
    const flows = new Flows()
    const action = jest.fn(() => ({}))
    flows.register('my_flow', [action])
    const signal: FlowsAbortSignal = { aborted: true }

    const error = await flows.execute('my_flow', {}, undefined, { signal }).catch(e => e)

    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('AbortError')
    expect(error.message).toBe('flow "my_flow" aborted')
    expect(action).not.toHaveBeenCalled()
  })

  it('aborting during action N stops before action N+1', async () => {
    const flows = new Flows()
    const fired = spyHooks(flows)
    const signal = { aborted: false } as { aborted: boolean; reason?: unknown }
    const first = jest.fn(() => ({ step: 1 }))
    const second = jest.fn(() => {
      signal.aborted = true
      return { step: 2 }
    })
    const third = jest.fn(() => ({ step: 3 }))
    flows.register('f', [first, second, third])

    const error = await flows.execute('f', {}, {}, { signal }).catch(e => e)

    expect(error.name).toBe('AbortError')
    expect(error.message).toBe('flow "f" aborted')
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
    expect(third).not.toHaveBeenCalled()
    expect(fired).toEqual([
      SupportedHooks.PRE_FLOW,
      SupportedHooks.PRE_ACTION, SupportedHooks.POST_ACTION,
      SupportedHooks.PRE_ACTION, SupportedHooks.POST_ACTION,
    ])
    expect(fired).not.toContain(SupportedHooks.EXCEPTION)
    expect(fired).not.toContain(SupportedHooks.POST_FLOW)
  })

  it('works with a real AbortController aborted while an async action is pending', async () => {
    const flows = new Flows()
    const controller = new AbortController()
    const second = jest.fn(() => ({}))
    flows.register('f', [
      () => new Promise(resolve => setTimeout(() => resolve({ slow: true }), 20)),
      second,
    ])

    const pending = flows.execute('f', {}, {}, { signal: controller.signal })
    setTimeout(() => controller.abort(), 5)

    const error = await pending.catch(e => e)

    expect(controller.signal.aborted).toBe(true)
    expect(error).toBe(controller.signal.reason)
    expect(error.name).toBe('AbortError')
    expect(second).not.toHaveBeenCalled()
  })

  it('rejects with signal.reason when it is set', async () => {
    const flows = new Flows()
    const controller = new AbortController()
    const reason = new Error('user navigated away')
    const second = jest.fn(() => ({}))
    flows.register('f', [() => { controller.abort(reason); return {} }, second])

    await expect(flows.execute('f', {}, {}, { signal: controller.signal })).rejects.toBe(reason)
    expect(second).not.toHaveBeenCalled()

    // any defined reason is used as is, even when it is not an Error
    const plain = new Flows()
    plain.register('f', [() => ({})])
    await expect(plain.execute('f', {}, {}, { signal: { aborted: true, reason: 'stop' } })).rejects.toBe('stop')
  })

  it('checks the signal before the first action of a jumped-to flow', async () => {
    const flows = new Flows()
    const fired = spyHooks(flows)
    const controller = new AbortController()
    const target = jest.fn(() => ({}))
    flows.register('a', [() => { controller.abort(); return { $$: { jump: 'b' } } }])
    flows.register('b', [target])

    await expect(flows.execute('a', {}, {}, { signal: controller.signal })).rejects.toBe(controller.signal.reason)
    expect(target).not.toHaveBeenCalled()
    expect(fired).toEqual([SupportedHooks.PRE_FLOW, SupportedHooks.PRE_ACTION, SupportedHooks.POST_ACTION])
  })

  it('a flow whose last action already ran completes even if aborted meanwhile', async () => {
    const flows = new Flows()
    const fired = spyHooks(flows)
    const controller = new AbortController()
    flows.register('f', [() => { controller.abort(); return { finished: true } }])

    await expect(flows.execute('f', {}, {}, { signal: controller.signal })).resolves.toEqual({ finished: true, $$: {} })
    expect(fired).toContain(SupportedHooks.POST_FLOW)
  })

  it('gives the same signal object to every action as ctx.signal', async () => {
    const flows = new Flows({ ports: { p: 1 } })
    const controller = new AbortController()
    const seen: Array<ActionContext['signal']> = []
    const unsafes: any[] = []
    const record: Action = (data, unsafe, ctx) => {
      seen.push(ctx!.signal)
      unsafes.push(unsafe)
      return { ...data }
    }
    flows.register('a', [record, () => ({ $$: { jump: 'b' } })])
    flows.register('b', [record])

    await flows.execute('a', {}, { requestId: 1 }, { signal: controller.signal })

    expect(seen).toHaveLength(2)
    expect(seen[0]).toBe(controller.signal)
    expect(seen[1]).toBe(controller.signal)
    // the unsafe object is built exactly as before, the signal is not added to it
    expect(Object.keys(unsafes[0]).sort()).toEqual(['p', 'requestId', 'state'])
  })

  it('an action that throws an AbortError itself keeps the EXCEPTION behaviour', async () => {
    const flows = new Flows()
    const fired = spyHooks(flows)
    const controller = new AbortController()
    const thrown = Object.assign(new Error('fetch aborted'), { name: 'AbortError' })
    flows.register('f', [() => { controller.abort(); throw thrown }, () => ({})])

    await expect(flows.execute('f', {}, {}, { signal: controller.signal })).rejects.toBe(thrown)
    expect(fired).toEqual([SupportedHooks.PRE_FLOW, SupportedHooks.PRE_ACTION, SupportedHooks.EXCEPTION])
  })

  it('without a signal ctx.signal is undefined and the flow runs as before', async () => {
    const flows = new Flows()
    const fired = spyHooks(flows)
    const ctxs: ActionContext[] = []
    flows.register('f', [(data, unsafe, ctx) => { ctxs.push(ctx!); return { a: 1 } }, (data: any) => ({ ...data, b: 2 })])

    expect(await flows.execute('f', {})).toEqual({ a: 1, b: 2, $$: {} })
    expect(await flows.execute('f', {}, {}, {})).toEqual({ a: 1, b: 2, $$: {} })
    expect(ctxs[0].signal).toBeUndefined()
    expect('signal' in ctxs[0]).toBe(true)
    expect(fired.slice(0, 6)).toEqual([
      SupportedHooks.PRE_FLOW,
      SupportedHooks.PRE_ACTION, SupportedHooks.POST_ACTION,
      SupportedHooks.PRE_ACTION, SupportedHooks.POST_ACTION,
      SupportedHooks.POST_FLOW,
    ])
  })

  it('a signal that is never aborted changes nothing', async () => {
    const flows = new Flows()
    flows.register('f', [() => ({ a: 1 })])

    expect(await flows.execute('f', {}, {}, { signal: new AbortController().signal })).toEqual({ a: 1, $$: {} })
  })
})
