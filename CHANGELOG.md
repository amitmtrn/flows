# Changelog

## 4.0.0-alpha.0

### Breaking / behaviour changes
- (a) `engines.node` is now `>=16`.
- (b) `registerFolder` registers sequentially in sorted order (v3: parallel, nondeterministic order), so `init` fragments concatenate deterministically.
- (c) Actions receive a third `ctx` argument. Only actions that read `arguments.length` or declare a third parameter are affected.
- (d) `Action` has a third generic `U` (default `any`): non-breaking.
- (e) `execute` keeps three type parameters, `execute<T, S, X extends Partial<U>>`; v3 `execute<T, S, U>` calls still compile. On a typed `Flows<U>` the scope must be `Partial<U>`.
- (f) `Unsafe<P, S, R>` is `DeepReadonly<P> & R & { state: S }`; ports are readonly at the type level.
- (g) With `ports`, `execute` rejects a scope key that collides with a port (the promise rejects) and adds `state` to `unsafe`. Ports are deep-frozen unless `freezePorts: false`. Without `ports`, behaviour is as in v3.
- (h) `register` takes `ReadonlyArray`, and typed `Flows<U>` rejects actions whose `unsafe` type needs more than `U`. Untyped `new Flows()` is unaffected.
- (i) New `ACTION_ATTEMPT` hook value in `SupportedHooks`; code that enumerates the enum sees one more entry.
- (j) `tsconfig` enables `strictFunctionTypes` (affects building this package only).

### Added
- Standard HOAs are generic and keep the wrapped action's `D`, `R` and `U`; `FallbackInfo` type exported.
- `ActionContext.clone`: HOAs snapshot data with the Flows `clone` option (falls back to JSON when no ctx).
- `DeepReadonly<T>` export.
- README API reference table.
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
