import { Flows, SupportedHooks, Action } from '../src/core'

const allHooks = [
  SupportedHooks.PRE_FLOW,
  SupportedHooks.PRE_ACTION,
  SupportedHooks.POST_ACTION,
  SupportedHooks.POST_FLOW,
  SupportedHooks.EXCEPTION,
  SupportedHooks.ACTION_ATTEMPT,
]

const recordRunIds = (flows: Flows) => {
  const seen: Array<{ hook: SupportedHooks; flowName: string; runId: string }> = []
  allHooks.forEach(hook => flows.hook(hook, ({ flowName, runId }) => { seen.push({ hook, flowName, runId }) }))
  return seen
}

const tick = () => new Promise(resolve => setTimeout(resolve, 1))

describe('runId', () => {
  it('is the same in every hook payload of a run and in ctx', async () => {
    const flows = new Flows()
    const seen = recordRunIds(flows)
    const ctxIds: Array<string | undefined> = []
    const inner: Action = () => ({})
    flows.register('f', [
      (data, unsafe, ctx) => {
        ctxIds.push(ctx!.runId)
        ctx!.reportAttempt({ wrapper: 'retry', inner, attempt: 1, outcome: 'success', durationMs: 0 })
        return { a: 1 }
      },
      (data, unsafe, ctx) => { ctxIds.push(ctx!.runId); return { ...data } },
    ])

    const out = await flows.execute('f', {})

    const runId = seen[0].runId
    expect(typeof runId).toBe('string')
    expect(runId.length).toBeGreaterThan(0)
    expect(seen.map(s => s.hook)).toEqual([
      SupportedHooks.PRE_FLOW,
      SupportedHooks.PRE_ACTION, SupportedHooks.ACTION_ATTEMPT, SupportedHooks.POST_ACTION,
      SupportedHooks.PRE_ACTION, SupportedHooks.POST_ACTION,
      SupportedHooks.POST_FLOW,
    ])
    expect(seen.every(s => s.runId === runId)).toBe(true)
    expect(ctxIds).toEqual([runId, runId])
    // runId never leaks into the data
    expect(out).toEqual({ a: 1, $$: {} })
    expect(JSON.stringify(out)).not.toContain(runId)
  })

  it('is in the EXCEPTION payload', async () => {
    const flows = new Flows()
    const seen = recordRunIds(flows)
    flows.register('f', [() => { throw new Error('boom') }])

    await expect(flows.execute('f', {})).rejects.toThrow('boom')

    expect(seen.map(s => s.hook)).toEqual([SupportedHooks.PRE_FLOW, SupportedHooks.PRE_ACTION, SupportedHooks.EXCEPTION])
    expect(new Set(seen.map(s => s.runId)).size).toBe(1)
    expect(seen[2].runId).toBeTruthy()
  })

  it('differs between sequential runs', async () => {
    const flows = new Flows()
    const seen = recordRunIds(flows)
    flows.register('f', [() => ({})])

    for (let n = 0; n < 50; n++) await flows.execute('f', {})

    const preFlow = seen.filter(s => s.hook === SupportedHooks.PRE_FLOW).map(s => s.runId)
    expect(preFlow).toHaveLength(50)
    expect(new Set(preFlow).size).toBe(50)
  })

  it('differs between concurrent runs and never mixes them up', async () => {
    const flows = new Flows()
    const other = new Flows()
    const byRun: Record<string, string[]> = {}
    const ctxByRun: Record<string, Set<string | undefined>> = {}
    const track = (instance: Flows) => allHooks.forEach(hook => instance.hook(hook, ({ runId }) => {
      (byRun[runId] = byRun[runId] || []).push(hook)
    }))
    track(flows)
    track(other)
    const action: Action = async (data: any, unsafe, ctx) => {
      await tick()
      const ids = ctxByRun[data.who] = ctxByRun[data.who] || new Set()
      ids.add(ctx!.runId)
      return { ...data }
    }
    flows.register('f', [action, action])
    other.register('f', [action, action])

    await Promise.all([
      flows.execute<any>('f', { who: 'a' }),
      flows.execute<any>('f', { who: 'b' }),
      flows.execute<any>('f', { who: 'c' }),
      other.execute<any>('f', { who: 'd' }),
    ])

    const runIds = Object.keys(byRun)
    expect(runIds).toHaveLength(4)
    runIds.forEach(id => expect(byRun[id]).toEqual([
      SupportedHooks.PRE_FLOW,
      SupportedHooks.PRE_ACTION, SupportedHooks.POST_ACTION,
      SupportedHooks.PRE_ACTION, SupportedHooks.POST_ACTION,
      SupportedHooks.POST_FLOW,
    ]))
    const ctxIds = ['a', 'b', 'c', 'd'].map(who => {
      expect(ctxByRun[who].size).toBe(1)
      return Array.from(ctxByRun[who])[0] as string
    })
    expect(ctxIds.slice().sort()).toEqual(runIds.slice().sort())
  })

  it('is preserved across a jump', async () => {
    const flows = new Flows()
    const seen = recordRunIds(flows)
    const ctxIds: Array<string | undefined> = []
    flows.register('a', [(data, unsafe, ctx) => { ctxIds.push(ctx!.runId); return { $$: { jump: 'b' } } }])
    flows.register('b', [(data, unsafe, ctx) => { ctxIds.push(ctx!.runId); return { done: true } }])

    await flows.execute('a', {})

    expect(seen.map(s => s.flowName)).toEqual(['a', 'a', 'a', 'b', 'b', 'b'])
    expect(new Set(seen.map(s => s.runId)).size).toBe(1)
    expect(ctxIds).toEqual([seen[0].runId, seen[0].runId])
  })

  it('uses options.runId when given', async () => {
    const flows = new Flows()
    const seen = recordRunIds(flows)
    const ctxIds: Array<string | undefined> = []
    flows.register('f', [(data, unsafe, ctx) => { ctxIds.push(ctx!.runId); return {} }])

    await flows.execute('f', {}, undefined, { runId: 'run-42' })
    await flows.execute('f', {}, {}, { runId: 'run-42' })
    await flows.execute('f', {}, {}, {})

    expect(seen.slice(0, 8).every(s => s.runId === 'run-42')).toBe(true)
    expect(ctxIds.slice(0, 2)).toEqual(['run-42', 'run-42'])
    expect(ctxIds[2]).not.toBe('run-42')
    expect(ctxIds[2]).toBeTruthy()
  })
})
