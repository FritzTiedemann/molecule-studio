import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';

// The drawing editor lives in ./octet (Molecule Studio's fork of Octet Draw, see octet/STUDIO-FORK.md).
// Its Tauri platform calls are served by src/octet-platform.js inside Electron.
const local=(file:string)=>fileURLToPath(new URL(file,import.meta.url));
const platform=local('./src/octet-platform.js');

export default defineConfig({
  base:'./',
  esbuild:{jsx:'automatic'},
  define:{__FEEDBACK__:'false'},
  resolve:{alias:{
    ...Object.fromEntries(['core','window','webviewWindow'].map(name=>['@tauri-apps/api/'+name,platform])),
    './vendor/octet-native.mjs':local('./octet-host/native-entry.ts'),
    '@studio/octet-labels':local('./src/octet-labels.ts'),
    '@studio/octet-page-language':local('./src/octet-page-language.ts'),
    '@studio/octet-notices':local('./src/octet-notices.ts'),
    '@studio/settings-language':local('./src/octet-settings-language.ts'),
    '@studio/switch':local('./src/StudioSwitch.tsx'),
    '@studio/atom-mark-contour':local('./src/atom-mark-contour.ts'),
    '@studio/language':local('./src/app-language.ts'),
    '@studio/octet-editor':local('./src/octet-ui-entry.jsx')
  }},
  build:{target:'chrome140',chunkSizeWarningLimit:2500}
});
