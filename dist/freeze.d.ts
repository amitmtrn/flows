/**
 * Recursively freezes plain objects and arrays. Class instances, Map/Set, Date,
 * Buffer, Promise and functions are left untouched (and not traversed).
 * Cycle safe. Returns the same reference.
 */
export declare function deepFreeze<T>(value: T): T;
