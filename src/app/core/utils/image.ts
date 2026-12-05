export interface CompressedImage {
  full: Blob;
  thumb: Blob;
}

async function resize(bitmap: ImageBitmap, maxSide: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao comprimir imagem'))), 'image/jpeg', quality),
  );
}

/** Client-side compression (max 1600px) plus a 400px thumbnail. */
export async function compressImage(file: File): Promise<CompressedImage> {
  const bitmap = await createImageBitmap(file);
  try {
    const [full, thumb] = await Promise.all([resize(bitmap, 1600, 0.82), resize(bitmap, 400, 0.7)]);
    return { full, thumb };
  } finally {
    bitmap.close();
  }
}
