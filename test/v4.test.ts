import { Flows, SupportedHooks, deepFreeze, Action } from '../src/index'

const flowsWith = (name: string, flow: Action[], ...rest: any[]) => {
  const f = new Flows(...(rest as []))
  f.register(name, flow)
  return f
}

describe('deepFreeze', () => {
  it('freezes plain objects and arrays recursively', () => {
    const v = { a: { b: [{ c: 1 }] }, n: null as any }
    expect(deepFreeze(v)).toBe(v)
    expect(Object.isFrozen(v)).toBe(true)
    expect(Object.isFrozen(v.a)).toBe(true)
    expect(Object.isFrozen(v.a.b)).toBe(true)
    expect(Object.isFrozen(v.a.b[0])).toBe(true)
  })

  it('leaves class instances, Map, Set, Date, Buffer, functions untouched', () => {
    class Client { conn = { open: true } }
    const client = new Client()
    const fn: any = () => 1
    fn.prop = { x: 1 }
    const v = { client, map: new Map(), set: new Set(), date: new Date(), buf: Buffer.from('a'), fn, p: Promise.resolve() }
    deepFreeze(v)
    expect(Object.isFrozen(v)).toBe(true)
    for (const k of ['client', 'map', 'set', 'date', 'buf', 'fn', 'p'] as const) {
      expect(Object.isFrozen(v[k])).toBe(false)
    }
    expect(Object.isFrozen(client.conn)).toBe(false)
    expect(Object.isFrozen(fn.prop)).toBe(false)
    client.conn.open = false
  })

  it('handles cycles and null-prototype objects', () => {
    const a: any = { name: 'a' }
    a.self = a
    const np = Object.create(null)
    np.x = { y: 1 }
    deepFreeze({ a, np })
    expect(Object.isFrozen(a)).toBe(true)
    expect(Object.isFrozen(np.x)).toBe(true)
  })
})

describe('ports and unsafe', () => {
  it('deep-freezes ports once and passes the same unsafe reference to all actions and jumps', async () => {
    const ports = { cfg: { url: 'x' }, list: [1] }
    const seen: any[] = []
    const flows = new Flows({ ports })
    flows.register('a', [
      (d, u) => { seen.push(u); return { ...d, $$: { jump: 'b' } } },
      (d, u) => { seen.push(u); return d },
    ])
    flows.register('b', [(d, u) => { seen.push(u); return d }])
    await flows.execute('a', {})
    expect(seen).toHaveLength(2)
    expect(seen[0]).toBe(seen[1])
    expect(seen[0].cfg).toBe(ports.cfg)
    expect(Object.isFrozen(ports.cfg)).toBe(true)
    expect(Object.isFrozen(ports.list)).toBe(true)
  })

  it('does not freeze when freezePorts is false', () => {
    const ports = { cfg: { url: 'x' } }
    new Flows({ ports, freezePorts: false })
    expect(Object.isFrozen(ports.cfg)).toBe(false)
  })

  it('gives fresh state per execution, or the caller state', async () => {
    const states: any[] = []
    const flows = new Flows({ ports: { p: 1 } })
    flows.register('f', [(d, u: any) => { u.state.n = (u.state.n || 0) + 1; states.push(u.state); return d }])
    await flows.execute('f', {})
    await flows.execute('f', {})
    expect(states[0]).not.toBe(states[1])
    expect(states[0]).toEqual({ n: 1 })
    const mine = { n: 10 }
    await flows.execute('f', {}, { state: mine } as any)
    expect(states[2]).toBe(mine)
    expect(mine.n).toBe(11)
  })

  it('merges scope with ports and rejects collisions', async () => {
    const seen: any[] = []
    const flows = new Flows({ ports: { db: 1 } })
    flows.register('f', [(d, u) => { seen.push(u); return d }])
    await flows.execute('f', {}, { requestId: 'r' } as any)
    expect(seen[0]).toMatchObject({ requestId: 'r', db: 1, state: {} })
    await expect(flows.execute('f', {}, { db: 2 } as any)).rejects.toThrow('unsafe key "db" collides with a port')
  })

  it('behaves like v3 without ports', async () => {
    const seen: any[] = []
    const flows = new Flows()
    flows.register('f', [(d, u) => { seen.push(u); return d }])
    const mine = { a: 1 }
    await flows.execute('f', {}, mine)
    await flows.execute('f', {})
    expect(seen[0]).toBe(mine)
    expect(seen[1]).toEqual({})
    expect('state' in seen[1]).toBe(false)
  })
})

describe('clone option', () => {
  it("'structured' keeps Date, default json stringifies it", async () => {
    const d = new Date(0)
    const s = new Flows({ clone: 'structured' })
    s.register('f', [(data) => data])
    const r: any = await s.execute('f', { d } as any)
    expect(Object.prototype.toString.call(r.d)).toBe('[object Date]')
    expect(r.d.getTime()).toBe(0)

    const j = new Flows()
    j.register('f', [(data) => data])
    const r2: any = await j.execute('f', { d } as any)
    expect(typeof r2.d).toBe('string')
  })

  it('accepts a custom clone function', async () => {
    const clone = jest.fn((v: unknown) => JSON.parse(JSON.stringify(v)))
    const f = flowsWith('f', [(d) => d], { clone })
    await f.execute('f', {})
    expect(clone).toHaveBeenCalled()
  })
})

describe('action context and ACTION_ATTEMPT hook', () => {
  // hand-written wrapper, stands in for a library such as @codeinkit/flows-hoa
  const wrap = (inner: Action): Action =>
    async function wrapper(d, u, ctx) {
      const start = Date.now()
      try {
        const r = await inner(d, u, ctx)
        ctx?.reportAttempt({ wrapper: 'wrap', inner, attempt: 1, outcome: 'success', durationMs: Date.now() - start })
        return r
      } catch (error) {
        ctx?.reportAttempt({ wrapper: 'wrap', inner, attempt: 1, outcome: 'error', error, durationMs: Date.now() - start })
        throw error
      }
    }

  it('passes ctx with flowName, i, clone and reportAttempt', async () => {
    let ctx: any
    const second: Action = (d, _u, c) => { ctx = c; return d }
    const flows = flowsWith('f', [(d) => d, second])
    await flows.execute('f', {})
    expect(ctx).toMatchObject({ flowName: 'f', i: 1, actionFn: second })
    expect(typeof ctx.reportAttempt).toBe('function')
    expect(ctx.clone({ a: [1] })).toEqual({ a: [1] })
  })

  it('fires ACTION_ATTEMPT with flow info added', async () => {
    const inner: Action = (d) => ({ ...d, ok: 1 })
    const wrapped = wrap(inner)
    const flows = flowsWith('f', [wrapped])
    const events: any[] = []
    flows.hook(SupportedHooks.ACTION_ATTEMPT, (e) => events.push(e))
    await flows.execute('f', {})
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ flowName: 'f', i: 0, actionFn: wrapped, wrapper: 'wrap', inner, attempt: 1, outcome: 'success' })
    expect(typeof events[0].durationMs).toBe('number')
  })

  it('reports errors', async () => {
    const boom = new Error('boom')
    const flows = flowsWith('f', [wrap(() => { throw boom })])
    const events: any[] = []
    flows.hook(SupportedHooks.ACTION_ATTEMPT, (e) => events.push(e))
    await expect(flows.execute('f', {})).rejects.toBe(boom)
    expect(events[0]).toMatchObject({ outcome: 'error', error: boom })
  })

  it('a throwing hook does not break the flow', async () => {
    const flows = flowsWith('f', [wrap((d) => ({ ...d, ok: 1 }))])
    flows.hook(SupportedHooks.ACTION_ATTEMPT, () => { throw new Error('hook') })
    await expect(flows.execute('f', {})).resolves.toMatchObject({ ok: 1 })
  })
})
