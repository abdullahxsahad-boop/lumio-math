import { supabase } from './supabaseClient';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_LOCAL_DATA_URL_BYTES = 900 * 1024; // ~900 KB for localStorage demo safety

export const MEDIA_BUCKET = 'lumio-media';

export function validateExerciseImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return 'รองรับเฉพาะไฟล์รูปภาพ PNG, JPG, WebP หรือ GIF เท่านั้น';
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'ขนาดรูปภาพต้องไม่เกิน 2 MB';
  }
  return null;
}

/**
 * Uploads an exercise image to private Supabase Storage (school-scoped path)
 * or converts to a compact data URL in Local/Excel demo mode.
 */
export async function uploadExerciseImage(params: {
  file: File;
  schoolId: string;
  lessonId: string;
  isSupabaseMode: boolean;
}): Promise<{ imagePath?: string; imageUrl: string }> {
  const err = validateExerciseImageFile(params.file);
  if (err) throw new Error(err);

  if (params.isSupabaseMode && supabase) {
    const ext = params.file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    const path = `${params.schoolId}/${params.lessonId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, params.file, {
      contentType: params.file.type,
      cacheControl: '3600',
      upsert: false,
    });
    if (error) throw new Error(`อัปโหลดรูปไม่สำเร็จ: ${error.message}`);

    const signed = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600);
    if (signed.error || !signed.data?.signedUrl) {
      throw new Error('อัปโหลดสำเร็จแต่สร้างลิงก์ภาพชั่วคราวไม่สำเร็จ');
    }
    return { imagePath: path, imageUrl: signed.data.signedUrl };
  }

  if (params.file.size > MAX_LOCAL_DATA_URL_BYTES) {
    throw new Error('โหมดทดลองในเครื่องรองรับรูปภาพไม่เกิน 900 KB เพื่อป้องกันพื้นที่เต็ม');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
    reader.readAsDataURL(params.file);
  });
  return { imageUrl: dataUrl };
}

/**
 * Resolves a fresh signed URL for a private Supabase Storage exercise image.
 */
export async function resolveExerciseImageUrl(
  imagePath?: string,
  fallbackUrl?: string
): Promise<string | undefined> {
  if (!imagePath || !supabase) return fallbackUrl;
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(imagePath, 3600);
  if (error || !data?.signedUrl) return fallbackUrl;
  return data.signedUrl;
}
