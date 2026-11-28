import { Flows, Action, Unsafe } from '../src/index'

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
})
