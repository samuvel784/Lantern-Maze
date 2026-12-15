// Cross-platform `npm run clean` (the old `rm -rf` script only worked on Unix shells).
import fs from 'node:fs';

for (const target of ['dist', 'dev-dist', 'server.js']) {
  fs.rmSync(target, { recursive: true, force: true });
}
console.log('Cleaned dist, dev-dist and server.js');
