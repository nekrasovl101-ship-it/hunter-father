import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Вторая часть — отдельная страница; модели и текстуры первой части берёт из общей папки public
// Для сайта (--mode site) страница кладётся в общую сборку как dist/2.html: адрес …/hunter-father/2, модели и текстуры общие с первой частью
const rename = { name: 'part2-page', enforce: 'post', generateBundle: { order: 'post', handler(_, b) { b['index.html'].fileName = '2.html'; } } };
export default defineConfig(({ mode }) => ({
  plugins: mode === 'site' ? [rename] : [],
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  publicDir: mode === 'site' ? false : fileURLToPath(new URL('../public', import.meta.url)),
  // один и тот же three для движка, эффектов и загрузчиков
  resolve: { alias: [{ find: /^three(\/webgpu|\/tsl)?$/, replacement: fileURLToPath(new URL('../node_modules/three/build/three.webgpu.js', import.meta.url)) }] },
  cacheDir: fileURLToPath(new URL('../node_modules/.vite2', import.meta.url)),
  server: { host: true, port: 5174, fs: { allow: ['..'] } },
  build: { target: 'es2022', outDir: mode === 'site' ? '../dist' : '../dist2', emptyOutDir: mode !== 'site', chunkSizeWarningLimit: 2000 },
}));
