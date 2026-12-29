// The parent owns the writing end of this pipe. Even on force quit there
// must be no listener, media helpers or abandoned memory uploads.
import fs from 'node:fs';
import path from 'node:path';
const work = process.env.TMPDIR;
if (!/^iwantmysnaps-[0-9a-f-]{36}$/i.test(path.basename(work)) || !process.env.IWANT_DESKTOP_TOKEN) {
  throw new Error('Open iwantmysnaps.app to start a private session.');
}
process.umask(0o077);
process.stdin.once('end', () => {
  try {
    fs.rmSync(path.join(work, 'exportsnaps'), { recursive: true, force: true });
    fs.rmdirSync(work);
  } catch { /* the owner normally removes the directory */ }
  try { process.kill(-process.pid, 'SIGTERM'); } catch { /* no child group */ }
  process.exit(0);
});
process.stdin.resume();
