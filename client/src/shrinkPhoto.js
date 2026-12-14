// Makes iPad photos smaller before upload (~300–600 KB instead of 3–5 MB) while keeping labels readable.
export const MAX_SIDE = 2000;
const QUALITY = 0.82;
const SMALL_ENOUGH = 700 * 1024;

export function targetSize(width, height, max = MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

async function decode(file) {
  if (typeof createImageBitmap === 'function') return createImageBitmap(file, { imageOrientation: 'from-image' });
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Returns a smaller JPEG, or the original file if it is already small or the browser cannot resize it.
export async function shrinkPhoto(file) {
  if (file.size <= SMALL_ENOUGH && file.type === 'image/jpeg') return file;
  try {
    const image = await decode(file);
    const { width, height } = targetSize(image.width, image.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(image, 0, 0, width, height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}
