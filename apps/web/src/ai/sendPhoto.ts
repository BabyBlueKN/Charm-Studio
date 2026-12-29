import { photoDefaults } from '@charm-studio/defaults';

export const toBase64 = (f: Blob) => new Promise<string>((done, fail) => {
  const r = new FileReader();
  r.onload = () => done(String(r.result).split(',')[1] ?? '');
  r.onerror = () => fail(r.error);
  r.readAsDataURL(f);
});

/**
 * A photo as it is sent to the helper: drawn anew no larger than the helper can use, so a large phone
 * photo is not refused, it stands the right way up, and the place and camera a phone writes into it
 * stay here. A PNG stays one while it is small enough; everything else becomes a JPEG on white.
 */
export async function readyPhoto(file: Blob, { sendSide, sendBytes }: { sendSide: number; sendBytes: number } = photoDefaults) {
  const photo = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!photo) throw new Error('This photo cannot be opened. Use a PNG, JPG or WebP photo.');
  try {
    let type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    let scale = Math.min(1, sendSide / Math.max(photo.width, photo.height));
    for (;;) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(photo.width * scale));
      canvas.height = Math.max(1, Math.round(photo.height * scale));
      const g = canvas.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      g.fillStyle = '#fff';
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(photo, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.92));
      if (blob && blob.size <= sendBytes) return { image: await toBase64(blob), type };
      if (canvas.width * canvas.height === 1) throw new Error('This photo cannot be made small enough to send.');
      if (type === 'image/png') type = 'image/jpeg';
      else scale *= 0.8;
    }
  } finally { photo.close(); }
}
