// Category cover images.
//
// Firebase Cloud Storage needs a billing account, so covers are cropped to 16:9, shrunk to
// 640 x 360 and stored as a small data URL in Firestore (a document may hold 1 MB; we stay
// under about 150 KB). That is free and the image follows you to every device.

export const W = 640;
export const H = 360;
const MAX = 150 * 1024;

export async function readImage(file) {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file, such as a JPG, PNG or WebP.');
  if (file.size > 40 * 1024 * 1024) throw new Error('That image is over 40 MB. Choose a smaller one.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch { throw new Error('This browser cannot read that image. Try a JPG or PNG.'); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

/** Crop to 16:9 around the focus point (0..1 on each axis), like CSS object-fit: cover. */
export function draw(canvas, img, fx = 0.5, fy = 0.5) {
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  const k = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  const w = img.naturalWidth * k, h = img.naturalHeight * k;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, W, H);
  c.imageSmoothingQuality = 'high';
  c.drawImage(img, (W - w) * fx, (H - h) * fy, w, h);
}

/** Compress until it fits. WebP where the browser can write it, otherwise JPEG. */
export function encode(canvas) {
  const type = canvas.toDataURL('image/webp').startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  let data = '';
  for (const q of [0.84, 0.74, 0.62, 0.5, 0.38, 0.25]) { data = canvas.toDataURL(type, q); if (data.length <= MAX) break; }
  if (data.length > MAX * 2) throw new Error('That image could not be made small enough. Try a simpler one.');
  return data;
}
export const isSafeDataUrl = (s) => typeof s === 'string' && s.length < 700000 && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s);
