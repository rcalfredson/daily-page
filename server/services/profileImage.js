import { crc32 } from 'node:zlib';
import sharp from 'sharp';

export const MAX_PROFILE_BYTES = 5 * 1024 * 1024;
const MAX_PIXELS = 20_000_000;
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

export class ProfileImageError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

// Sharp can expose an animated PNG as just its first frame. Walk actual chunk
// boundaries so compressed data and text containing "acTL" aren't mistaken for animation.
function checkPng(buffer) {
  let offset = PNG.length;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const end = offset + 8 + length;
    if (end + 4 > buffer.length) break;
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    if (['acTL', 'fcTL', 'fdAT'].includes(type)) throw new ProfileImageError('ANIMATED');
    if (crc32(buffer.subarray(offset + 4, end)) !== buffer.readUInt32BE(end)) break;
    offset = end + 4;
    if (type === 'IEND') {
      if (length === 0 && offset === buffer.length) return;
      break;
    }
  }
  throw new ProfileImageError('INVALID');
}

// Skip length-delimited segments (which can contain EXIF thumbnails) and
// escaped scan bytes. Don't silently decode just the first of several JPEGs.
function checkJpeg(buffer) {
  let offset = 2;
  while (offset < buffer.length) {
    const marker = buffer.indexOf(0xff, offset);
    if (marker === -1) break;
    offset = marker + 1;
    while (buffer[offset] === 0xff) offset++;
    const tag = buffer[offset++];
    if (tag === 0 || (tag >= 0xd0 && tag <= 0xd7)) continue;
    if (tag === 0xd9) {
      if (buffer.indexOf(Buffer.from([0xff, 0xd8]), offset) !== -1) {
        throw new ProfileImageError('ANIMATED');
      }
      return;
    }
    if (tag === 0xd8 || offset + 2 > buffer.length) break;
    const length = buffer.readUInt16BE(offset);
    if (length < 2) break;
    offset += length;
  }
  throw new ProfileImageError('INVALID');
}

export async function prepareProfileImage(file) {
  if (!file?.buffer?.length) throw new ProfileImageError('INVALID');
  const { buffer, mimetype } = file;
  if (buffer.length > MAX_PROFILE_BYTES) throw new ProfileImageError('TOO_LARGE');

  if (mimetype === 'image/png' && buffer.subarray(0, PNG.length).equals(PNG)) {
    checkPng(buffer);
  } else if (mimetype === 'image/jpeg' && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    checkJpeg(buffer);
  } else {
    throw new ProfileImageError('FORMAT');
  }

  try {
    const image = sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: 'warning' });
    const { format, pages, width, height } = await image.metadata();
    if (`image/${format}` !== mimetype) throw new ProfileImageError('FORMAT');
    if (pages > 1) throw new ProfileImageError('ANIMATED');
    if (width * height > MAX_PIXELS) throw new ProfileImageError('TOO_MANY_PIXELS');

    const body = await image.resize(500, 500, { fit: 'inside' }).toFormat(format).toBuffer();
    return { body, contentType: `image/${format}`, extension: format === 'jpeg' ? 'jpg' : 'png' };
  } catch (error) {
    if (error instanceof ProfileImageError) throw error;
    // Sharp enforces the limit even on metadata reads, before returning dimensions.
    if (error.message === 'Input image exceeds pixel limit') throw new ProfileImageError('TOO_MANY_PIXELS');
    throw new ProfileImageError('INVALID');
  }
}
