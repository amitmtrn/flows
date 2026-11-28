"use strict";
var __extends = (this && this.__extends) || (function () {
    var extendStatics = function (d, b) {
        extendStatics = Object.setPrototypeOf ||
            ({ __proto__: [] } instanceof Array && function (d, b) { d.__proto__ = b; }) ||
            function (d, b) { for (var p in b) if (Object.prototype.hasOwnProperty.call(b, p)) d[p] = b[p]; };
        return extendStatics(d, b);
    };
    return function (d, b) {
        if (typeof b !== "function" && b !== null)
            throw new TypeError("Class extends value " + String(b) + " is not a constructor or null");
        extendStatics(d, b);
        function __() { this.constructor = d; }
        d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
    };
})();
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
exports.__esModule = true;
exports.withGuard = exports.withTimeout = exports.ActionTimeoutError = exports.withFallback = exports.withRetry = exports.backoffDelay = exports.defineHoa = exports.innermostAction = exports.getHoaMeta = exports.HOA = void 0;
exports.HOA = Symbol["for"]('codeinkit.flows.hoa');
function getHoaMeta(fn) {
    if (typeof fn !== 'function')
        return undefined;
    return fn[exports.HOA];
}
exports.getHoaMeta = getHoaMeta;
function innermostAction(fn) {
    var current = fn;
    for (;;) {
        var meta = getHoaMeta(current);
        if (!meta || !meta.inner.length)
            return current;
        current = meta.inner[0];
    }
}
exports.innermostAction = innermostAction;
function defineHoa(fn, meta) {
    var names = meta.inner.map(function (a) { return (a && a.name) || 'anonymous'; }).join(', ');
    Object.defineProperty(fn, 'name', { value: "".concat(meta.wrapper, "(").concat(names, ")"), configurable: true });
    Object.defineProperty(fn, exports.HOA, { value: meta, enumerable: false, configurable: true, writable: false });
    return fn;
}
exports.defineHoa = defineHoa;
/* ---------- helpers (duck-typed clock / random on the unsafe object) ---------- */
var jsonClone = function (v) { return (v === undefined ? v : JSON.parse(JSON.stringify(v))); };
var cloner = function (ctx) {
    return ctx && typeof ctx.clone === 'function' ? ctx.clone : jsonClone;
};
function now(unsafe) {
    return unsafe && unsafe.clock && typeof unsafe.clock.now === 'function' ? unsafe.clock.now() : Date.now();
}
function random(unsafe) {
    return unsafe && typeof unsafe.random === 'function' ? unsafe.random() : Math.random();
}
function sleep(unsafe, ms) {
    if (unsafe && unsafe.clock && typeof unsafe.clock.sleep === 'function') {
        return Promise.resolve(unsafe.clock.sleep(ms));
    }
    return new Promise(function (resolve) { return setTimeout(resolve, ms); });
}
function report(ctx, ev) {
    if (ctx && typeof ctx.reportAttempt === 'function')
        ctx.reportAttempt(ev);
}
/**
 * Delay in ms to wait after failed attempt number `attempt` (1-based).
 * With jitter (default) this is full jitter: rand() * min(maxBackoffMs, backoffMs * factor^(attempt-1)).
 */
function backoffDelay(attempt, opts, rand) {
    var base = opts.backoffMs === undefined ? 100 : opts.backoffMs;
    var factor = opts.factor === undefined ? 2 : opts.factor;
    var max = opts.maxBackoffMs === undefined ? 5000 : opts.maxBackoffMs;
    var capped = Math.min(max, base * Math.pow(factor, attempt - 1));
    return opts.jitter === false ? capped : rand() * capped;
}
exports.backoffDelay = backoffDelay;
function withRetry(action, opts) {
    var _this = this;
    if (!opts || typeof opts.maxAttempts !== 'number' || !Number.isInteger(opts.maxAttempts) || opts.maxAttempts < 1 || opts.maxAttempts > 10) {
        throw new Error('withRetry: maxAttempts must be an integer between 1 and 10');
    }
    if (opts.idempotent !== true && opts.idempotent !== 'via-key') {
        throw new Error("withRetry: `idempotent` is required (true | 'via-key'); retrying a non-idempotent action can repeat side effects");
    }
    var hoa = function (data, unsafe, ctx) { return __awaiter(_this, void 0, void 0, function () {
        var clone, snapshot, attempt, start, result, error_1;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    clone = cloner(ctx);
                    snapshot = clone(data);
                    attempt = 1;
                    _a.label = 1;
                case 1:
                    start = now(unsafe);
                    _a.label = 2;
                case 2:
                    _a.trys.push([2, 4, , 6]);
                    return [4 /*yield*/, action(clone(snapshot), unsafe, ctx)];
                case 3:
                    result = _a.sent();
                    report(ctx, { wrapper: 'withRetry', inner: action, attempt: attempt, outcome: 'success', durationMs: now(unsafe) - start });
                    return [2 /*return*/, result];
                case 4:
                    error_1 = _a.sent();
                    report(ctx, { wrapper: 'withRetry', inner: action, attempt: attempt, outcome: 'error', error: error_1, durationMs: now(unsafe) - start });
                    if (attempt >= opts.maxAttempts || (opts.retryOn && !opts.retryOn(error_1, attempt))) {
                        throw error_1;
                    }
                    return [4 /*yield*/, sleep(unsafe, backoffDelay(attempt, opts, function () { return random(unsafe); }))];
                case 5:
                    _a.sent();
                    return [3 /*break*/, 6];
                case 6:
                    attempt++;
                    return [3 /*break*/, 1];
                case 7: return [2 /*return*/];
            }
        });
    }); };
    return defineHoa(hoa, { wrapper: 'withRetry', inner: [action], options: opts });
}
exports.withRetry = withRetry;
/* ---------- withFallback ---------- */
function withFallback(primary, fallback, opts) {
    var _this = this;
    if (opts === void 0) { opts = {}; }
    var hoa = function (data, unsafe, ctx) { return __awaiter(_this, void 0, void 0, function () {
        var clone, snapshot, start, result, error_2, fbStart, input, result, fbError_1;
        var _a, _b;
        return __generator(this, function (_c) {
            switch (_c.label) {
                case 0:
                    clone = cloner(ctx);
                    snapshot = clone(data);
                    start = now(unsafe);
                    _c.label = 1;
                case 1:
                    _c.trys.push([1, 3, , 8]);
                    return [4 /*yield*/, primary(clone(snapshot), unsafe, ctx)];
                case 2:
                    result = _c.sent();
                    report(ctx, { wrapper: 'withFallback', inner: primary, attempt: 1, outcome: 'success', durationMs: now(unsafe) - start });
                    return [2 /*return*/, result];
                case 3:
                    error_2 = _c.sent();
                    if (opts.fallbackOn && !opts.fallbackOn(error_2)) {
                        report(ctx, { wrapper: 'withFallback', inner: primary, attempt: 1, outcome: 'error', error: error_2, durationMs: now(unsafe) - start });
                        throw error_2;
                    }
                    report(ctx, { wrapper: 'withFallback', inner: primary, attempt: 1, outcome: 'fallback', error: error_2, durationMs: now(unsafe) - start });
                    fbStart = now(unsafe);
                    input = __assign(__assign({}, clone(snapshot)), { fallbackFrom: {
                            action: primary.name,
                            message: String((_a = (error_2 && error_2.message)) !== null && _a !== void 0 ? _a : error_2),
                            code: (_b = (error_2 && error_2.code)) !== null && _b !== void 0 ? _b : 'error'
                        } });
                    _c.label = 4;
                case 4:
                    _c.trys.push([4, 6, , 7]);
                    return [4 /*yield*/, fallback(input, unsafe, ctx)];
                case 5:
                    result = _c.sent();
                    report(ctx, { wrapper: 'withFallback', inner: fallback, attempt: 1, outcome: 'success', durationMs: now(unsafe) - fbStart });
                    return [2 /*return*/, result];
                case 6:
                    fbError_1 = _c.sent();
                    report(ctx, { wrapper: 'withFallback', inner: fallback, attempt: 1, outcome: 'error', error: fbError_1, durationMs: now(unsafe) - fbStart });
                    throw fbError_1;
                case 7: return [3 /*break*/, 8];
                case 8: return [2 /*return*/];
            }
        });
    }); };
    return defineHoa(hoa, { wrapper: 'withFallback', inner: [primary, fallback], roles: ['primary', 'fallback'], options: opts });
}
exports.withFallback = withFallback;
/* ---------- withTimeout ---------- */
var ActionTimeoutError = /** @class */ (function (_super) {
    __extends(ActionTimeoutError, _super);
    function ActionTimeoutError(action, ms) {
        var _this = _super.call(this, "action ".concat(action, " timed out after ").concat(ms, "ms")) || this;
        _this.code = 'ETIMEOUT';
        Object.setPrototypeOf(_this, ActionTimeoutError.prototype);
        _this.name = 'ActionTimeoutError';
        _this.action = action;
        _this.ms = ms;
        return _this;
    }
    return ActionTimeoutError;
}(Error));
exports.ActionTimeoutError = ActionTimeoutError;
/**
 * Note: the inner promise is NOT cancelled on timeout, it keeps running in the background
 * (its late result or rejection is ignored). Cancellation (e.g. an abort signal) is out of scope.
 */
function withTimeout(action, opts) {
    var _this = this;
    if (!opts || typeof opts.ms !== 'number' || !(opts.ms > 0)) {
        throw new Error('withTimeout: ms must be a number greater than 0');
    }
    var hoa = function (data, unsafe, ctx) { return __awaiter(_this, void 0, void 0, function () {
        var clone, snapshot, start, timer, timeout, running, result, error_3, outcome;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    clone = cloner(ctx);
                    snapshot = clone(data);
                    start = now(unsafe);
                    timeout = new Promise(function (_, reject) {
                        timer = setTimeout(function () { return reject(new ActionTimeoutError(action.name, opts.ms)); }, opts.ms);
                    });
                    try {
                        running = Promise.resolve(action(snapshot, unsafe, ctx));
                    }
                    catch (e) {
                        running = Promise.reject(e);
                    }
                    running["catch"](function () { return undefined; }); // avoid unhandled rejection after a timeout
                    _a.label = 1;
                case 1:
                    _a.trys.push([1, 3, 4, 5]);
                    return [4 /*yield*/, Promise.race([running, timeout])];
                case 2:
                    result = _a.sent();
                    report(ctx, { wrapper: 'withTimeout', inner: action, attempt: 1, outcome: 'success', durationMs: now(unsafe) - start });
                    return [2 /*return*/, result];
                case 3:
                    error_3 = _a.sent();
                    outcome = error_3 instanceof ActionTimeoutError ? 'timeout' : 'error';
                    report(ctx, { wrapper: 'withTimeout', inner: action, attempt: 1, outcome: outcome, error: error_3, durationMs: now(unsafe) - start });
                    throw error_3;
                case 4:
                    if (timer !== undefined)
                        clearTimeout(timer);
                    return [7 /*endfinally*/];
                case 5: return [2 /*return*/];
            }
        });
    }); };
    return defineHoa(hoa, { wrapper: 'withTimeout', inner: [action], options: opts });
}
exports.withTimeout = withTimeout;
/* ---------- withGuard ---------- */
function withGuard(predicate, action, opts) {
    var _this = this;
    if (opts === void 0) { opts = {}; }
    var inner = opts.otherwise ? [action, opts.otherwise] : [action];
    var hoa = function (data, unsafe, ctx) { return __awaiter(_this, void 0, void 0, function () {
        var clone, snapshot, start, result;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    clone = cloner(ctx);
                    snapshot = clone(data);
                    start = now(unsafe);
                    if (!predicate(clone(snapshot))) return [3 /*break*/, 2];
                    return [4 /*yield*/, action(clone(snapshot), unsafe, ctx)];
                case 1:
                    result = _a.sent();
                    report(ctx, { wrapper: 'withGuard', inner: action, attempt: 1, outcome: 'success', durationMs: now(unsafe) - start });
                    return [2 /*return*/, result];
                case 2:
                    report(ctx, { wrapper: 'withGuard', inner: action, attempt: 1, outcome: 'skipped', durationMs: now(unsafe) - start });
                    return [2 /*return*/, opts.otherwise ? opts.otherwise(clone(snapshot), unsafe, ctx) : data];
            }
        });
    }); };
    return defineHoa(hoa, { wrapper: 'withGuard', inner: inner, roles: opts.otherwise ? ['guarded', 'otherwise'] : ['guarded'], options: opts });
}
exports.withGuard = withGuard;
