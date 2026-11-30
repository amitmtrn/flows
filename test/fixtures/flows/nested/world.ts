export default [
  (data: { n?: number }) => ({ n: (data.n || 0) + 1 }),
  (data: { n?: number }) => ({ n: (data.n || 0) * 10 }),
]
