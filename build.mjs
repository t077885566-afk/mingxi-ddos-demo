// 將 src/ 與 assets/models.glb 打包成單一離線 index.html。
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const out = await build({
  entryPoints: ['src/main.js'], bundle: true, minify: true, write: false, format: 'iife',
  target: ['es2021', 'safari15'], loader: { '.glb': 'binary' }, legalComments: 'none',
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = await readFile('src/style.css', 'utf8');
const banner = '/* three.js — MIT License, Copyright three.js authors */\n';
const html = (await readFile('src/index.html', 'utf8')).replace('/*CSS*/', () => css).replace('/*JS*/', () => banner + js);
await writeFile('index.html', html);
console.log(`index.html ${(html.length / 1024 / 1024).toFixed(2)} MB`);
