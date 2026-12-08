import { build } from 'esbuild';

await build({
  entryPoints: ['src/main.jsx'],
  outfile: 'app.js',
  bundle: true,
  loader: { '.css': 'text' },
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});
