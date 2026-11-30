// Resolves the package by its own name, the way a consumer does (through package.json "exports").
// Used by test/core.test.ts in a child process, outside of jest's own resolver.
const specs = [
  '@codeinkit/flows',
  '@codeinkit/flows/core',
  '@codeinkit/flows/dist/index.js',
  '@codeinkit/flows/dist/index',
  '@codeinkit/flows/dist/core',
  '@codeinkit/flows/dist/freeze.js',
  '@codeinkit/flows/dist/freeze',
  '@codeinkit/flows/package.json',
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
