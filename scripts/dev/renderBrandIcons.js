// Regenerate the checked-in raster artwork with npm run brand:icons.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const asset = name => fileURLToPath(new URL('../../public/assets/img/' + name, import.meta.url));
const meridian = await readFile(asset('logo.svg'));

for (const [name, size, inset] of [
  ['meridian-32.png', 32, 0],
  ['meridian-touch.png', 180, 16],
  ['logo-512.png', 512, 36]
]) {
  const image = sharp(meridian, { density: 384 }).resize(size - 2 * inset);
  // Keep the tab transparent. Give the launcher and social previews a paper margin.
  if (inset) {
    image.flatten({ background: '#fff' }).extend({
      top: inset, bottom: inset, left: inset, right: inset, background: '#fff'
    });
  }
  await image.png().toFile(asset(name));
}
