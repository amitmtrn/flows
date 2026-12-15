// Resolves the package by its own name, the way a consumer does (through package.json "exports").
// Used by test/core.test.ts in a child process, outside of jest's own resolver.
const specs = [
  '@skuldai/flows',
  '@skuldai/flows/core',
  '@skuldai/flows/dist/index.js',
  '@skuldai/flows/dist/index',
  '@skuldai/flows/dist/core',
  '@skuldai/flows/dist/freeze.js',
  '@skuldai/flows/dist/freeze',
  '@skuldai/flows/package.json',
];
const out = {};

for (const spec of specs) {
  try {
    out[spec] = Object.keys(require(spec)).sort();
  } catch (e) {
    out[spec] = `ERROR ${e.code}`;
  }
}

console.log(JSON.stringify(out));
