"use strict";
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
exports.deepFreeze = void 0;
function isPlain(v) {
    if (Array.isArray(v))
        return true;
    var proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
}
/**
 * Recursively freezes plain objects and arrays. Class instances, Map/Set, Date,
 * Buffer, Promise and functions are left untouched (and not traversed).
 * Cycle safe. Returns the same reference.
 */
function deepFreeze(value) {
    var seen = new WeakSet();
    var visit = function (v) {
        if (v === null || typeof v !== 'object')
            return;
        var obj = v;
        if (seen.has(obj) || !isPlain(obj))
            return;
        seen.add(obj);
        Object.freeze(obj);
        var keys = __spreadArray(__spreadArray([], Object.getOwnPropertyNames(obj), true), Object.getOwnPropertySymbols(obj), true);
        for (var _i = 0, keys_1 = keys; _i < keys_1.length; _i++) {
            var key = keys_1[_i];
            var desc = Object.getOwnPropertyDescriptor(obj, key);
            // only data properties: never trigger getters
            if (desc && 'value' in desc)
                visit(desc.value);
        }
    };
    visit(value);
    return value;
}
exports.deepFreeze = deepFreeze;
