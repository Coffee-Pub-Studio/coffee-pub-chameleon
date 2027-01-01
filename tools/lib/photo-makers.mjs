// Small pictures built by hand, with the hidden data a phone or an editor leaves in one (the camera, a time, a turn, a position,
// comments), for the checks of what the server takes out (server/image-clean.js). None is a picture a browser can show.

// An EXIF block (big-endian) with a camera, a time, an orientation and a position: 52.5N 13.4E.
export function exifTiff() {
  const parts = [];
  const u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v); return b; };
  const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v); return b; };
  const ent = (tag, type, count, value) => Buffer.concat([u16(tag), u16(type), u32(count), value]);
  // layout: header 8, IFD0 (4 entries) at 8, data after
  const ifd0At = 8;
  const ifd0Len = 2 + 4 * 12 + 4;
  const exifAt = ifd0At + ifd0Len;
  const exifLen = 2 + 12 + 4;
  const gpsAt = exifAt + exifLen;
  const gpsLen = 2 + 4 * 12 + 4;
  const dataAt = gpsAt + gpsLen;
  const make = Buffer.from('Acme\0');
  const dt = Buffer.from('2026:09:21 14:30:05\0');
  const rat = (a, b) => Buffer.concat([u32(a), u32(b)]);
  const latData = Buffer.concat([rat(52, 1), rat(30, 1), rat(0, 1)]);
  const lngData = Buffer.concat([rat(13, 1), rat(24, 1), rat(0, 1)]);
  const makeAt = dataAt;
  const dtAt = makeAt + make.length;
  const latAt = dtAt + dt.length;
  const lngAt = latAt + 24;
  const pad = (b) => Buffer.concat([b, Buffer.alloc(4 - b.length)]);
  parts.push(Buffer.from('MM'), u16(42), u32(ifd0At));
  parts.push(u16(4), ent(0x010f, 2, make.length, u32(makeAt)), ent(0x0112, 3, 1, Buffer.concat([u16(6), u16(0)])), ent(0x8769, 4, 1, u32(exifAt)), ent(0x8825, 4, 1, u32(gpsAt)), u32(0));
  parts.push(u16(1), ent(0x9003, 2, dt.length, u32(dtAt)), u32(0));
  parts.push(u16(4), ent(1, 2, 2, pad(Buffer.from('N\0'))), ent(2, 5, 3, u32(latAt)), ent(3, 2, 2, pad(Buffer.from('E\0'))), ent(4, 5, 3, u32(lngAt)), u32(0));
  parts.push(make, dt, latData, lngData);
  return Buffer.concat(parts);
}
export const seg = (marker, body) => { const h = Buffer.alloc(4); h[0] = 0xff; h[1] = marker; h.writeUInt16BE(body.length + 2, 2); return Buffer.concat([h, body]); };
export const jpeg = ({ exif = true, extra = true } = {}) => Buffer.concat([
  Buffer.from([0xff, 0xd8]),
  seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')),
  ...(exif ? [seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), exifTiff()]))] : []),
  ...(extra ? [seg(0xfe, Buffer.from('secret comment')), seg(0xed, Buffer.from('Photoshop 3.0\0hidden')), seg(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<xmp/>'))] : []),
  seg(0xdb, Buffer.alloc(65, 1)),
  seg(0xc0, Buffer.from([8, 0, 1, 0, 1, 1, 1, 0x11, 0])),
  seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
  Buffer.from([0x12, 0x34, 0xff, 0xd9]),
]);
export const png = (w = 1, h = 1, exif = Buffer.from('MM')) => {
  const ihdr = Buffer.alloc(13, 0); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); return b; };
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('tEXt', Buffer.from('Comment\0hidden')), chunk('eXIf', exif), chunk('IDAT', Buffer.from([1, 2, 3])), chunk('IEND', Buffer.alloc(0))]);
};
export const webp = (exif = Buffer.from('MM')) => {
  const chunk = (t, d) => { const b = Buffer.alloc(8 + d.length + (d.length % 2)); b.write(t, 0, 'latin1'); b.writeUInt32LE(d.length, 4); d.copy(b, 8); return b; };
  const vp8x = Buffer.alloc(10); vp8x[0] = 0x2c; // ICC, EXIF, XMP flags set
  const body = Buffer.concat([Buffer.from('WEBP'), chunk('VP8X', vp8x), chunk('VP8 ', Buffer.alloc(10, 7)), chunk('EXIF', Buffer.concat([Buffer.from('Exif\0\0'), exif])), chunk('XMP ', Buffer.from('<x/>'))]);
  const head = Buffer.alloc(8); head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
};
// A JPEG of two scans with a comment between them and, after its end, a second whole picture with its own EXIF and a clip's start.
export const progressive = () => Buffer.concat([
  Buffer.from([0xff, 0xd8]),
  seg(0xdb, Buffer.alloc(65, 1)),
  seg(0xc2, Buffer.from([8, 0, 1, 0, 1, 1, 1, 0x11, 0])),
  seg(0xda, Buffer.from([1, 1, 0, 0, 0, 0])),
  Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]),
  seg(0xfe, Buffer.from('hidden between scans')),
  seg(0xc4, Buffer.alloc(20, 2)),
  seg(0xda, Buffer.from([1, 1, 0, 1, 63, 0])),
  Buffer.from([0x78, 0x9a, 0xff, 0xd9]),
  jpeg(),
  Buffer.from('ftypmp42 a clip after the picture'),
]);
// A whole PNG with nothing riding along, of exactly `size` bytes (57 at least): what goes in comes back byte for byte.
export const plainPng = (size) => {
  const ihdr = Buffer.alloc(13, 0); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 2;
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); return b; };
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', Buffer.alloc(size - 57, 7)), chunk('IEND', Buffer.alloc(0))]);
};
