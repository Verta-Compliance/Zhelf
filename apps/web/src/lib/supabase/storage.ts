import { createSupabaseBrowserClient } from './client';

const BUCKET = 'listing-images';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGES = 8;
const imageExtensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

async function compressImage(file: File): Promise<File> {
  if (file.type === 'image/gif' || typeof createImageBitmap !== 'function')
    return file;
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1920 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.82),
    );
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size)
      return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.webp`, {
      type: blob.type,
    });
  } finally {
    image.close();
  }
}

export async function uploadListingImages(
  files: File[],
  onProgress?: (completed: number, total: number) => void,
): Promise<{
  urls: string[];
  paths: string[];
}> {
  if (files.length > MAX_IMAGES) {
    throw new Error(`Choose no more than ${MAX_IMAGES} images.`);
  }

  const supabase = createSupabaseBrowserClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) {
    throw new Error('Sign in before uploading listing photos.');
  }

  const urls: string[] = [];
  const paths: string[] = [];

  try {
    onProgress?.(0, files.length);
    for (const original of files) {
      if (!imageExtensions[original.type]) {
        throw new Error('Use a JPEG, PNG, WebP, or GIF image.');
      }
      const file = await compressImage(original);
      const extension = imageExtensions[file.type];
      if (!extension) {
        throw new Error('Use a JPEG, PNG, WebP, or GIF image.');
      }
      if (file.size > MAX_IMAGE_BYTES) {
        throw new Error('Each image must be 5 MB or smaller.');
      }

      const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) {
        throw new Error(uploadError.message);
      }

      paths.push(path);
      urls.push(
        supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl,
      );
      onProgress?.(paths.length, files.length);
    }

    return { urls, paths };
  } catch (error) {
    if (paths.length) {
      await supabase.storage.from(BUCKET).remove(paths);
    }
    throw error;
  }
}

export async function removeListingImages(paths: string[]): Promise<void> {
  if (!paths.length) {
    return;
  }

  const { error } = await createSupabaseBrowserClient()
    .storage.from(BUCKET)
    .remove(paths);
  if (error) {
    throw new Error(error.message);
  }
}
