import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const cli = require.resolve('esbuild/bin/esbuild');
const root = fileURLToPath(new URL('../', import.meta.url));

export function buildGuestBundle(outfile) {
  const args = ['src/main.jsx', '--bundle', '--loader:.css=text', '--minify',
    '--legal-comments=none', '--define:process.env.NODE_ENV="production"', '--outfile=' + outfile];
  // Windows installs the package CLI as a Node launcher; Unix can execute it directly.
  const windows = process.platform === 'win32';
  execFileSync(windows ? process.execPath : cli, windows ? [cli, ...args] : args,
    { cwd: root, stdio: 'inherit' });
}
