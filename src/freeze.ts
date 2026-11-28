function isPlain(v: object): boolean {
  if (Array.isArray(v)) return true;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively freezes plain objects and arrays. Class instances, Map/Set, Date,
 * Buffer, Promise and functions are left untouched (and not traversed).
 * Cycle safe. Returns the same reference.
 */
export function deepFreeze<T>(value: T): T {
  const seen = new WeakSet<object>();

  const visit = (v: unknown): void => {
    if (v === null || typeof v !== 'object') return;
    const obj = v as object;
    if (seen.has(obj) || !isPlain(obj)) return;
    seen.add(obj);
    Object.freeze(obj);

    const keys: Array<string | symbol> = [
      ...Object.getOwnPropertyNames(obj),
      ...Object.getOwnPropertySymbols(obj),
    ];
    for (const key of keys) {
      const desc = Object.getOwnPropertyDescriptor(obj, key);
      // only data properties: never trigger getters
      if (desc && 'value' in desc) visit(desc.value);
    }
  };

  visit(value);
  return value;
}
