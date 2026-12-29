// Inspect files reopened from the ZIP, using absolute paths to the running package's tools.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
const tools = dirname(process.execPath), folder = process.argv[2];
function run(tool, args) {
  return execFileSync(join(tools, tool + '.exe'), args, { windowsHide: true, maxBuffer: 8e6 });
}
for (const ext of ['jpg', 'mp4']) {
  const video = ext === 'mp4';
  const file = join(folder, readdirSync(folder).find(name => name.endsWith('.' + ext)));
  const [meta] = JSON.parse(run('exif/exiftool', ['-j', '-n', '-GPSLatitude', '-GPSLongitude',
    '-DateTimeOriginal', '-OffsetTimeOriginal', '-CreateDate', file]));
  assert.equal(meta.GPSLatitude, 37.7749);
  assert.equal(meta.GPSLongitude, -122.4194);
  if (video) assert.equal(meta.CreateDate, '2024:03:16 01:15:02');
  else {
    const date = meta.DateTimeOriginal.replace(/^(\d+):(\d+):(\d+) /, '$1-$2-$3T');
    assert.equal(Date.parse(date + meta.OffsetTimeOriginal), Date.parse('2024-03-16T01:15:00Z'));
  }
  const { streams } = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file]));
  const { width, height } = streams[0];
  assert.deepEqual([width, height], video ? [320, 240] : [240, 320]);
  if (video) {
    assert.equal(streams[1].codec_name, 'aac');
    assert.equal(Number(streams[1].duration), 1);
    assert.equal(Number(streams[0].nb_frames), 10);
  }
  const rgb = run('ffmpeg', ['-v', 'error', '-i', file, '-pix_fmt', 'rgb24',
    '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1']);
  const size = width * height * 3;
  assert.equal(rgb.length, size * (video ? 10 : 1));
  for (let start = 0; start < rgb.length; start += size) {
    const caption = start + 3 * (width * (video ? 48 : 64) + 100);
    const background = start + 3 * (width * 120 + 100);
    assert(rgb[caption] > 220 && rgb[caption + 2] < 35);
    assert(rgb[background] < 35 && rgb[background + 2] > 220);
  }
  process.stdout.write(`${ext} ${width}×${height}, ${rgb.length / size} frame(s), captions, dates and GPS verified\n`);
}
