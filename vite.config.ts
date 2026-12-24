import { createHash } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * 003 NFR-215, NFR-217 (IMP-257, IMP-260): the build's id and its files. The id comes from the
 * hashed file names, so building the same code twice is not a new version. It goes into the page
 * (`<meta name="build">`) and /build.json, which also lists the files the service worker may keep.
 */
function buildInfo(): Plugin {
  return {
    name: 'build-info',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const page = bundle['index.html'];
        if (page?.type !== 'asset') throw new Error('build-info: index.html is not in the bundle');
        const assets = Object.keys(bundle)
          .filter((f) => f.startsWith('assets/'))
          .map((f) => `/${f}`)
          .sort();
        const html = String(page.source);
        const id = createHash('sha256')
          .update(JSON.stringify(assets) + html)
          .digest('hex')
          .slice(0, 16);
        page.source = html.replace('</head>', `  <meta name="build" content="${id}" />\n  </head>`);
        this.emitFile({
          type: 'asset',
          fileName: 'build.json',
          source: JSON.stringify({ id, assets }),
        });
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), buildInfo()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: { proxy: { '/api': 'http://localhost:8787' } },
});
