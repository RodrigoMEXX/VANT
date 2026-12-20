// Bounded validation of the actual stored image envelope before coach delivery.
// No codecs or validation in the ordinary media path are changed.
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const limit = 32 * 1024;
const square = (w, h) => w === h && (w === 256 || w === 192);

function webp(b) {
  if (b.length < 22 || b.toString('ascii', 0, 4) !== 'RIFF' ||
      b.readUInt32LE(4) !== b.length - 8 || b.toString('ascii', 8, 12) !== 'WEBP') return false;
  let image = false, canvas = 0, alpha = false, icc = false;
  const validFrame = (w, h) => square(w, h) && (!canvas || canvas === w);
  for (let i = 12; i < b.length;) {
    if (i + 8 > b.length) return false;
    const tag = b.toString('ascii', i, i + 4), n = b.readUInt32LE(i + 4), p = i + 8;
    i = p + n + (n % 2);
    if (i > b.length || (n % 2 && b[i - 1] !== 0)) return false;
    if (tag === 'VP8X' && p === 20 && n === 10 && !(b[p] & ~0x30)
      && b.readUIntLE(p + 1, 3) === 0 && square(1 + b.readUIntLE(p + 4, 3), 1 + b.readUIntLE(p + 7, 3))) canvas = 1 + b.readUIntLE(p + 4, 3);
    else if (tag === 'ICCP' && canvas && !icc && !image && !alpha && n) icc = true;
    else if (tag === 'ALPH' && canvas && !alpha && !image && n) alpha = true;
    else if (tag === 'VP8 ' && !image && n > 10 && !(b[p] & 1)
      && b.readUIntLE(p + 3, 3) === 0x2a019d && validFrame(b.readUInt16LE(p + 6) & 0x3fff, b.readUInt16LE(p + 8) & 0x3fff)) image = true;
    else if (tag === 'VP8L' && !image && !alpha && n > 5 && b[p] === 0x2f) {
      const d = b.readUInt32LE(p + 1);
      if (d >>> 29 || !validFrame(1 + (d & 0x3fff), 1 + ((d >>> 14) & 0x3fff))) return false;
      image = true;
    } else return false; // Metadata, animation and unexpected trailing chunks are disallowed.
  }
  return image;
}

function jpeg(b) {
  if (b.length < 16 || b.readUInt16BE(0) !== 0xffd8 || b.readUInt16BE(b.length - 2) !== 0xffd9) return false;
  let frame = false;
  for (let i = 2; i + 4 < b.length;) {
    if (b[i] !== 0xff) return false;
    const tag = b[i + 1], n = b.readUInt16BE(i + 2);
    if (n < 2 || i + 2 + n > b.length - 2) return false;
    if (tag === 0xc0) {
      if (frame || n < 8 || b[i + 4] !== 8 || !square(b.readUInt16BE(i + 7), b.readUInt16BE(i + 5))) return false;
      frame = true;
    } else if (tag === 0xda) {
      if (!frame || i + 2 + n >= b.length - 2) return false;
      // A baseline canvas JPEG has one scan. Reject appended segments, including metadata.
      for (let j = i + 2 + n; j < b.length - 2; ++j) {
        if (b[j] === 0xff && ![0, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7].includes(b[++j])) return false;
      }
      return true;
    } else if (![0xdb, 0xc4, 0xdd].includes(tag)
      && !(tag === 0xe0 && n === 16 && b.toString('ascii', i + 4, i + 9) === 'JFIF\0')
      && !(tag === 0xe2 && n > 16 && b.toString('ascii', i + 4, i + 16) === 'ICC_PROFILE\0')) return false;
    i += 2 + n;
  }
  return false;
}

export function verifiedAvatarFile(file, hash) {
  if (!file || file.size < 1 || file.size > limit || !['image/webp', 'image/jpeg'].includes(file.mime)) return null;
  let fd;
  try {
    fd = fs.openSync(file.path, 'r');
    const b = Buffer.alloc(limit + 1);
    const n = fs.readSync(fd, b, 0, b.length, 0);
    if (n !== file.size) return null;
    const bytes = b.subarray(0, n);
    if (!(file.mime === 'image/webp' ? webp(bytes) : jpeg(bytes))) return null;
    if (createHash('sha256').update(bytes).digest('hex') !== hash) return null;
    return file;
  } catch { return null; }
  finally { if (fd !== undefined) fs.closeSync(fd); }
}
