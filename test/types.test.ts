import { Flows, Action, Unsafe, DeepReadonly, withRetry, withTimeout, withFallback, withGuard, FallbackInfo } from '../src/index'

type Db = { query(sql: string): string }

describe('typed unsafe', () => {
  it('rejects actions that need ports the Flows does not provide', () => {
    const needsDb = (data: { a: number }, unsafe: { db: Db }) => ({ ...data, r: unsafe.db.query('x') })

    const ok = new Flows<{ db: Db }>()
    ok.register('f', [needsDb])

    const bad = new Flows<{ cache: object }>()
    // @ts-expect-error U lacks `db`
    bad.register('f', [needsDb])

    const loose = new Flows()
    loose.register('f', [needsDb])
    expect(true).toBe(true)
  })

  it('keeps v3 style Action<Value, Return> and exposes Unsafe helper', () => {
    const a: Action<{ x: number }, { y: number }> = (d) => ({ y: d.x })
    type U = Unsafe<{ db: Db }, { n: number }, { extra: 1 }>
    const u: U = { db: { query: () => '' }, extra: 1, state: { n: 1 } }
    expect(a({ x: 1 }, {})).toEqual({ y: 1 })
    expect(u.state.n).toBe(1)
  })

  it('keeps the v3 three-generic execute call compiling', async () => {
    const flows = new Flows()
    flows.register('f', [(d: { a: number }) => ({ b: d.a })])
    const out = await flows.execute<{ a: number; $$?: {} }, { b: number; $$?: {} }, { anything: string }>('f', { a: 1 }, { anything: 'x' })
    expect(out.b).toBe(1)
  })

  it('typed unsafe survives HOA wrapping', () => {
    const needsDb = (data: { a: number }, unsafe: { db: Db }) => ({ ...data, r: unsafe.db.query('x') })
    const wrapped = withRetry(needsDb, { maxAttempts: 2, idempotent: true })
    new Flows<{ db: Db }>().register('f', [wrapped])
    // @ts-expect-error U lacks `db`
    new Flows<{ log: object }>().register('f', [wrapped])
    // @ts-expect-error U lacks `db`
    new Flows<{ log: object }>().register('f', [withTimeout(needsDb, { ms: 10 })])
    // @ts-expect-error U lacks `db`
    new Flows<{ log: object }>().register('f', [withGuard((d: { a: number }) => d.a > 0, needsDb)])
    const fb = withFallback(needsDb, (d: { a: number; fallbackFrom: FallbackInfo }, u: { db: Db }) => ({ f: d.fallbackFrom.code, q: u.db.query('y') }))
    // @ts-expect-error U lacks `db`
    new Flows<{ log: object }>().register('f', [fb])
    new Flows<{ db: Db }>().register('f', [fb])
    expect(true).toBe(true)
  })

  it('DeepReadonly makes nested plain data readonly', () => {
    type R = DeepReadonly<{ a: { b: number[] }; d: Date; fn: () => void }>
    const r: R = { a: { b: [1] }, d: new Date(), fn: () => undefined }
    const _typeOnly = () => {
      // @ts-expect-error readonly
      r.a.b = []
      // @ts-expect-error readonly
      r.a.b.push(2)
    }
    void _typeOnly
    r.d.setTime(0)
    expect(r.a.b[0]).toBe(1)
  })
})
