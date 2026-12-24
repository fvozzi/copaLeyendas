export async function optimizePhoto(file: File, maxSide = 1600, format = 'image/webp') {
  const image = await loadImage(file);
  for (const quality of [0.84, 0.74, 0.64]) {
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No se pudo crear la imagen optimizada');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, format, quality));
    if (!blob) throw new Error('No se pudo comprimir la imagen');
    if (blob.size <= 8 * 1024 * 1024 || quality === 0.64) return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.${blob.type === 'image/jpeg' ? 'jpg' : 'webp'}`, { type: blob.type });
    maxSide = 1280;
  }
  return file;
}

async function loadImage(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}
