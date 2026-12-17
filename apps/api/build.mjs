// Bundles the Functions app (including @lp/shared) into dist/index.js.
// Native/optional modules stay external and are installed in the deployment package.
import * as esbuild from 'esbuild';

const watch = process.argv.includes('--watch');
const options = {
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile: 'dist/index.js',
  sourcemap: true,
  external: ['sharp', 'pg-native', '@azure/functions', '@azure/functions-core'],
  banner: {
    // Allow bundled CommonJS dependencies to use require() inside the ESM bundle.
    js: "import { createRequire as __lpCreateRequire } from 'module'; const require = __lpCreateRequire(import.meta.url);",
  },
  logLevel: 'info',
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
} else {
  await esbuild.build(options);
}
