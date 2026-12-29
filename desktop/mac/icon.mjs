// Export the header's existing yellow Lucide Ghost badge as a Finder icon.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Ghost } from 'lucide-react';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const folder = process.argv[2];
await mkdir(folder, { recursive: true });
const ghost = renderToStaticMarkup(createElement(Ghost, {
  size: 480, color: 'black', fill: 'white', x: 248, y: 248,
}));
const mark = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">
  <rect x="146" y="146" width="788" height="788" rx="172"/>
  <rect x="94" y="94" width="788" height="788" rx="172" fill="#FFFC00" stroke="#000" stroke-width="20"/>
  ${ghost}
</svg>`);
for (const size of [16, 32, 128, 256, 512]) {
  for (const scale of [1, 2]) {
    await sharp(mark).resize(size * scale).png()
      .toFile(`${folder}/icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`);
  }
}
