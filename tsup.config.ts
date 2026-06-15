import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { index: 'src/cli/index.ts' },
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  dts: true,
  clean: true,
  sourcemap: true,
  shims: false,
  // Keep heavy deps unbundled: bundling the TS compiler is wasteful and breaks
  // its internal file reads; the SDK + zod resolve fine at runtime.
  external: ['typescript', '@modelcontextprotocol/sdk', 'zod', 'web-tree-sitter'],
});
