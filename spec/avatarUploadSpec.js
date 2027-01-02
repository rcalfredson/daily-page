import { crc32, deflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import express from 'express';
import cookieParser from 'cookie-parser';
import sharp from 'sharp';
import { S3Client } from '@aws-sdk/client-s3';
import { inject } from './support/inject.js';
import { useProfilePicUpload } from '../server/api/v1/users.js';
import { uiPrefixAndLangContext } from '../server/middleware/uiPrefix.js';
import { initI18n } from '../server/services/i18n.js';
import { SUPPORTED_UI_LANGS } from '../server/services/localeContext.js';
import { AUTH_COOKIE_NAME } from '../server/services/authSessions.js';
import User from '../server/db/models/User.js';
import AuthSession from '../server/db/models/AuthSession.js';

const owner = '1234567890abcdef12345678';
const boundary = 'avatar-test-boundary';
const maxBytes = 5242880;
const signature = Buffer.from('89504e470d0a1a0a', 'hex');

function uint(value) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
}

function chunk(type, data = Buffer.alloc(0)) {
  const content = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([uint(data.length), content, uint(crc32(content))]);
}

// One-bit grayscale keeps the exact pixel boundary fixture below 3 MiB even before compression.
function grayscale(width, height, animated = false) {
  const header = chunk('IHDR', Buffer.concat([uint(width), uint(height), Buffer.from([1, 0, 0, 0, 0])]));
  const image = deflateSync(Buffer.alloc(height * (Math.ceil(width / 8) + 1)));
  const frame = index => chunk('fcTL', Buffer.concat([
    uint(index), uint(width), uint(height), Buffer.alloc(8), Buffer.from([0, 1, 0, 10, 0, 0])
  ]));
  const frames = animated ? [
    chunk('acTL', Buffer.concat([uint(2), uint(0)])), frame(0), chunk('IDAT', image),
    frame(1), chunk('fdAT', Buffer.concat([uint(2), image]))
  ] : [chunk('IDAT', image)];
  return Buffer.concat([signature, header, ...frames, chunk('IEND')]);
}

function multipart(file, { type = 'image/png', name = 'avatar.png', extra = '' } = {}) {
  return Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="profilePic"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
    file, Buffer.from(`\r\n${extra}--${boundary}--\r\n`)
  ]);
}

describe('avatar upload boundary', () => {
  const app = express();
  let png, jpeg, stored, send, update;

  beforeAll(async () => {
    app.use(cookieParser(), uiPrefixAndLangContext, initI18n());
    useProfilePicUpload(app);
    app.use(express.json());
    const image = sharp({ create: { width: 40, height: 20, channels: 4, background: '#ff000080' } });
    png = await image.png().toBuffer();
    jpeg = await image.jpeg({ progressive: true }).toBuffer();
  });

  beforeEach(() => {
    stored = { _id: owner, username: 'River', profilePic: '/original.png' };
    spyOn(AuthSession, 'findOne').and.resolveTo({ userId: owner, lastSeenAt: new Date() });
    spyOn(User, 'findById').and.callFake(async () => User.hydrate(stored));
    update = spyOn(User, 'findByIdAndUpdate').and.callFake(async (id, patch) => {
      Object.assign(stored, patch);
      return User.hydrate(stored);
    });
    send = spyOn(S3Client.prototype, 'send').and.resolveTo({});
  });

  function post(file, options = {}) {
    const body = options.body ?? multipart(file, options);
    const headers = {
      'content-type': 'multipart/form-data; boundary=' + boundary,
      'content-length': String(body.length),
      cookie: AUTH_COOKIE_NAME + '=test',
      ...options.headers
    };
    if (options.chunked) {
      delete headers['content-length'];
      headers['transfer-encoding'] = 'chunked';
    }
    return inject(app, '/api/v1/users/' + (options.id || owner) + '/uploadProfilePic', {
      method: 'POST', headers, body
    });
  }

  function unchanged() {
    expect(send).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(stored.profilePic).toBe('/original.png');
  }

  async function rejected(file, status, code, options) {
    const response = await post(file, options);
    expect(response.status).toBe(status);
    const result = JSON.parse(response.body);
    expect(result).toEqual({ code, error: jasmine.any(String) });
    expect(result.error).not.toMatch(/stack|sharp|vips|bucket|Error:|node_modules/i);
    unchanged();
    return result.error;
  }

  it('keeps progressive JPEG resizing and derives storage type independently of the filename', async () => {
    const response = await post(jpeg, { name: 'misleading.png', type: 'image/jpeg' });
    expect(response.status).toBe(200);
    const { imageUrl } = JSON.parse(response.body);
    expect(imageUrl).toMatch(/\.jpg$/);
    expect(stored.profilePic).toBe(imageUrl);
    expect(update.calls.first().args[0]).toBe(owner);
    const { Body, ContentType } = send.calls.first().args[0].input;
    expect(ContentType).toBe('image/jpeg');
    expect(await sharp(Body).metadata()).toEqual(jasmine.objectContaining({ format: 'jpeg', width: 500, height: 250 }));
  });

  it('keeps transparent PNG pixels and allows a retry after rejection', async () => {
    await rejected(png.subarray(0, -8), 422, 'INVALID');
    expect((await post(png)).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    const { Body, ContentType } = send.calls.first().args[0].input;
    expect(ContentType).toBe('image/png');
    expect(stored.profilePic).toMatch(/\.png$/);
    expect((await sharp(Body).raw().toBuffer())[3]).toBe(128);
  });

  it('accepts exactly 5 MiB and rejects one byte more even without Content-Length', async () => {
    const padding = chunk('teSt', Buffer.alloc(maxBytes - png.length - 12));
    const exact = Buffer.concat([png.subarray(0, -12), padding, png.subarray(-12)]);
    expect(exact.length).toBe(maxBytes);
    await rejected(Buffer.concat([exact, Buffer.alloc(1)]), 413, 'TOO_LARGE', { chunked: true });
    // No closing boundary. Only a streaming parser cutoff can report 413
    // here since a buffered file would never reach the image service.
    const unfinished = multipart(Buffer.concat([exact, Buffer.alloc(64)])).subarray(0, -40);
    await rejected(null, 413, 'TOO_LARGE', { body: unfinished });
    expect((await post(exact)).status).toBe(200);
  });

  it('accepts 20 million pixels and rejects a larger image at decoder input', async () => {
    const resize = spyOn(sharp.prototype, 'resize').and.callThrough();
    await rejected(grayscale(4001, 5000), 422, 'TOO_MANY_PIXELS');
    expect(resize).not.toHaveBeenCalled();
    expect((await post(grayscale(4000, 5000))).status).toBe(200);
  });

  it('rejects unsupported and mislabeled data before transformation', async () => {
    const resize = spyOn(sharp.prototype, 'resize').and.callThrough();
    const webp = await sharp(png).webp().toBuffer();
    await rejected(webp, 415, 'FORMAT', { type: 'image/webp' });
    for (const type of ['image/gif', 'image/avif', 'image/heic', 'image/svg+xml']) {
      await rejected(png, 415, 'FORMAT', { type });
    }
    for (const file of [webp, Buffer.from('<svg/>'), Buffer.from('GIF89a'), jpeg]) {
      await rejected(file, 415, 'FORMAT');
    }
    await rejected(png, 415, 'FORMAT', { type: 'image/jpeg', name: 'avatar.jpg' });
    expect(resize).not.toHaveBeenCalled();
  });

  it('rejects APNG and multi-image JPEG but accepts animation marker text inside an ordinary chunk', async () => {
    await rejected(grayscale(2, 2, true), 422, 'ANIMATED');
    await rejected(Buffer.concat([jpeg, jpeg]), 422, 'ANIMATED', { type: 'image/jpeg' });
    const text = chunk('tEXt', Buffer.from('Comment\0acTL'));
    expect((await post(Buffer.concat([png.subarray(0, -12), text, png.subarray(-12)]))).status).toBe(200);
  });

  it('fails closed on empty, corrupt, undecodable or truncated data', async () => {
    const badCrc = Buffer.from(png);
    badCrc[30] ^= 1;
    const badPixels = Buffer.concat([png.subarray(0, 33), chunk('IDAT', Buffer.from('invalid')), chunk('IEND')]);
    for (const file of [Buffer.alloc(0), badCrc, badPixels, png.subarray(0, -1), signature]) {
      await rejected(file, 422, 'INVALID');
    }
    await rejected(jpeg.subarray(0, -2), 422, 'INVALID', { type: 'image/jpeg' });
  });

  it('controls missing boundaries, incomplete forms, non-multipart bodies and extra parts', async () => {
    for (const type of ['multipart/form-data', 'application/json']) {
      await rejected(png, 400, 'MULTIPART', { headers: { 'content-type': type } });
    }
    await rejected(png, 400, 'MULTIPART', { body: multipart(png).subarray(0, -10) });
    await rejected(png, 400, 'MULTIPART', {
      extra: `--${boundary}\r\nContent-Disposition: form-data; name="another"\r\n\r\nextra\r\n`
    });
    await rejected(png, 400, 'MULTIPART', {
      extra: `--${boundary}\r\nContent-Disposition: form-data; name="profilePic"; filename="second.png"\r\n\r\nextra\r\n`
    });
  });

  it('authenticates and verifies the owner before parsing even invalid forms', async () => {
    const headers = { 'content-type': 'multipart/form-data' };
    const guest = await post(png, { headers: { ...headers, cookie: '' } });
    expect(guest.status).toBe(302);
    expect(guest.headers.location).toBe('/login');
    expect((await post(png, { headers, id: 'another' })).status).toBe(403);
    unchanged();
  });

  it('keeps storage failures private and leaves the profile reference alone', async () => {
    spyOn(console, 'error');
    send.and.rejectWith(new Error('secret bucket details'));
    const response = await post(png);
    expect(response.status).toBe(500);
    expect(JSON.parse(response.body).code).toBe('FAILED');
    expect(response.body).not.toContain('secret');
    expect(update).not.toHaveBeenCalled();
    expect(stored.profilePic).toBe('/original.png');
  });

  it('provides localized rejection copy in every dashboard bundle', async () => {
    for (const lang of SUPPORTED_UI_LANGS) {
      const { dashboard: { alerts } } = JSON.parse(readFileSync(`i18n/${lang}/dashboard.json`, 'utf8'));
      for (const key of ['uploadSize', 'uploadPixels', 'uploadFormat', 'uploadAnimated', 'uploadInvalid']) {
        expect(alerts[key]?.trim()).withContext(lang + ' ' + key).toBeTruthy();
      }
      const message = await rejected(signature, 422, 'INVALID', { headers: { 'accept-language': lang } });
      expect(message).withContext(lang).toBe(alerts.uploadInvalid);
    }
  });
});
