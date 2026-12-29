// From a clean checkout on Windows x64: bun desktop/windows/build.mjs
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, delimiter, basename } from 'node:path';
import { spawnSync } from 'node:child_process';

if (process.platform !== 'win32' || process.arch !== 'x64' || !process.versions.bun) {
  throw Error('Run with Bun on Windows x64.');
}
const here = import.meta.dirname, root = resolve(here, '../..');
const work = join(here, '.work'), system = join(process.env.SystemRoot, 'System32');
const csc = join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
const tar = join(system, 'tar.exe'), node = join(work, 'node.exe');
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex');
mkdirSync(work, { recursive: true });
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1', IWANT_DESKTOP_BUILD: '1',
  PATH: work + delimiter + process.env.PATH, BUN_INSTALL_CACHE_DIR: join(work, 'node_modules/cache') };
function run(cmd, args, cwd = root, environment = env) {
  const result = spawnSync(cmd, args, { cwd, env: environment, stdio: 'inherit', windowsHide: true });
  if (result.error || result.status !== 0) throw result.error || Error(cmd + ' failed: ' + result.status);
}
function fetchPinned(name, url, digest) {
  const file = join(work, name);
  if (!existsSync(file)) run(join(system, 'curl.exe'), ['--fail', '--silent', '--show-error', '--location',
    '--proto', '=https', '--retry', '2', url, '-o', file]);
  if (sha(file) !== digest) throw Error('Checksum mismatch: ' + file);
  return file;
}
fetchPinned('node.exe', 'https://nodejs.org/dist/v24.24.0/win-x64/node.exe',
  '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e');
const sdk = fetchPinned('webview.zip',
  'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4402.50/microsoft.web.webview2.1.0.4402.50.nupkg',
  'ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b');
const ff = fetchPinned('ffmpeg.zip', 'https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.1-essentials_build.zip',
  'b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd');
run(process.execPath, ['install', '--frozen-lockfile', '--ignore-scripts', '--no-progress']);
run(process.execPath, ['run', 'build']);
const temp = mkdtempSync(join(work, 'pack-'));
try {
  const stage = join(temp, 'payload'), web = join(stage, 'web');
  const copy = (source, dest) => cpSync(join(root, source), dest, { recursive: true, dereference: true,
    filter: name => !name.endsWith('.map') && !basename(name).startsWith('.env') });
  copy('.next/standalone', web);
  copy('.next/static', join(web, '.next/static'));
  const required = join(web, '.next/required-server-files.json');
  const config = JSON.parse(readFileSync(required, 'utf8'));
  config.appDir = '.';
  writeFileSync(required, JSON.stringify(config));
  // Turbopack traces the .node binding but omits both libvips DLLs.
  copy('node_modules/@img/sharp-win32-x64', join(web, 'node_modules/@img/sharp-win32-x64'));
  copy('node_modules/exiftool-vendored.exe/bin', join(stage, 'exif'));
  copy('LICENSE', join(stage, 'LICENSE'));
  copyFileSync(node, join(stage, 'node.exe'));
  run(tar, ['-xf', ff, '-C', stage, '--strip-components=2', '*/bin/ffmpeg.exe', '*/bin/ffprobe.exe']);
  run(tar, ['-xf', sdk, '-C', stage, '--strip-components=2', 'lib/net462/Microsoft.Web.WebView2.Core.dll',
    'lib/net462/Microsoft.Web.WebView2.WinForms.dll']);
  run(tar, ['-xf', sdk, '-C', stage, '--strip-components=3', 'build/native/x64/WebView2Loader.dll']);
  const isolated = { SystemRoot: process.env.SystemRoot, PATH: system, TEMP: temp, TMP: temp };
  run(join(stage, 'node.exe'), ['-p', "require('sharp').versions.vips"], web, isolated);
  for (const tool of ['ffmpeg', 'ffprobe']) run(join(stage, tool + '.exe'), ['-version', '-loglevel', 'quiet'], stage, isolated);
  run(join(stage, 'exif/exiftool.exe'), ['-ver'], stage, isolated);

  // Reuse the Mac build's existing header badge, including its small sizes.
  run(node, ['desktop/mac/icon.mjs', temp]);
  const sizes = [16, 32, 64, 128, 256];
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  const images = sizes.map((size, index) => {
    const bytes = readFileSync(join(temp, size === 64 ? 'icon_32x32@2x.png' : 'icon_' + size + 'x' + size + '.png'));
    const pos = 6 + index * 16;
    header[pos] = header[pos + 1] = size & 255;
    header.writeUInt16LE(1, pos + 4);
    header.writeUInt16LE(32, pos + 6);
    header.writeUInt32LE(bytes.length, pos + 8);
    header.writeUInt32LE(offset, pos + 12);
    offset += bytes.length;
    return bytes;
  });
  const icon = join(temp, 'app.ico');
  writeFileSync(icon, Buffer.concat([header, ...images]));
  const flags = ['/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/win32icon:' + icon,
    '/win32manifest:app.manifest', '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll'];
  run(csc, [...flags, '/out:' + join(stage, 'iwantmysnaps.exe'), '/r:System.Net.Http.dll',
    '/r:System.Web.Extensions.dll', '/r:' + join(stage, 'Microsoft.Web.WebView2.Core.dll'),
    '/r:' + join(stage, 'Microsoft.Web.WebView2.WinForms.dll'), '/resource:bridge.js,bridge',
    'Engine.cs', 'Folder.cs', 'Window.cs'], here);
  const payload = join(temp, 'payload.zip');
  run(tar, ['-acf', payload, ...readdirSync(stage)], stage);
  const output = join(work, 'iwantmysnaps.exe');
  run(csc, [...flags, '/out:' + output, '/resource:' + payload + ',payload', 'Portable.cs'], here);
  // One checksum line for the release artifact, including paths with spaces.
  process.stdout.write(sha(output) + '  ' + output + '\n');
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 4 });
}
