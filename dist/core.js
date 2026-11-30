"use strict";
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g;
    return g = { next: verb(0), "throw": verb(1), "return": verb(2) }, typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
exports.__esModule = true;
exports.Flows = exports.SupportedHooks = exports.deepFreeze = void 0;
var debuglib = require("debug");
var freeze_1 = require("./freeze");
var freeze_2 = require("./freeze");
__createBinding(exports, freeze_2, "deepFreeze");
var debug = debuglib('flows');
var SupportedHooks;
(function (SupportedHooks) {
    SupportedHooks["PRE_ACTION"] = "PRE_ACTION";
    SupportedHooks["POST_ACTION"] = "POST_ACTION";
    SupportedHooks["PRE_FLOW"] = "PRE_FLOW";
    SupportedHooks["POST_FLOW"] = "POST_FLOW";
    SupportedHooks["EXCEPTION"] = "EXCEPTION";
    SupportedHooks["ACTION_ATTEMPT"] = "ACTION_ATTEMPT";
})(SupportedHooks = exports.SupportedHooks || (exports.SupportedHooks = {}));
function resolveClone(option) {
    if (option === undefined || option === 'json') {
        return function (v) { return JSON.parse(JSON.stringify(v)); };
    }
    if (option === 'structured') {
        var sc_1 = globalThis.structuredClone;
        if (typeof sc_1 !== 'function') {
            throw new Error("clone: 'structured' requires global structuredClone (Node >= 17, or Node 16 with flag); use 'json' or a custom function");
        }
        return function (v) { return sc_1(v); };
    }
    if (typeof option === 'function')
        return option;
    throw new Error("clone must be 'json', 'structured' or a function");
}
var runCounter = 0;
/** unique per process, without any Node API */
function generateRunId() {
    runCounter += 1;
    return "".concat(Date.now().toString(36), "-").concat(runCounter.toString(36), "-").concat(Math.random().toString(36).slice(2, 8));
}
function abortError(flowName, signal) {
    if (signal.reason !== undefined)
        return signal.reason;
    var error = new Error("flow \"".concat(flowName, "\" aborted"));
    error.name = 'AbortError';
    return error;
}
/** './flows/' | 'flows/' | './flows' => 'flows' */
function normalizeModulePath(p) {
    return p.replace(/^(\.\/)+/, '').replace(/\/+$/, '');
}
function commonDirectory(keys) {
    var common = null;
    for (var _i = 0, keys_1 = keys; _i < keys_1.length; _i++) {
        var key = keys_1[_i];
        var dirs = key.split('/').slice(0, -1);
        if (common === null) {
            common = dirs;
            continue;
        }
        var n = 0;
        while (n < common.length && n < dirs.length && common[n] === dirs[n])
            n++;
        common = common.slice(0, n);
    }
    return common ? common.join('/') : '';
}
var Flows = /** @class */ (function () {
    function Flows(options) {
        var _a;
        if (options === void 0) { options = {}; }
        this.hooks = (_a = {},
            _a[SupportedHooks.PRE_ACTION] = [],
            _a[SupportedHooks.POST_ACTION] = [],
            _a[SupportedHooks.PRE_FLOW] = [],
            _a[SupportedHooks.POST_FLOW] = [],
            _a[SupportedHooks.EXCEPTION] = [],
            _a[SupportedHooks.ACTION_ATTEMPT] = [],
            _a);
        this.flows = new Map();
        this.hasPorts = false;
        this.executeRepeat = this.executeRepeat.bind(this);
        this.clone = resolveClone(options.clone);
        if (options.ports !== undefined) {
            this.hasPorts = true;
            this.ports = options.freezePorts === false ? options.ports : (0, freeze_1.deepFreeze)(options.ports);
        }
    }
    Flows.prototype.getHook = function (hookName) {
        var hook = this.hooks[hookName];
        if (!Array.isArray(hook)) {
            throw new Error("Hook ".concat(hookName, " is not a known hook, please read the docs regarding acceptable hooks"));
        }
        return hook;
    };
    Flows.prototype.getAction = function (flowName, i) {
        var flow = this.flows.get(flowName);
        if (!Array.isArray(flow) || !flow[i]) {
            throw new Error('flow does not exists!');
        }
        return flow[i];
    };
    /**
     * register flow
     */
    Flows.prototype.register = function (name, flow) {
        debug('register', name);
        if (name.includes('init') && this.flows.has('init')) {
            var currentInit = this.flows.get('init');
            this.flows.set('init', __spreadArray(__spreadArray([], currentInit, true), flow, true));
            return;
        }
        this.flows.set(name, flow);
    };
    /**
     * register flows from a map of modules, the shape a bundler glob import returns:
     * `flows.registerModules(import.meta.glob('./flows/**\/*.ts', { eager: true }))`.
     * The flow name is the module key without the base directory and without the extension.
     * Modules without an array `default` export are skipped. Returns the registered names.
     */
    Flows.prototype.registerModules = function (modules, options) {
        var _this = this;
        if (options === void 0) { options = {}; }
        var keys = Object.keys(modules);
        for (var _i = 0, keys_2 = keys; _i < keys_2.length; _i++) {
            var key = keys_2[_i];
            if (typeof modules[key] === 'function') {
                throw new TypeError("registerModules: \"".concat(key, "\" is a loader function, not a module. Use import.meta.glob(pattern, { eager: true })"));
            }
        }
        var normalized = keys.map(normalizeModulePath);
        var base = options.base !== undefined ? normalizeModulePath(options.base) : commonDirectory(normalized);
        var prefix = base === '' ? '' : "".concat(base, "/");
        var registered = [];
        keys.forEach(function (key, index) {
            var mod = modules[key];
            if (!mod || !Array.isArray(mod["default"]))
                return;
            var filePath = normalized[index];
            var relativeFilePath = filePath.indexOf(prefix) === 0 ? filePath.slice(prefix.length) : filePath;
            var name = relativeFilePath.split('.')[0];
            _this.register(name, mod["default"]);
            registered.push(name);
        });
        return registered;
    };
    /**
     *  add hook
     */
    Flows.prototype.hook = function (name, fn) {
        var hook = this.getHook(name);
        hook.push(fn);
    };
    Flows.prototype.isActionExists = function (flowName, i) {
        var flow = this.flows.get(flowName);
        return Array.isArray(flow)
            && (({}).toString.call(flow[i]) === '[object Function]' || ({}).toString.call(flow[i]) === '[object AsyncFunction]');
    };
    /**
     * this method run recursively the flow in order to allow async based function and jump between flows.
     */
    Flows.prototype.executeRepeat = function (flowName, data, unsafe, i, meta) {
        return __awaiter(this, void 0, void 0, function () {
            var runId, signal, action, actionData, nextActionData, lastFlow, actionFn_1, ctx, result, error_1, jumpTo;
            var _this = this;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0:
                        runId = meta.runId, signal = meta.signal;
                        action = this.isActionExists(flowName, i) ? this.getAction(flowName, i) : null;
                        actionData = this.clone(data);
                        nextActionData = { $$: actionData.$$ };
                        lastFlow = meta.activated.length > 0 ? meta.activated[meta.activated.length - 1] : null;
                        if (flowName !== lastFlow && meta.activated.indexOf(flowName) === -1) {
                            meta.activated.push(flowName);
                        }
                        else if (flowName !== lastFlow) {
                            throw new Error("cyclic flow!!, [".concat(meta.activated.join(', '), ", ").concat(flowName, "]"));
                        }
                        /** POST_FLOW hook */
                        if (!action || (actionData.$$ && actionData.$$.done)) {
                            if (!actionData.$$)
                                actionData.$$ = {};
                            this.getHook(SupportedHooks.POST_FLOW).forEach(function (fn) { return fn({ flowName: flowName, runId: runId, output: actionData }); });
                            return [2 /*return*/, this.clone(actionData)];
                        }
                        /** cancellation: checked before every action, no hook is fired */
                        if (signal && signal.aborted) {
                            throw abortError(flowName, signal);
                        }
                        /** PRE_ACTION hook */
                        this.getHook(SupportedHooks.PRE_ACTION).forEach(function (fn) { return fn({ flowName: flowName, runId: runId, i: i, actionFn: _this.getAction(flowName, i), input: actionData }); });
                        _a.label = 1;
                    case 1:
                        _a.trys.push([1, 3, , 4]);
                        actionFn_1 = this.getAction(flowName, i);
                        ctx = {
                            flowName: flowName,
                            i: i,
                            actionFn: actionFn_1,
                            clone: this.clone,
                            signal: signal,
                            runId: runId,
                            reportAttempt: function (ev) {
                                _this.getHook(SupportedHooks.ACTION_ATTEMPT).forEach(function (fn) {
                                    try {
                                        fn(__assign(__assign({}, ev), { flowName: flowName, runId: runId, i: i, actionFn: actionFn_1 }));
                                    }
                                    catch (e) {
                                        // hooks must never break a flow
                                    }
                                });
                            }
                        };
                        return [4 /*yield*/, actionFn_1(actionData, unsafe, ctx)];
                    case 2:
                        result = _a.sent();
                        if (typeof result !== 'object') {
                            throw new Error("in flow ".concat(flowName, " action number ").concat(i, " return \"").concat(result, "\" instead of object!\nactions must return object"));
                        }
                        Object.assign(nextActionData, result);
                        return [3 /*break*/, 4];
                    case 3:
                        error_1 = _a.sent();
                        this.getHook(SupportedHooks.EXCEPTION).forEach(function (fn) { return fn({ flowName: flowName, runId: runId, i: i, actionFn: _this.getAction(flowName, i), input: actionData, error: error_1 }); });
                        throw error_1;
                    case 4:
                        /** POST_ACTION hook */
                        this.getHook(SupportedHooks.POST_ACTION).forEach(function (fn) { return fn({ flowName: flowName, runId: runId, i: i, actionFn: _this.getAction(flowName, i), input: actionData, output: nextActionData }); });
                        if (!(nextActionData.$$ && nextActionData.$$.jump)) return [3 /*break*/, 6];
                        jumpTo = nextActionData.$$.jump;
                        delete nextActionData.$$.jump;
                        return [4 /*yield*/, this.executeRepeat(jumpTo, nextActionData, unsafe, nextActionData.$$.i || 0, meta)];
                    case 5: return [2 /*return*/, _a.sent()];
                    case 6: return [4 /*yield*/, this.executeRepeat(flowName, nextActionData, unsafe, i + 1, meta)];
                    case 7: return [2 /*return*/, _a.sent()];
                }
            });
        });
    };
    /**
     * start the execution process on a registered flow.
     * `scope` is the caller's unsafe object. When `ports` were given to the constructor,
     * it is merged with the ports into one unsafe object (plus `state`) for this execution.
     * `options.signal` cancels the flow between actions, `options.runId` names this execution.
     */
    Flows.prototype.execute = function (flowName, input, scope, options) {
        if (options === void 0) { options = {}; }
        var signal = options.signal;
        if (signal && signal.aborted) {
            return Promise.reject(abortError(flowName, signal));
        }
        var runId = typeof options.runId === 'string' && options.runId !== '' ? options.runId : generateRunId();
        // We make sure that data is serializable
        var data = this.clone(input);
        if (!this.flows.has(flowName)) {
            console.warn("".concat(flowName, " flow does not exists! Skipped"));
            return Promise.resolve(data);
        }
        var unsafe;
        if (this.hasPorts) {
            var ports = this.ports;
            var callerScope = (scope || {});
            for (var _i = 0, _a = Object.keys(callerScope); _i < _a.length; _i++) {
                var k = _a[_i];
                if (k !== 'state' && Object.prototype.hasOwnProperty.call(ports, k)) {
                    return Promise.reject(new Error("unsafe key \"".concat(k, "\" collides with a port")));
                }
            }
            unsafe = __assign(__assign(__assign({}, callerScope), ports), { state: callerScope.state ? callerScope.state : {} });
        }
        else {
            unsafe = scope || {};
        }
        /** PRE_FLOW hook */
        this.getHook(SupportedHooks.PRE_FLOW).forEach(function (fn) { return fn({ flowName: flowName, runId: runId, input: data }); });
        return this.executeRepeat(flowName, data, unsafe, 0, { activated: [], runId: runId, signal: signal });
    };
    return Flows;
}());
exports.Flows = Flows;
