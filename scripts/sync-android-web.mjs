import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const targetDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'assets', 'public');

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('Error: dist/index.html not found. Run "npm run build" before syncing Android assets.');
  process.exit(1);
}

fs.rmSync(targetDir, { recursive: true, force: true });
fs.mkdirSync(targetDir, { recursive: true });

let fileCount = 0;
let totalBytes = 0;

function copyTree(src, dst, relBase = '') {
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
    // Skip legacy reference screenshots/recordings not used by the runtime app
    if (relPath === 'assets/aistudio' || relPath.startsWith('assets/aistudio/')) {
      continue;
    }

    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);

    if (entry.isDirectory()) {
      fs.mkdirSync(dstPath, { recursive: true });
      copyTree(srcPath, dstPath, relPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
      const stat = fs.statSync(dstPath);
      fileCount += 1;
      totalBytes += stat.size;
    }
  }
}

copyTree(distDir, targetDir);

const mb = (totalBytes / (1024 * 1024)).toFixed(2);
console.log(`Synced ${fileCount} files (${mb} MB) from dist/ to android/app/src/main/assets/public/`);
