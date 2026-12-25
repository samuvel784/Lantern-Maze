/**
 * Copies the latest Vite production build into the Capacitor Android project.
 *
 * `cap sync` copies over the existing assets folder without removing files
 * from older builds, so content-hashed chunks accumulate in the APK/AAB.
 * Removing the folder first keeps the packaged app limited to the current build.
 */
import { rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const assets = path.join(root, 'android', 'app', 'src', 'main', 'assets', 'public');
const capBin = path.join(root, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor');

rmSync(assets, { recursive: true, force: true });

// Run the local CLI with Node directly: no shell, so arguments stay escaped on
// every platform (and Windows does not need the .cmd shim).
const result = spawnSync(process.execPath, [capBin, 'sync', 'android'], {
  cwd: root,
  stdio: 'inherit',
});

if (result.status !== 0) {
  console.error(`cap sync android failed (exit code ${result.status ?? 'unknown'}).`);
  process.exit(result.status ?? 1);
}

// The downloadable APK published for the browser build must not be copied into
// the Android app itself, or every new APK would contain the previous APK.
rmSync(path.join(assets, 'downloads'), { recursive: true, force: true });
