import { withDocumentType } from '@/shared/lib/document-ai/limits';

const MAX_SIDE = 2576;
const JPEG_QUALITY = 0.9;

/** Medidas para que el lado mayor no pase de `maxSide`, sin agrandar ni deformar. */
export function fitWithin(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Copia liviana de una foto (JPEG, ya derecha según su EXIF, lado mayor hasta `maxSide`). Devuelve el
 * mismo archivo si no es una imagen o si el navegador no la puede abrir.
 */
export async function downscaleImage(file: File, maxSide: number = MAX_SIDE): Promise<File> {
  const image = withDocumentType(file);
  if (!image.type.startsWith('image/')) return file;
  try {
    const bitmap = await createImageBitmap(image, { imageOrientation: 'from-image' });
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return file;
    // JPEG no tiene transparencia: sin fondo, lo transparente quedaría negro.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
    );
    return blob ? new File([blob], 'foto.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}
