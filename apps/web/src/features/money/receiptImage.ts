import { MAX_PHOTO_BYTES } from '@lp/shared';

/** Make a phone photo small enough to send quickly. If the browser can't, the original is sent. */
export async function shrinkPicture(file: Blob): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
    if (small) return small;
  } catch {
    /* send the original */
  }
  if (file.size > MAX_PHOTO_BYTES) throw new Error('That picture is too large. Choose one under 15 MB.');
  return file;
}

/** The picture the phone's Share menu left for us (see public/sw.js). Reading it also deletes it. */
export async function takeSharedPicture(): Promise<Blob | null> {
  if (!('caches' in window)) return null;
  try {
    const cache = await caches.open('shared-receipt');
    const res = await cache.match('/shared-receipt');
    await caches.delete('shared-receipt');
    if (!res || Date.now() - Number(res.headers.get('x-shared-at')) > 60 * 60_000) return null;
    return await res.blob();
  } catch {
    return null;
  }
}
