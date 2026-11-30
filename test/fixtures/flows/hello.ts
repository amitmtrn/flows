export default [
  (data: { name?: string }) => ({ greeting: `hello ${data.name}` }),
]
