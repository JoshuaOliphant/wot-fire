// Bundles the game into one self-contained dist/index.html (open it straight from disk).
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const watch = process.argv.includes('--watch');
async function once() {
  const res = await build({
    entryPoints: ['src/main.ts'],
    bundle: true,
    minify: !watch,
    format: 'iife',
    write: false,
    outdir: 'dist',
    logLevel: 'warning',
  });
  const js = res.outputFiles.find((f) => f.path.endsWith('.js')).text;
  const css = res.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '';
  const html = readFileSync('index.html', 'utf8')
    .replace('<!--STYLE-->', () => `<style>${css}</style>`)
    .replace('<!--SCRIPT-->', () => `<script>${js.replace(/<\/script/g, '<\\/script')}</script>`);
  mkdirSync('dist', { recursive: true });
  writeFileSync('dist/index.html', html);
  console.log(`dist/index.html ${(html.length / 1024).toFixed(1)} KB`);
}
await once();
if (watch) {
  const { watch: fsWatch } = await import('node:fs');
  fsWatch('src', { recursive: true }, () => once().catch((e) => console.error(e.message)));
  console.log('watching src/ ...');
}
