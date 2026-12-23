// Bundles the terminal UI into one runnable file: dist/tui/siphon.mjs.
// Everything is inlined, so the file runs with no node_modules next to it.

import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outfile = path.join(root, 'dist', 'tui', 'siphon.mjs');
const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));

// Ink only loads React DevTools when DEV=true and the package is installed. It is not a
// dependency here, so give the bundler an empty stand-in instead of a missing import.
const stubDevtools = {
  name: 'stub-react-devtools',
  setup(b) {
    b.onResolve({ filter: /^react-devtools-core$/ }, () => ({ path: 'react-devtools-core', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents: 'export default { initialize() {}, connectToDevTools() {} };',
      loader: 'js',
    }));
  },
};

const result = await build({
  entryPoints: [path.join(root, 'src', 'tui', 'cli.tsx')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  jsx: 'automatic',
  legalComments: 'none',
  metafile: true,
  plugins: [stubDevtools],
  define: {
    'process.env.NODE_ENV': '"production"',
    __SIPHON_VERSION__: JSON.stringify(pkg.version),
  },
  banner: {
    // Some bundled packages are CommonJS and call require() for Node built-ins.
    js: [
      '#!/usr/bin/env node',
      "import { createRequire as __siphonCreateRequire } from 'node:module';",
      'const require = __siphonCreateRequire(import.meta.url);',
    ].join('\n'),
  },
  logLevel: 'warning',
});

await fs.chmod(outfile, 0o755);
const bytes = Object.values(result.metafile.outputs).reduce((sum, out) => sum + out.bytes, 0);
console.log(`Built ${path.relative(root, outfile)} (${(bytes / 1024 / 1024).toFixed(2)} MB)`);
