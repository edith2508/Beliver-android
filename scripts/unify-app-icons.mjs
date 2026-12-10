import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const androidResDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'res');
const masterPath = path.join(publicDir, 'beliver-logo.png');

if (!fs.existsSync(masterPath)) {
  console.error(`Missing master icon: ${masterPath}`);
  process.exit(1);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'beliver-icons-'));

function runConvert(args) {
  execFileSync('convert', args, { stdio: 'pipe' });
}

try {
  // 1. Build seamless full-bleed background canvas from the exact outer edge gradient of beliver-logo.png
  // Extract the outer gradient by expanding border pixels cleanly & blurring smoothly
  const seamlessBg512 = path.join(tmpDir, 'seamless-bg-512.png');
  runConvert([
    masterPath,
    '-virtual-pixel', 'Edge',
    '-distort', 'SRT', '0.68 0',
    '-blur', '0x28',
    '-resize', '512x512!',
    seamlessBg512,
  ]);

  // Create a soft-feathered version of masterPath (transparent feathered border so it blends with zero seam)
  const featheredMask512 = path.join(tmpDir, 'feathered-mask-512.png');
  runConvert([
    '-size', '512x512',
    'xc:black',
    '-fill', 'white',
    '-draw', 'roundrectangle 18,18 494,494 64,64',
    '-blur', '0x18',
    featheredMask512,
  ]);

  const featheredMaster512 = path.join(tmpDir, 'feathered-master-512.png');
  runConvert([
    masterPath,
    featheredMask512,
    '-alpha', 'off',
    '-compose', 'CopyOpacity',
    '-composite',
    featheredMaster512,
  ]);

  // 2. PWA Standard Icons (192 & 512) + iOS Apple Touch Icon (180x180 opaque)
  fs.copyFileSync(masterPath, path.join(publicDir, 'pwa-512x512.png'));
  runConvert([masterPath, '-filter', 'Lanczos', '-resize', '192x192!', '-strip', path.join(publicDir, 'pwa-192x192.png')]);
  runConvert([masterPath, '-filter', 'Lanczos', '-resize', '180x180!', '-background', '#2B2578', '-alpha', 'remove', '-alpha', 'off', '-strip', path.join(publicDir, 'apple-touch-icon.png')]);

  // 3. PWA Maskable Icons (safe-zone padded: 82% emblem canvas blended seamlessly onto full-bleed indigo-violet gradient)
  const maskable512 = path.join(publicDir, 'pwa-maskable-512x512.png');
  runConvert([
    seamlessBg512,
    '(',
    featheredMaster512,
    '-filter', 'Lanczos',
    '-resize', '420x420!',
    ')',
    '-gravity', 'center',
    '-compose', 'Over',
    '-composite',
    '-alpha', 'off',
    '-strip',
    maskable512,
  ]);
  runConvert([
    maskable512,
    '-filter', 'Lanczos',
    '-resize', '192x192!',
    '-strip',
    path.join(publicDir, 'pwa-maskable-192x192.png'),
  ]);

  // 4. Crisp 4x-supersampled Rounded-Square Master (matching top-left header rounded-xl) & Circle Master
  const roundedMaster512 = path.join(tmpDir, 'rounded-master-512.png');
  runConvert([
    masterPath,
    '-resize', '1024x1024!',
    '(',
    '-size', '1024x1024',
    'xc:none',
    '-fill', 'white',
    '-draw', 'roundrectangle 0,0 1023,1023 224,224',
    ')',
    '-compose', 'DstIn',
    '-composite',
    '-filter', 'Lanczos',
    '-resize', '512x512!',
    roundedMaster512,
  ]);

  const roundMaster512 = path.join(tmpDir, 'round-master-512.png');
  runConvert([
    masterPath,
    '-resize', '1024x1024!',
    '(',
    '-size', '1024x1024',
    'xc:none',
    '-fill', 'white',
    '-draw', 'circle 511.5,511.5 511.5,1',
    ')',
    '-compose', 'DstIn',
    '-composite',
    '-filter', 'Lanczos',
    '-resize', '512x512!',
    roundMaster512,
  ]);

  // 5. Published Website Favicons (16, 32, 48 PNG + multi-res favicon.ico)
  for (const size of [16, 32, 48]) {
    runConvert([
      roundedMaster512,
      '-filter', 'Lanczos',
      '-resize', `${size}x${size}!`,
      '-strip',
      path.join(publicDir, `favicon-${size}x${size}.png`),
    ]);
  }
  runConvert([
    path.join(publicDir, 'favicon-16x16.png'),
    path.join(publicDir, 'favicon-32x32.png'),
    path.join(publicDir, 'favicon-48x48.png'),
    path.join(publicDir, 'favicon.ico'),
  ]);

  // 6. Standalone Unified public/icon.svg matching the exact top-left header icon (rounded-xl clip + embedded crisp PNG)
  const rounded256Buf = execFileSync('convert', [
    masterPath,
    '-filter', 'Lanczos',
    '-resize', '256x256!',
    '-strip',
    'png:-',
  ]);
  const b64 = rounded256Buf.toString('base64');
  const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <clipPath id="beliverRoundedClip">
      <rect x="0" y="0" width="512" height="512" rx="112" ry="112" />
    </clipPath>
  </defs>
  <image href="data:image/png;base64,${b64}" x="0" y="0" width="512" height="512" clip-path="url(#beliverRoundedClip)" preserveAspectRatio="xMidYMid slice" />
</svg>
`;
  fs.writeFileSync(path.join(publicDir, 'icon.svg'), iconSvg, 'utf8');

  // 7. Android Adaptive Icon Foreground Master (432x432 for xxxhdpi = 108dp @ 4x)
  // Scale beliver-logo.png to 76% (328x328) centered on seamless full-bleed gradient so Android's 72dp/108dp safe zone frames it identically to the header icon!
  const adaptiveFg432 = path.join(tmpDir, 'adaptive-fg-432.png');
  runConvert([
    seamlessBg512,
    '-resize', '432x432!',
    '(',
    featheredMaster512,
    '-filter', 'Lanczos',
    '-resize', '336x336!',
    ')',
    '-gravity', 'center',
    '-compose', 'Over',
    '-composite',
    '-alpha', 'off',
    '-strip',
    adaptiveFg432,
  ]);

  const androidDensities = [
    { dir: 'mipmap-mdpi', legacy: 48, fg: 108 },
    { dir: 'mipmap-hdpi', legacy: 72, fg: 162 },
    { dir: 'mipmap-xhdpi', legacy: 96, fg: 216 },
    { dir: 'mipmap-xxhdpi', legacy: 144, fg: 324 },
    { dir: 'mipmap-xxxhdpi', legacy: 192, fg: 432 },
  ];

  for (const { dir, legacy, fg } of androidDensities) {
    const outDir = path.join(androidResDir, dir);
    fs.mkdirSync(outDir, { recursive: true });
    runConvert([
      roundedMaster512,
      '-filter', 'Lanczos',
      '-resize', `${legacy}x${legacy}!`,
      '-strip',
      path.join(outDir, 'ic_launcher.png'),
    ]);
    runConvert([
      roundMaster512,
      '-filter', 'Lanczos',
      '-resize', `${legacy}x${legacy}!`,
      '-strip',
      path.join(outDir, 'ic_launcher_round.png'),
    ]);
    runConvert([
      adaptiveFg432,
      '-filter', 'Lanczos',
      '-resize', `${fg}x${fg}!`,
      '-strip',
      path.join(outDir, 'ic_launcher_foreground.png'),
    ]);
  }

  console.log('Successfully generated unified Web, PWA, and Android APK icons from public/beliver-logo.png');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
