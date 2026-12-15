<p align="center">
  <a href="" rel="noopener">
    
  </a>
</p>

<h3 align="center">@skuldai/flows</h3>

<div align="center">

[![Status](https://img.shields.io/badge/status-active-success.svg)]()
[![GitHub Issues](https://img.shields.io/github/issues/SkuldAI/flows.svg)](https://github.com/SkuldAI/flows/issues)
[![GitHub Pull Requests](https://img.shields.io/github/issues-pr/SkuldAI/flows.svg)](https://github.com/SkuldAI/flows/pulls)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](https://choosealicense.com/licenses/mit/)

</div>

---

<p align="center"> 
  Flows is a library that aim to make writing code concept flow based.
  <br> 
</p>

## 📝 Table of Contents

- [About](#about)
- [Getting Started](#getting_started)
- [Deployment](#deployment)
- [Usage](#usage)
- [Ports and unsafe (v4)](#ports-and-unsafe-v4)
- [Action context and the ACTION_ATTEMPT hook](#action-context-and-the-action_attempt-hook)
- [Cloning](#cloning)
- [Browser / bundlers](#browser--bundlers)
- [Cancellation](#cancellation)
- [runId in hooks](#runid-in-hooks)
- [Migrating from v3](#migrating-from-v3)
- [Built Using](#built_using)
- [Contributing](#contributing)
- [Authors](#authors)
- [Acknowledgments](#acknowledgement)

## 🧐 About <a name = "about"></a>

When writing code we want to build a good architecture in order to scale and maintain our code.

Nowadays the most common architectures are MVC-like (Model View Controller).

MVC is great, but it lacks the ability to separate the code to readable chunks, which makes the code harder to maintain and scale when it grows larger.

A flow based approach can help keep the architecture clean, and easy to scale.

When writing in flow base architecture every action (function in flow) can stand by itself, this fact makes the code separable which also makes it also easy to check, debug and develop.

## 🏁 Getting Started <a name = "getting_started"></a>
### Prerequisites

[NodeJS](https://nodejs.org/)

### Installing

```
npm i @skuldai/flows
```

## 🔧 Running the tests <a name = "tests"></a>

```
npm test
```
### Example

```js
const { Flows, SupportedHooks } = require('@skuldai/flows');

//create the flow
const flows = new Flows();

//first action
function first_action(flowData) {
  console.log('action can do simple stuff');
  const variable = 'all variable should be in the function scope (no state outside an action)';
  return {
    ...flowData,
    variable: 'returning object will move all the data to the next action in the flow'
  };
}

//second action
function second_action(flowData) {
  console.log(flowData.variable);
  //this function will throw an exception since it doesn't return an object
  //return {...flowData}
}

//third action
function third_action(flowData) {
  console.log('flowData is unique on each action therefore you need to add only serialize variable default serialization use JSON.stringify');
  return {message:'done'};
}

//register the functions to the flow
flows.register('flow_name', [first_action, second_action, third_action]);

//register a PRE_ACTION hook that will printout the input of each function
flows.hook(SupportedHooks.PRE_ACTION, ({flowName, input, i, actionFn}) => {
  console.log(input);
});

//register an EXCEPTION hook that will printout the error
flows.hook(SupportedHooks.EXCEPTION, ({flowName, input, i, actionFn, error}) => {
  console.log(error);
});

//execute the flow
flows.execute('flow_name', {});

```

## 🎈 Usage <a name="usage"></a>
there are 2 basic things you can do with flow, register and execute.

### Flow Registration
```js
// the flow name should always be a string
// the array in the second parameter is the list of action, each action is a function, 
// it's called action because it's a part of a flow.
// the flows library will execute the actions in order.
flows.register('flow_name', []);
```

### Flow Execution
```js
// the flow name should be a name that was registered, it the flow is not registered an error will occurs
// the second parameter is the initial data that pass to the first action
flows.execute('flow_name', {});
```

### Actions
An action is a function that exists in a flow.

An action can be async, meaning it will return promise that resolve some data. If the promise is rejected and nothing catches the exception it will be available in the exception hook.

An action gets data through the 'data' parameter. That data is the data returned from the previous action (or from the flow execution command, if this is the first action).

Actions are required to return an object when it is done (that will be sent to the next action).
The returned data must be serializable with `JSON.stringify()`.

### The $$ object
When returning a data object from an action, the action can also pass execution instructions to the flow.
It does that by adding a "$$" object to the returned object.

The $$ object supports the following:

  * done - boolean - indicates to the flow execution to end the flow
  * jump - string - the name of another flow to jump to

#### done example
```js
function action(data) {
  return {$$: {done: true}};
}
```

#### jump example
```js
function action(data) {
  return {$$: {jump: 'other_flow'}};
}
```

### Hooks

hook registration is done with
```js
flows.hook(SupportedHooks.PRE_ACTION, () => {});
```

there are 6 types of hooks, available as `SupportedHooks` enum values: `PRE_ACTION`, `POST_ACTION`, `PRE_FLOW`, `POST_FLOW`, `EXCEPTION`, `ACTION_ATTEMPT`. The enum values are uppercase strings; lowercase names such as `'pre_action'` are not accepted.

  * PRE_FLOW - run at the beginning of the flow `flows.hook(SupportedHooks.PRE_FLOW, ({flowName, input}) => {});`
  * POST_FLOW - run at the end of the flow `flows.hook(SupportedHooks.POST_FLOW, ({flowName, output}) => {});`
  * PRE_ACTION - run at the beginning of each action `flows.hook(SupportedHooks.PRE_ACTION, ({flowName, i, actionFn, input}) => {});`
  * POST_ACTION - run at the end of each action  `flows.hook(SupportedHooks.POST_ACTION, ({flowName, i, actionFn, input, output}) => {});`
  * EXCEPTION - run when exception accrue in action `flows.hook(SupportedHooks.EXCEPTION, ({flowName, i, actionFn, input, error}) => {});`

the parameters that pass to the hooks are

  * flowName - a string represent the flow name
  * runId - a string that identifies the execution, see [runId in hooks](#runid-in-hooks)
  * input - the object provided to the action
  * output - the object returned by the action
  * i - the index of the action in the flow
  * actionFn - the function of the action
  * error - the error of the exception

`ACTION_ATTEMPT` is described in [Action context and the ACTION_ATTEMPT hook](#action-context-and-the-action_attempt-hook).


## Ports and unsafe (v4)

Ports are shared dependencies (db clients, config, loggers) handed to every action.

```js
const flows = new Flows({ ports: { db, config: { retries: 3 } }, freezePorts: true, clone: 'json' });
```

Options: `new Flows({ ports?, freezePorts?, clone? })`.

* `ports` are deep-frozen once, in the constructor, unless `freezePorts: false`. `deepFreeze` freezes plain objects and arrays only. Class instances, `Map` and `Date` are left untouched, so a `db` client instance stays usable.
* Each `execute(flowName, input, scope?)` builds ONE unsafe object, `{...scope, ...ports, state}`, and passes it as the 2nd argument to every action of that execution, including actions reached through jumps.
* `state` is a fresh `{}` for every execution, or `scope.state` if you pass one.
* If a `scope` key (other than `state`) has the same name as a port, `execute` rejects with `unsafe key "<key>" collides with a port`.
* Without `ports`, behaviour is the same as v3: the unsafe object is `scope || {}`.

```js
async function load({ id }, { db, config, state }) {
  state.startedAt = Date.now();
  return { row: await db.get(id), retries: config.retries };
}

flows.register('load', [load]);
await flows.execute('load', { id: 1 }, { requestId: 'abc' });
```

## Action context and the ACTION_ATTEMPT hook

Actions receive an optional 3rd argument, `ctx`:

* `ctx.flowName` - name of the running flow
* `ctx.i` - index of the action in the flow
* `ctx.actionFn` - the action function itself
* `ctx.clone(v)` - the instance's resolved clone function (see [Cloning](#cloning))
* `ctx.signal` - the signal given to `execute`, or `undefined` (see [Cancellation](#cancellation))
* `ctx.runId` - id of the current execution (see [runId in hooks](#runid-in-hooks))
* `ctx.reportAttempt({ wrapper, inner, attempt, outcome, error?, durationMs })` - fires the `ACTION_ATTEMPT` hook. `outcome` is one of `'success' | 'error' | 'timeout' | 'fallback' | 'skipped'`.

The hook receives the reported fields plus `flowName`, `runId`, `i` and `actionFn`. Errors thrown by hook handlers are swallowed, so a hook cannot break a flow.

```js
flows.hook(SupportedHooks.ACTION_ATTEMPT, ({ flowName, i, wrapper, attempt, outcome, durationMs }) => {
  console.log(flowName, i, wrapper, attempt, outcome, durationMs);
});

// a hand-written wrapper action that retries and reports every attempt
const withRetry = (inner, times = 3) => async (data, unsafe, ctx) => {
  for (let attempt = 1; ; attempt++) {
    const start = Date.now();
    try {
      const out = await inner(data, unsafe, ctx);
      ctx.reportAttempt({ wrapper: 'retry', inner, attempt, outcome: 'success', durationMs: Date.now() - start });
      return out;
    } catch (error) {
      ctx.reportAttempt({ wrapper: 'retry', inner, attempt, outcome: 'error', error, durationMs: Date.now() - start });
      if (attempt >= times) throw error;
    }
  }
};
```

Wrapper libraries such as `@codeinkit/flows-hoa` (retry, fallback, timeout, guard) build on this mechanism. They are NOT part of core.

## Cloning

Flows clones data between actions and at the start and end of a flow. The `clone` option selects how:

```js
new Flows();                          // 'json' (default): JSON.parse(JSON.stringify(v))
new Flows({ clone: 'structured' });   // global structuredClone; throws at construction if it is unavailable
new Flows({ clone: (v) => myClone(v) }); // custom function
```

Any other value throws. The resolved function is available to actions as `ctx.clone`.

## Browser / bundlers

The package has two entries:

* `@skuldai/flows` - the Node entry. Everything below plus `registerFolder(folder)`, which needs `fs` and `path`.
* `@skuldai/flows/core` - the same engine without `registerFolder` and without any Node built-in, so it can be bundled for the browser (Vite, webpack, esbuild...). Its only dependency is `debug`, which is browser compatible.

Both entries export the same `SupportedHooks`, `deepFreeze` and types. The Node `Flows` class extends the core one.

In a bundler there is no folder to read, so register the flow files with `registerModules`. It takes the object that Vite's `import.meta.glob` returns with `{ eager: true }`:

```js
import { Flows } from '@skuldai/flows/core';

const flows = new Flows({ ports: { api } });

// src/flows/booking/submit_booking.ts -> flow "booking/submit_booking"
const names = flows.registerModules(
  import.meta.glob('./flows/**/*.ts', { eager: true }),
  { base: './flows' }
);
```

`registerModules(modules, options?)`:

* Each key is a file path and each value a module whose `default` export is the array of actions, the same file layout `registerFolder` uses.
* The flow name is the key without the leading `./`, without `options.base` (`'./flows'`, `'./flows/'`, `'flows/'` and `'flows'` are the same), and cut at the first `.` (so the extension is dropped).
* Without `base`, the longest directory shared by ALL keys is removed. That is what you want for a single glob, but note that a glob matching one file, or files of a single sub folder, loses that folder too. Pass `base` when the names must not depend on which files exist.
* Flows are registered through `register`, so `init` flows are merged the same way.
* Modules without an array `default` export (helpers, types) are skipped.
* A function value means the glob was not eager. `registerModules` then throws a `TypeError` and registers nothing.
* It returns the list of registered flow names. It is also available on the Node entry.

## Cancellation

`execute` takes a 4th argument, `options`, with an optional `signal` (an `AbortSignal`, or any object with `aborted` and optionally `reason`):

```js
const controller = new AbortController();

const run = flows.execute('search', { q }, {}, { signal: controller.signal });

// later, e.g. when the user leaves the page
controller.abort();

try {
  await run;
} catch (error) {
  if (error.name === 'AbortError') return; // cancelled
  throw error;
}
```

* The signal is checked before every action, including the first action after a `$$.jump`. When it is aborted the flow stops there and `execute` rejects. The result of the action that was running is discarded.
* If the signal is already aborted when `execute` is called, it rejects immediately: no action runs and no hook fires.
* The rejection value is `signal.reason` when it is defined (a real `AbortSignal` always has one, an `AbortError` by default). Otherwise it is an `Error` with `name === 'AbortError'` and the message `flow "<name>" aborted`.
* A cancelled flow does not fire `EXCEPTION` (no action threw) and does not fire `POST_FLOW`.
* Flows never interrupts an action that is already running. The signal is available as `ctx.signal`, so the action can pass it on:

```js
async function search({ q }, { api }, ctx) {
  const res = await fetch(`${api}/search?q=${q}`, { signal: ctx.signal });
  return { results: await res.json() };
}
```

* If an action throws because of the abort (e.g. `fetch` rejecting with its `AbortError`), that is an ordinary action error: `EXCEPTION` fires and the error is rethrown, as for any other error.
* The check happens only before an action. If the signal is aborted while the last action of the flow is running, there is nothing left to stop and the flow completes normally.
* `ctx.signal` is `undefined` when no signal was given. The signal is not added to the `unsafe` object.

## runId in hooks

Every `execute` call has a `runId`, a string that identifies that one execution. It is part of every hook payload (`PRE_FLOW`, `PRE_ACTION`, `POST_ACTION`, `POST_FLOW`, `EXCEPTION`, `ACTION_ATTEMPT`) and available to actions as `ctx.runId`, so events of concurrent runs of the same flow can be told apart:

```js
flows.hook(SupportedHooks.PRE_FLOW, ({ runId, flowName }) => ui.started(runId, flowName));
flows.hook(SupportedHooks.POST_ACTION, ({ runId, i }) => ui.progress(runId, i));
flows.hook(SupportedHooks.POST_FLOW, ({ runId }) => ui.finished(runId));
flows.hook(SupportedHooks.EXCEPTION, ({ runId, error }) => ui.failed(runId, error));
```

* The id is generated for each execution and is unique within the process. Pass your own with `flows.execute(name, input, scope, { runId: 'my-id' })`.
* It stays the same across `$$.jump`s, for the whole execution.
* It is never added to the flow data.
* A flow cancelled through `options.signal` fires neither `POST_FLOW` nor `EXCEPTION`; the rejected promise of `execute` is the place to learn about it.

## Migrating from v3

* The package is renamed: install `@skuldai/flows` instead of `@codeinkit/flows` and update the imports.
* Actions get a 3rd argument, `ctx`. Existing 2-argument actions work unchanged.
* New `SupportedHooks.ACTION_ATTEMPT` enum value. Every hook payload has one more field, `runId`.
* `register` accepts a `ReadonlyArray` of actions. It is no longer generic: remove the type argument from `flows.register<T>(...)`.
* New constructor options: `ports`, `freezePorts` and `clone`.
* Nothing changes if you do not pass `ports`: the unsafe object is still the `scope` you give to `execute`.
* `execute` takes an optional 4th argument, `{ signal, runId }`. With 2 or 3 arguments it behaves as before.
* The package has an `exports` map: import from `@skuldai/flows`, `@skuldai/flows/core` or `@skuldai/flows/dist/<file>`. Other paths (except `package.json`) are no longer importable.
* New `@skuldai/flows/core` entry for browsers and bundlers, and `registerModules` on both entries.
* Hook names in this README are the `SupportedHooks` enum values (`'PRE_ACTION'`, etc.), uppercase.

## ✍️ Authors <a name = "authors"></a>

- [@amitmtrn](https://github.com/amitmtrn) - Idea & Initial work

## Contributing <a name="contributing"></a>

Pull requests are welcome. For major changes, please open an issue first to discuss what you would like to change.

Please make sure to update tests as appropriate.

## License

MIT
