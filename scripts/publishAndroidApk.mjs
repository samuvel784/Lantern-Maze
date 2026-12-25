/**
 * Copies the signed release APK into the web build's public folder so the
 * "Download this game (APK)" button can serve it from the game's own domain.
 *
 * Run after building the Android release APK:
 *   npm run android:publish-apk
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const gradle = fs.readFileSync(path.join(root, 'android', 'app', 'build.gradle'), 'utf8');
const versionName = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
const versionCode = gradle.match(/versionCode\s+(\d+)/)?.[1];

if (versionName !== pkg.version) {
  console.error(
    `Android versionName "${versionName}" does not match package.json "${pkg.version}".`,
  );
  process.exit(1);
}

const candidates = [
  path.join(root, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
  path.join(root, 'android', 'app', 'release', 'app-release.apk'),
];
const source = candidates.find((candidate) => fs.existsSync(candidate));
if (!source) {
  console.error(
    'No signed release APK found. Build it first with `gradlew.bat :app:assembleRelease`.',
  );
  process.exit(1);
}

const metadataPath = path.join(path.dirname(source), 'output-metadata.json');
if (fs.existsSync(metadataPath)) {
  const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  const apkVersion = metadata.elements?.[0]?.versionName;
  if (apkVersion && apkVersion !== pkg.version) {
    console.error(
      `APK metadata versionName "${apkVersion}" does not match package.json "${pkg.version}". Rebuild the APK first.`,
    );
    process.exit(1);
  }
}

const bytes = fs.readFileSync(source);
if (bytes.length < 1_000_000 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
  console.error(`Not a valid APK archive: ${path.relative(root, source)}`);
  process.exit(1);
}

const destDir = path.join(root, 'public', 'downloads');
fs.mkdirSync(destDir, { recursive: true });
for (const name of fs.readdirSync(destDir)) {
  if (/^lantern-maze-.*\.apk$/i.test(name)) {
    fs.rmSync(path.join(destDir, name), { force: true });
  }
}

const filename = `lantern-maze-${pkg.version}.apk`;
const dest = path.join(destDir, filename);
fs.copyFileSync(source, dest);

console.log(
  `Published ${path.relative(root, source)} -> ${path.relative(root, dest)} ` +
    `(${(bytes.length / (1024 * 1024)).toFixed(2)} MB, versionCode ${versionCode}).`,
);
