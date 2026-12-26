// Client-side image helper to center-crop & resize uploaded profile photos (DP)
// into a crisp 256x256 JPEG data URL before saving to PostgreSQL.
export const PRESET_USER_DP_URL = '/assets/aistudio/1793410496751_390ecf65.jpg';

export async function processAvatarFileToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Image must be smaller than 10 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that image file.'));
      el.src = objectUrl;
    });

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing unavailable in this browser.');

    // Center square crop
    const srcSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - srcSide) / 2));
    const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - srcSide) / 2));

    ctx.drawImage(img, sx, sy, srcSide, srcSide, 0, 0, size, size);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    if (dataUrl.length > 550000) {
      return canvas.toDataURL('image/jpeg', 0.72);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
