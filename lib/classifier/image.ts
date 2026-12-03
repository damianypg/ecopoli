/**
 * Utilidades de imagen para Clasificar.
 *
 * Toda foto pasa por un canvas: así se recorta y escala, y al volver a codificarla
 * como JPEG se pierden los metadatos EXIF (incluida la ubicación GPS), como pide
 * DECISIONES-NOCHE §7.
 */

export type ImageSource = HTMLVideoElement | ImageBitmap;

function sourceSize(src: ImageSource): { w: number; h: number } {
  if (typeof HTMLVideoElement !== "undefined" && src instanceof HTMLVideoElement) {
    return { w: src.videoWidth, h: src.videoHeight };
  }
  return { w: (src as ImageBitmap).width, h: (src as ImageBitmap).height };
}

/** Recorte cuadrado centrado (el modelo se entrenó con fotos cuadradas). */
export function centerSquare(w: number, h: number): { sx: number; sy: number; size: number } {
  const size = Math.min(w, h);
  return { sx: Math.round((w - size) / 2), sy: Math.round((h - size) / 2), size };
}

export function drawSquare(src: ImageSource, size: number): HTMLCanvasElement {
  const { w, h } = sourceSize(src);
  if (!w || !h) throw new Error("La imagen está vacía.");
  const crop = centerSquare(w, h);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador no permite procesar imágenes.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, crop.sx, crop.sy, crop.size, crop.size, 0, 0, size, size);
  return canvas;
}

/** Abre un archivo de imagen respetando la orientación EXIF (fotos de celular giradas). */
export async function fileToBitmap(file: File): Promise<ImageBitmap> {
  if (!file.type.startsWith("image/")) throw new Error("El archivo no es una imagen.");
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("No pudimos abrir esa imagen. Prueba con una foto JPG o PNG.");
  }
}

export function canvasToJpeg(canvas: HTMLCanvasElement, quality = 0.85): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo preparar la foto."))), "image/jpeg", quality),
  );
}

/** Tamaño final al reducir una foto: el lado mayor queda en `maxSide` como máximo. */
export function fitWithin(w: number, h: number, maxSide: number): { w: number; h: number } {
  const scale = Math.min(1, maxSide / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

/**
 * Foto para un reporte: se reduce (lado mayor ≤ maxSide) sin recortar y se vuelve
 * a codificar como JPEG, con lo que se pierden los metadatos EXIF (GPS incluido).
 * Si pasa de maxBytes, se baja la calidad hasta que entre.
 */
export async function photoForUpload(file: File, maxSide = 1024, maxBytes = 900_000): Promise<Blob> {
  const bitmap = await fileToBitmap(file);
  const size = fitWithin(bitmap.width, bitmap.height, maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador no permite procesar imágenes.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, size.w, size.h);
  bitmap.close?.();
  for (const quality of [0.82, 0.7, 0.55, 0.4]) {
    const blob = await canvasToJpeg(canvas, quality);
    if (blob.size <= maxBytes) return blob;
  }
  throw new Error("La foto es demasiado grande. Prueba con otra.");
}
