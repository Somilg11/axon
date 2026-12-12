import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  sourcemap: true,
  // Workspace packages ship TypeScript source, so they are bundled in;
  // node_modules stay external and are installed in the runtime image.
  noExternal: [/^@axon\//],
  // Native addons can never be bundled. They load a platform-specific `.node`
  // binary through `require`, and esbuild tries to resolve EVERY platform's
  // file at build time — failing on the ones not installed for this host.
  // Keeping them external is the correct treatment, not a workaround.
  external: ['@node-rs/argon2', '@prisma/client', '.prisma/client', '@huggingface/transformers'],
})
