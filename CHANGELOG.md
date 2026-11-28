# Changelog

## 4.0.0-alpha.0

### Added
- `Flows<U>` typed `unsafe`, `Action<D, R, U>`, `Unsafe<P, S, R>` helper type.
- `ports`, `freezePorts` and `clone` constructor options; per-execution `state`; `deepFreeze`.
- Higher-Order Actions: `defineHoa`, `getHoaMeta`, `innermostAction`, `HOA`, `HoaMeta`, `HigherOrderAction`.
- Standard HOAs: `withRetry` (+ `backoffDelay`), `withFallback`, `withTimeout` (+ `ActionTimeoutError`), `withGuard`.
- `ActionContext` as third action argument and the `SupportedHooks.ACTION_ATTEMPT` hook.

### Changed
- `register` accepts `ReadonlyArray`.
- `registerFolder` sorts entries and registers sequentially (deterministic `init` order).
- Actions receive a third argument (`ctx`).
- `tsconfig` enables `strictFunctionTypes`.
- README hook examples use `SupportedHooks` enum values.
- `engines.node >= 16`.

### Fixed
- Test suite compile errors (readonly tuples passed to `register`, spread of `{}`-typed data).
- Existing tests use `toHaveBeenCalled*` / `toThrow` (the `toBeCalled*` / `toThrowError` aliases were removed in Jest 30).

See "Migrating from v3" in the README.
