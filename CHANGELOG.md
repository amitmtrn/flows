# Changelog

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
