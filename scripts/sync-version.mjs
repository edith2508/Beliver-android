import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const pkgPath = path.join(rootDir, 'package.json');
const gradlePath = path.join(rootDir, 'android', 'app', 'build.gradle');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const rawVersion = String(pkg.version || '1.0.0').trim();
const match = rawVersion.match(/^(\d+)\.(\d+)\.(\d+)/);
if (!match) {
  console.error(`Invalid semver version in package.json: "${rawVersion}"`);
  process.exit(1);
}

const major = Number(match[1]);
const minor = Number(match[2]);
const patch = Number(match[3]);
const versionName = `${major}.${minor}.${patch}`;
const baseCode = major * 10000 + minor * 100 + patch;
const ciRunOffset = Number(process.env.ANDROID_VERSION_CODE_OFFSET || 0);
const versionCode = Number.isFinite(ciRunOffset) && ciRunOffset > 0 ? baseCode + ciRunOffset : baseCode;

if (!fs.existsSync(gradlePath)) {
  console.log(`android/app/build.gradle not found yet; target version is ${versionName} (${versionCode}).`);
  process.exit(0);
}

let gradle = fs.readFileSync(gradlePath, 'utf8');
const nextGradle = gradle
  .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
  .replace(/versionName\s+"[^"]+"/, `versionName "${versionName}"`);

if (nextGradle !== gradle) {
  fs.writeFileSync(gradlePath, nextGradle, 'utf8');
  console.log(`Synchronized Android version to ${versionName} (versionCode ${versionCode})`);
} else {
  console.log(`Android version already synchronized: ${versionName} (versionCode ${versionCode})`);
}
