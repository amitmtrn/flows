# Changelog

## Unreleased

### Changed
- The package is renamed from `@codeinkit/flows` to `@skuldai/flows` and the repository moved to https://github.com/SkuldAI/flows. Install `@skuldai/flows` and update imports (`@skuldai/flows`, `@skuldai/flows/core`). The old npm name `@codeinkit/flows` keeps working but will be deprecated. Entries below keep the name the package had at the time.

## 4.0.0-alpha.1

### Added
- `@codeinkit/flows/core` entry: the engine without `registerFolder` and without any Node built-in, for browsers and bundlers. `@codeinkit/flows` stays the Node entry, its `Flows` extends the core class and adds `registerFolder`.
- `registerModules(modules, { base? })` registers flows from an eager glob import (`import.meta.glob(pattern, { eager: true })`) and returns the registered names. Available on both entries.
- Cancellation: `execute(flowName, input, scope?, { signal })`. The signal is checked before every action (also after a jump); an aborted flow rejects with `signal.reason`, or with an `AbortError`, and fires neither `EXCEPTION` nor `POST_FLOW`. Actions get the signal as `ctx.signal`.
- `runId` in every hook payload and as `ctx.runId`. Generated per execution, or set with `execute(..., { runId })`. Kept across jumps.
- Types `ExecuteOptions`, `FlowsAbortSignal`, `FlowModule`, `RegisterModulesOptions`.
- package.json `exports` (`.`, `./core`, `./dist/*`, `./package.json`) and `typesVersions` for `@codeinkit/flows/core` under `moduleResolution: node`.

### Behaviour changes
- Hook payloads have one more field, `runId`. `ActionContext` has two more optional fields, `signal` and `runId`.
- The package now has an `exports` map. `@codeinkit/flows/dist/<file>` deep imports keep working, with or without the `.js` extension. Paths outside `dist` (other than `package.json`) are no longer importable.
- `execute` with 2 or 3 arguments behaves as before.

## 4.0.0-alpha.0

Higher-Order Actions live in the separate package @codeinkit/flows-hoa.

### Added
- `ports`, `freezePorts` and `clone` constructor options. Ports are deep-frozen once; `deepFreeze` is exported.
- Per-execution `unsafe` of `{...scope, ...ports, state}`, shared by all actions and jumps. A scope key that collides with a port rejects `execute`.
- `ActionContext` as optional third action argument (`flowName`, `i`, `actionFn`, `clone`, `reportAttempt`), plus the `AttemptEvent` type.
- `SupportedHooks.ACTION_ATTEMPT` hook, fired from `ctx.reportAttempt`. Hook errors are swallowed.

### Changed
- `register` accepts `ReadonlyArray`.
- README hook examples use `SupportedHooks` enum values.

### Fixed
- Test suite compile errors (readonly tuples passed to `register`, spread of `{}`-typed data).
- Existing tests use `toHaveBeenCalled*` / `toThrow` (the `toBeCalled*` / `toThrowError` aliases were removed in Jest 30).

### Behaviour changes
- Actions receive a third `ctx` argument.
- One more `SupportedHooks` value (`ACTION_ATTEMPT`).
- Without `ports`, behaviour is as in v3.

See "Migrating from v3" in the README.
