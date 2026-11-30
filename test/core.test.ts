import * as fs from 'fs'
import * as path from 'path'

import { Flows as CoreFlows, SupportedHooks as CoreHooks, deepFreeze as coreDeepFreeze, Action } from '../src/core'
import { Flows, SupportedHooks, deepFreeze } from '../src/index'
import * as helloModule from './fixtures/flows/hello'
import * as worldModule from './fixtures/flows/nested/world'

const builtinModules: string[] = require('module').builtinModules
const root = path.join(__dirname, '..')

const stripComments = (source: string) => source
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/([;{}),])\s*\/\/.*$/gm, '$1')

const specifiersOf = (code: string): string[] => {
  const found: string[] = []
  const patterns = [
    /\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]/g,
  ]
  for (const re of patterns) {
    let m: RegExpExecArray | null
    while ((m = re.exec(code))) found.push(m[1])
  }
  return found
}

/** src/core.ts plus every file reachable from it through relative imports */
const collectCoreSources = () => {
  const files = new Map<string, string>()
  const external = new Set<string>()
  const visit = (file: string) => {
    if (files.has(file)) return
    const code = stripComments(fs.readFileSync(file, 'utf8'))
    files.set(file, code)
    for (const spec of specifiersOf(code)) {
      if (spec.startsWith('.')) {
        const base = path.resolve(path.dirname(file), spec)
        const target = [`${base}.ts`, path.join(base, 'index.ts')].find(f => fs.existsSync(f))
        if (!target) throw new Error(`cannot resolve ${spec} from ${file}`)
        visit(target)
      } else {
        external.add(spec)
      }
    }
  }
  visit(path.join(root, 'src', 'core.ts'))
  return { files, external }
}

describe('core entry is browser safe', () => {
  const { files, external } = collectCoreSources()

  it('follows the relative imports of src/core.ts', () => {
    const names = Array.from(files.keys()).map(f => path.relative(root, f).split(path.sep).join('/'))
    expect(names).toEqual(expect.arrayContaining(['src/core.ts', 'src/freeze.ts']))
    expect(names).not.toContain('src/index.ts')
  })

  it('imports no Node built-in', () => {
    expect(Array.from(external)).toEqual(['debug'])
    for (const spec of Array.from(external)) {
      expect(spec.startsWith('node:')).toBe(false)
      expect(builtinModules).not.toContain(spec.split('/')[0])
    }
  })

  it('uses no Node global', () => {
    files.forEach((code, file) => {
      const offending = code.match(/\bprocess\s*[.\[]|\bBuffer\b|\b__dirname\b|\b__filename\b|\brequire\s*\(|\bglobal\./)
      expect(offending ? `${file}: ${offending[0]}` : null).toBeNull()
    })
  })

  it('the static check itself catches offenders', () => {
    expect(specifiersOf(stripComments("import * as fs from 'fs'\nconst p = require('node:path')\n// import 'os'"))).toEqual(['fs', 'node:path'])
  })
})

describe('core and node entries', () => {
  it('runs a flow end to end with ports from the core entry', async () => {
    const flows = new CoreFlows({ ports: { db: { get: (id: number) => ({ id, name: 'row' }) } } })
    const hooks: string[] = []
    flows.hook(CoreHooks.PRE_FLOW, () => hooks.push('pre_flow'))
    flows.hook(CoreHooks.POST_ACTION, () => hooks.push('post_action'))
    flows.hook(CoreHooks.POST_FLOW, () => hooks.push('post_flow'))
    flows.register('load', [
      (data: any, unsafe: any) => ({ row: unsafe.db.get(data.id) }),
      (data: any, unsafe: any) => ({ ...data, frozen: Object.isFrozen(unsafe.db), scope: unsafe.requestId }),
    ])

    const out = await flows.execute<any>('load', { id: 7 }, { requestId: 'abc' })

    expect(out).toEqual({ row: { id: 7, name: 'row' }, frozen: true, scope: 'abc', $$: {} })
    expect(hooks).toEqual(['pre_flow', 'post_action', 'post_action', 'post_flow'])
  })

  it('core Flows has no registerFolder, node Flows has both and extends core', () => {
    const core = new CoreFlows()
    const node = new Flows()

    expect((core as any).registerFolder).toBeUndefined()
    expect(typeof core.registerModules).toBe('function')
    expect(typeof node.registerFolder).toBe('function')
    expect(typeof node.registerModules).toBe('function')
    expect(node).toBeInstanceOf(CoreFlows)
    expect(node).toBeInstanceOf(Flows)
    expect(core).not.toBeInstanceOf(Flows)
  })

  it('node entry re-exports the core values', () => {
    expect(SupportedHooks).toBe(CoreHooks)
    expect(deepFreeze).toBe(coreDeepFreeze)
    expect(Flows).not.toBe(CoreFlows)
  })

  it('registerFolder on the node entry names flows by relative path', async () => {
    const flows = new Flows()
    await flows.registerFolder(path.join(__dirname, 'fixtures', 'flows'))

    expect(await flows.execute<any>('hello', { name: 'bob' })).toEqual({ greeting: 'hello bob', $$: {} })
    expect(await flows.execute<any>(path.join('nested', 'world'), { n: 1 })).toEqual({ n: 20, $$: {} })
  })
})

describe('registerModules', () => {
  const a: Action = () => ({ ran: 'a' })
  const b: Action = () => ({ ran: 'b' })

  it('registers an eager glob shaped object and returns the names', async () => {
    const flows = new CoreFlows()
    const names = flows.registerModules({
      './flows/a/b.ts': { default: [a] },
      './flows/top.ts': { default: [b], somethingElse: 1 },
    })

    expect(names).toEqual(['a/b', 'top'])
    expect(await flows.execute('a/b', {})).toEqual({ ran: 'a', $$: {} })
    expect(await flows.execute('top', {})).toEqual({ ran: 'b', $$: {} })
  })

  it('works with real module namespace objects', async () => {
    const flows = new CoreFlows()
    const names = flows.registerModules({
      './flows/hello.ts': helloModule,
      './flows/nested/world.ts': worldModule,
    })

    expect(names).toEqual(['hello', 'nested/world'])
    expect(await flows.execute<any>('nested/world', { n: 2 })).toEqual({ n: 30, $$: {} })
  })

  it.each(['./flows', './flows/', 'flows/', 'flows'])('accepts base %p', (base) => {
    const flows = new CoreFlows()

    expect(flows.registerModules({ './flows/a/b.ts': { default: [a] } }, { base })).toEqual(['a/b'])
  })

  it('base can be deeper than one directory and only strips a leading match', () => {
    const flows = new CoreFlows()
    const names = flows.registerModules({
      './src/flows/booking/submit_booking.ts': { default: [a] },
      './other/flows/x.ts': { default: [b] },
    }, { base: './src/flows' })

    expect(names).toEqual(['booking/submit_booking', 'other/flows/x'])
  })

  it('an empty base keeps the full path', () => {
    const flows = new CoreFlows()

    expect(flows.registerModules({ './flows/a/b.ts': { default: [a] } }, { base: '' })).toEqual(['flows/a/b'])
  })

  it('strips the longest common directory when no base is given', () => {
    const flows = new CoreFlows()

    expect(flows.registerModules({
      './src/flows/booking/submit.ts': { default: [a] },
      './src/flows/booking/cancel.js': { default: [a] },
      './src/flows/users/login.ts': { default: [b] },
    })).toEqual(['booking/submit', 'booking/cancel', 'users/login'])

    // directories are compared whole, "flows" and "flows2" share nothing
    expect(new CoreFlows().registerModules({
      './flows/a.ts': { default: [a] },
      './flows2/a.ts': { default: [b] },
    })).toEqual(['flows/a', 'flows2/a'])

    // keys without ./ and files at the top level
    expect(new CoreFlows().registerModules({
      'a.ts': { default: [a] },
      'sub/b.ts': { default: [b] },
    })).toEqual(['a', 'sub/b'])
  })

  it('drops everything after the first dot, like registerFolder', () => {
    const flows = new CoreFlows()

    expect(flows.registerModules({ './flows/a.flow.ts': { default: [a] } }, { base: './flows' })).toEqual(['a'])
  })

  it('merges init flows through register', async () => {
    const flows = new CoreFlows()
    const names = flows.registerModules({
      './flows/init.ts': { default: [() => ({ order: ['root'] })] },
      './flows/users/init.ts': { default: [(d: any) => ({ order: [...d.order, 'users'] })] },
    })

    expect(names).toEqual(['init', 'users/init'])
    expect(await flows.execute('init', {})).toEqual({ order: ['root', 'users'], $$: {} })
  })

  it('skips modules without an array default export', async () => {
    const flows = new CoreFlows()
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const names = flows.registerModules({
      './flows/a.ts': { default: [a] },
      './flows/helpers.ts': { helper: () => 1 },
      './flows/object.ts': { default: { not: 'a flow' } },
      './flows/nothing.ts': null,
      './flows/text.ts': 'raw',
    })

    expect(names).toEqual(['a'])
    expect(await flows.execute<any>('helpers', { untouched: true })).toEqual({ untouched: true })
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('throws a TypeError for a non eager glob and registers nothing', async () => {
    const flows = new CoreFlows()
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const lazy = {
      './flows/a.ts': { default: [a] },
      './flows/b.ts': () => Promise.resolve({ default: [b] }),
    }

    expect(() => flows.registerModules(lazy)).toThrow(TypeError)
    expect(() => flows.registerModules(lazy)).toThrow(/eager: true/)
    expect(await flows.execute<any>('a', { untouched: true })).toEqual({ untouched: true })
    warn.mockRestore()
  })

  it('returns an empty list for no modules and exists on the node entry', () => {
    expect(new CoreFlows().registerModules({})).toEqual([])
    expect(new Flows().registerModules({ './flows/a.ts': { default: [a] } })).toEqual(['a'])
  })
})

describe('back-compat and packaging', () => {
  it('3-argument execute is unchanged', async () => {
    const flows = new Flows()
    const seen: any[] = []
    flows.register('f', [(data: any, unsafe: any, ctx: any) => {
      seen.push(unsafe, ctx.signal)
      return { ...data, b: 2 }
    }])
    const scope = { s: 1 }

    expect(await flows.execute<any>('f', { a: 1 }, scope)).toEqual({ a: 1, b: 2, $$: {} })
    expect(await flows.execute<any>('f', { a: 1 })).toEqual({ a: 1, b: 2, $$: {} })
    expect(seen[0]).toBe(scope)
    expect(seen[1]).toBeUndefined()
  })

  it('package.json exposes ".", "./core" and deep dist imports', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))

    expect(pkg.main).toBe('./dist/index.js')
    expect(pkg.types).toBe('./dist/index.d.ts')
    expect(pkg.exports['.']).toEqual({ types: './dist/index.d.ts', default: './dist/index.js' })
    expect(pkg.exports['./core']).toEqual({ types: './dist/core.d.ts', default: './dist/core.js' })
    expect(pkg.exports['./dist/*']).toBeDefined()
    expect(pkg.exports['./package.json']).toBe('./package.json')
    expect(pkg.typesVersions).toEqual({ '*': { core: ['dist/core.d.ts'] } })
  })

  it('node resolves the package entries and deep dist imports through "exports"', () => {
    const { execFileSync } = require('child_process')
    const script = path.join(__dirname, 'fixtures', 'resolve-check.js')
    const resolved = JSON.parse(execFileSync(process.execPath, [script], { cwd: root, encoding: 'utf8' }))
    const engine = ['Flows', 'SupportedHooks', '__esModule', 'deepFreeze']

    expect(resolved['@codeinkit/flows']).toEqual(engine)
    expect(resolved['@codeinkit/flows/core']).toEqual(engine)
    expect(resolved['@codeinkit/flows/dist/index.js']).toEqual(engine)
    expect(resolved['@codeinkit/flows/dist/index']).toEqual(engine)
    expect(resolved['@codeinkit/flows/dist/core']).toEqual(engine)
    expect(resolved['@codeinkit/flows/dist/freeze.js']).toEqual(['__esModule', 'deepFreeze'])
    expect(resolved['@codeinkit/flows/dist/freeze']).toEqual(['__esModule', 'deepFreeze'])
    expect(resolved['@codeinkit/flows/package.json']).toContain('exports')
  })

  it('a consumer type checks against the built package (exports, 3.x calls, real AbortSignal)', () => {
    const ts = require('typescript')
    const program = ts.createProgram([path.join(__dirname, 'fixtures', 'consumer.ts')], {
      noEmit: true,
      strict: true,
      skipLibCheck: true,
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.Node16,
      moduleResolution: ts.ModuleResolutionKind.Node16,
      lib: ['lib.es2020.d.ts', 'lib.dom.d.ts'],
      types: [],
    })
    const messages = ts.getPreEmitDiagnostics(program)
      .map((d: any) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))

    expect(messages).toEqual([])
  })

  it('built dist/core.js loads without fs or path', async () => {
    const built = path.join(root, 'dist', 'core.js')
    const code = stripComments(fs.readFileSync(built, 'utf8'))

    expect(Array.from(new Set(specifiersOf(code))).sort()).toEqual(['./freeze', 'debug'])
    expect(code).not.toMatch(/\bprocess\s*\.|\bBuffer\b|\b__dirname\b/)
    expect(fs.existsSync(path.join(root, 'dist', 'core.d.ts'))).toBe(true)

    const dist = require(built)
    const flows = new dist.Flows()

    expect(dist.Flows.prototype.registerFolder).toBeUndefined()
    expect(flows.registerModules({ './flows/a.ts': { default: [() => ({ ok: true })] } })).toEqual(['a'])
    expect(await flows.execute('a', {})).toEqual({ ok: true, $$: {} })
  })

  it('built dist/index.js keeps the node API', () => {
    const dist = require(path.join(root, 'dist', 'index.js'))
    const core = require(path.join(root, 'dist', 'core.js'))

    expect(typeof dist.Flows.prototype.registerFolder).toBe('function')
    expect(typeof dist.Flows.prototype.registerModules).toBe('function')
    expect(new dist.Flows()).toBeInstanceOf(core.Flows)
    expect(dist.SupportedHooks).toBe(core.SupportedHooks)
    expect(typeof dist.deepFreeze).toBe('function')
  })
})
