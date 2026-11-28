import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import {
  Flows, SupportedHooks, deepFreeze, defineHoa, getHoaMeta, innermostAction, HOA,
  withRetry, withFallback, withTimeout, withGuard, backoffDelay, ActionTimeoutError, Action,
} from '../src/index'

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
    flows.register('f', [(d, u) => { u.state.n = (u.state.n || 0) + 1; states.push(u.state); return d }])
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

const fakeClock = () => {
  const sleeps: number[] = []
  let t = 0
  return {
    sleeps,
    clock: { sleep: async (ms: number) => { sleeps.push(ms); t += ms }, now: () => t },
    random: () => 0.5,
  }
}

describe('withRetry', () => {
  it('succeeds on 3rd attempt with identical input every attempt', async () => {
    const inputs: any[] = []
    let n = 0
    const flaky: Action = (d) => {
      inputs.push(JSON.stringify(d))
      d.mutated = true
      if (++n < 3) throw new Error('boom')
      return { ...d, ok: true }
    }
    const fc = fakeClock()
    const res = await withRetry(flaky, { maxAttempts: 5, idempotent: true })({ a: 1 }, fc)
    expect(res.ok).toBe(true)
    expect(n).toBe(3)
    expect(new Set(inputs).size).toBe(1)
    expect(inputs[0]).toBe('{"a":1}')
    expect(fc.sleeps).toEqual([50, 100]) // random 0.5 * (100, 200)
  })

  it('does not retry a returned $$.done and passes it through', async () => {
    const a = jest.fn(() => ({ $$: { done: true } }))
    const res = await withRetry(a, { maxAttempts: 3, idempotent: true })({}, fakeClock())
    expect(res).toEqual({ $$: { done: true } })
    expect(a).toHaveBeenCalledTimes(1)
  })

  it('rethrows the final error unchanged', async () => {
    const err = new Error('last')
    const a = jest.fn(() => { throw err })
    await expect(withRetry(a, { maxAttempts: 2, idempotent: 'via-key' })({}, fakeClock())).rejects.toBe(err)
    expect(a).toHaveBeenCalledTimes(2)
  })

  it('stops when retryOn returns false', async () => {
    const a = jest.fn(() => { throw new Error('x') })
    await expect(withRetry(a, { maxAttempts: 5, idempotent: true, retryOn: () => false })({}, fakeClock())).rejects.toThrow('x')
    expect(a).toHaveBeenCalledTimes(1)
  })

  it('validates options at factory time', () => {
    const a: Action = (d) => d
    expect(() => withRetry(a, { maxAttempts: 0, idempotent: true })).toThrow()
    expect(() => withRetry(a, { maxAttempts: 1.5, idempotent: true })).toThrow()
    expect(() => withRetry(a, { maxAttempts: 11, idempotent: true })).toThrow()
    expect(() => withRetry(a, { maxAttempts: 3 } as any)).toThrow(/idempotent/)
    expect(() => withRetry(a, { maxAttempts: 10, idempotent: true })).not.toThrow()
  })

  it('works when called directly without ctx or clock', async () => {
    const res = await withRetry((d) => d, { maxAttempts: 2, idempotent: true })({ a: 1 }, {})
    expect(res).toEqual({ a: 1 })
  })

  it('computes backoffDelay', () => {
    const o = { backoffMs: 100, factor: 2, maxBackoffMs: 500, jitter: false }
    expect(backoffDelay(1, o, Math.random)).toBe(100)
    expect(backoffDelay(2, o, Math.random)).toBe(200)
    expect(backoffDelay(3, o, Math.random)).toBe(400)
    expect(backoffDelay(4, o, Math.random)).toBe(500)
    expect(backoffDelay(3, { ...o, jitter: true }, () => 0.5)).toBe(200)
    expect(backoffDelay(1, {}, () => 1)).toBe(100)
  })
})

describe('withFallback', () => {
  it('calls fallback with original input plus fallbackFrom', async () => {
    const primary: Action = function chargeCard(d) {
      d.partial = true
      throw Object.assign(new Error('declined'), { code: 'E_DECLINED' })
    }
    const fb = jest.fn((d) => d)
    const res = await withFallback(primary, fb)({ amount: 5 }, {})
    expect(fb).toHaveBeenCalledWith(
      { amount: 5, fallbackFrom: { action: 'chargeCard', message: 'declined', code: 'E_DECLINED' } },
      {}, undefined
    )
    expect(res.partial).toBeUndefined()
  })

  it('defaults code to "error" and stringifies non-errors', async () => {
    const fb = jest.fn((d) => d)
    await withFallback(() => { throw 'oops' }, fb)({}, {})
    expect((fb.mock.calls[0] as any)[0].fallbackFrom).toMatchObject({ message: 'oops', code: 'error' })
  })

  it('rethrows when fallbackOn is false', async () => {
    const fb = jest.fn()
    await expect(withFallback(() => { throw new Error('x') }, fb, { fallbackOn: () => false })({}, {})).rejects.toThrow('x')
    expect(fb).not.toHaveBeenCalled()
  })

  it('passes $$ results through without fallback', async () => {
    const fb = jest.fn()
    const res = await withFallback(() => ({ $$: { jump: 'x' } }), fb)({}, {})
    expect(res).toEqual({ $$: { jump: 'x' } })
    expect(fb).not.toHaveBeenCalled()
  })
})

describe('withTimeout', () => {
  it('throws ActionTimeoutError when too slow', async () => {
    const slow: Action = function slowOne() { return new Promise((r) => setTimeout(() => r({}), 200)) }
    const p = withTimeout(slow, { ms: 10 })({}, {})
    await expect(p).rejects.toBeInstanceOf(ActionTimeoutError)
    await p.catch((e) => {
      expect(e).toMatchObject({ name: 'ActionTimeoutError', code: 'ETIMEOUT', action: 'slowOne', ms: 10 })
    })
  })

  it('lets a fast action pass and clears the timer', async () => {
    const spy = jest.spyOn(global, 'clearTimeout')
    const res = await withTimeout(async (d) => ({ ...d, ok: 1 }), { ms: 10000 })({ a: 1 }, {})
    expect(res).toEqual({ a: 1, ok: 1 })
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('validates ms', () => {
    expect(() => withTimeout((d) => d, { ms: 0 })).toThrow()
    expect(() => withTimeout((d) => d, { ms: -1 })).toThrow()
  })
})

describe('withGuard', () => {
  it('runs action when predicate is true', async () => {
    expect(await withGuard((d) => d.go, (d) => ({ ...d, ran: 1 }))({ go: true }, {})).toEqual({ go: true, ran: 1 })
  })

  it('returns input unchanged when false, or runs otherwise', async () => {
    const a = jest.fn()
    expect(await withGuard((d) => d.go, a)({ go: false }, {})).toEqual({ go: false })
    expect(a).not.toHaveBeenCalled()
    expect(await withGuard((d) => d.go, a, { otherwise: (d) => ({ ...d, alt: 1 }) })({ go: false }, {})).toEqual({ go: false, alt: 1 })
  })
})

describe('defineHoa', () => {
  it('names nested HOAs and exposes meta', () => {
    function chargeCard(d: any) { return d }
    const inner = withTimeout(chargeCard, { ms: 5 })
    const outer = withRetry(inner, { maxAttempts: 2, idempotent: true })
    expect(inner.name).toBe('withTimeout(chargeCard)')
    expect(outer.name).toBe('withRetry(withTimeout(chargeCard))')
    expect(getHoaMeta(outer)).toMatchObject({ wrapper: 'withRetry', inner: [inner] })
    expect(innermostAction(outer)).toBe(chargeCard)
    expect(innermostAction(chargeCard)).toBe(chargeCard)
    expect(getHoaMeta(chargeCard)).toBeUndefined()
    expect(Object.keys(outer)).not.toContain(HOA.toString())
    expect(Object.getOwnPropertyDescriptor(outer, HOA)!.enumerable).toBe(false)
  })

  it('names anonymous inner and multiple inners', () => {
    const f = defineHoa(((d: any) => d) as Action, { wrapper: 'w', inner: [(() => 1) as any, function named() {} as any] })
    expect(f.name).toBe('w(anonymous, named)')
    expect(withFallback(function a(d) { return d }, function b(d) { return d }).name).toBe('withFallback(a, b)')
  })
})

describe('ACTION_ATTEMPT hook', () => {
  it('emits attempts in order for retry inside a real flow', async () => {
    let n = 0
    const flaky: Action = function flaky(d) { if (++n < 3) throw new Error('e' + n); return d }
    const wrapped = withRetry(flaky, { maxAttempts: 3, idempotent: true })
    const flows = new Flows()
    flows.register('f', [wrapped])
    const events: any[] = []
    flows.hook(SupportedHooks.ACTION_ATTEMPT, (e) => events.push(e))
    await flows.execute('f', {}, fakeClock() as any)
    expect(events.map((e) => [e.attempt, e.outcome])).toEqual([[1, 'error'], [2, 'error'], [3, 'success']])
    expect(events[0]).toMatchObject({ flowName: 'f', i: 0, actionFn: wrapped, wrapper: 'withRetry', inner: flaky })
    expect(events[0].error).toBeInstanceOf(Error)
    expect(typeof events[0].durationMs).toBe('number')
  })

  it('emits fallback then the fallback outcome', async () => {
    const primary: Action = function p() { throw new Error('x') }
    const fb: Action = function fb(d) { return d }
    const flows = flowsWith('f', [withFallback(primary, fb)])
    const events: any[] = []
    flows.hook(SupportedHooks.ACTION_ATTEMPT, (e) => events.push(e))
    await flows.execute('f', {})
    expect(events.map((e) => [e.inner, e.attempt, e.outcome])).toEqual([[primary, 1, 'fallback'], [fb, 1, 'success']])
  })

  it('reports timeout and skipped', async () => {
    const flows = flowsWith('f', [withGuard(() => false, (d) => d)])
    flows.register('t', [withTimeout(() => new Promise<any>(() => {}), { ms: 5 })])
    const events: any[] = []
    flows.hook(SupportedHooks.ACTION_ATTEMPT, (e) => events.push(e.outcome))
    await flows.execute('f', {})
    await expect(flows.execute('t', {})).rejects.toBeInstanceOf(ActionTimeoutError)
    expect(events).toEqual(['skipped', 'timeout'])
  })

  it('a throwing hook does not break the flow', async () => {
    const flows = flowsWith('f', [withRetry((d) => ({ ...d, ok: 1 }), { maxAttempts: 2, idempotent: true })])
    flows.hook(SupportedHooks.ACTION_ATTEMPT, () => { throw new Error('hook') })
    await expect(flows.execute('f', {})).resolves.toMatchObject({ ok: 1 })
  })

  it('gives plain actions a context', async () => {
    let ctx: any
    const flows = flowsWith('f', [(d, _u, c) => { ctx = c; return d }])
    await flows.execute('f', {})
    expect(ctx).toMatchObject({ flowName: 'f', i: 0 })
    expect(typeof ctx.reportAttempt).toBe('function')
  })
})

describe('registerFolder', () => {
  it('registers in sorted order so init fragments concatenate deterministically', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flows-'))
    try {
      const write = (rel: string, name: string) => {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
        fs.writeFileSync(path.join(dir, rel), `exports.default = [function ${name}(d) { return d }]`)
      }
      // written in reverse order on purpose
      write('z/init.js', 'init_c')
      write('y/init.js', 'init_b')
      write('x/init.js', 'init_a')
      write('init.js', 'init_root')
      write('sub/s.js', 's')
      const flows = new Flows()
      await flows.registerFolder(dir)
      const init = (flows as any).flows.get('init') as Action[]
      expect(init.map((f) => f.name)).toEqual(['init_root', 'init_a', 'init_b', 'init_c'])
      expect((flows as any).flows.has(path.join('sub', 's'))).toBe(true)
    } finally {
      (fs as any).rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('HOAs honour the clone option', () => {
  it("keeps Date inside a withRetry wrapped action with clone: 'structured'", async () => {
    let seen: unknown
    const act: Action = (d) => { seen = d.when; return { ok: true } }
    const f = new Flows({ clone: 'structured' })
    f.register('f', [withRetry(act, { maxAttempts: 2, idempotent: true })])
    await f.execute<any>('f', { when: new Date(5) })
    expect(Object.prototype.toString.call(seen)).toBe('[object Date]')
    expect((seen as Date).getTime()).toBe(5)
  })
})
