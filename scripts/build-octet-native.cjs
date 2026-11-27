const path = require('node:path');
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite/package.json')] }));

esbuild
  .build({
    absWorkingDir: path.resolve(__dirname, '..'),
    entryPoints: ['octet-host/native-entry.ts'],
    outfile: 'src/vendor/octet-native.mjs',
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    legalComments: 'inline',
    banner: { js: '/* Generated from the pinned Octet Draw source (Apache-2.0). See licenses/octet/NOTICE.txt. */' },
    // Studio modules the editor's file code uses (as in vite.config.ts).
    alias: {
      '@studio/octet-page-language': './src/octet-page-language.ts',
      '@studio/language': './src/app-language.ts',
      '@studio/atom-mark-contour': './src/atom-mark-contour.ts',
      '@studio/octet-labels': './src/octet-labels.ts',
      '@studio/octet-notices': './src/octet-notices.ts',
      '@studio/settings-language': './src/octet-settings-language.ts',
    },
  })
  .catch(() => {
    process.exitCode = 1;
  });
