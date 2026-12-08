import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicAssetsDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'assets', 'public');
const unusedMediaDir = path.join(publicAssetsDir, 'assets', 'aistudio');

if (!fs.existsSync(path.join(publicAssetsDir, 'index.html'))) {
  console.error('Error: Capacitor Android web assets missing (android/app/src/main/assets/public/index.html). Run "npx cap sync android" first.');
  process.exit(1);
}

if (fs.existsSync(unusedMediaDir)) {
  fs.rmSync(unusedMediaDir, { recursive: true, force: true });
  console.log('Pruned unused legacy reference media (assets/aistudio) from Android APK assets.');
}

// Remove PWA service worker files from native APK assets to prevent SW caching conflicts with Capacitor WebViewAssetLoader
for (const file of fs.readdirSync(publicAssetsDir)) {
  if (file === 'sw.js' || file === 'registerSW.js' || file.startsWith('workbox-')) {
    fs.rmSync(path.join(publicAssetsDir, file), { force: true });
  }
}

console.log('Verified Capacitor Android public assets in android/app/src/main/assets/public/');
