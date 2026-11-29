import { supabase } from "@/lib/supabase";

const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function uploadOwnedBusinessImage(file: File, userId: string) {
  const extension = extensions[file.type];
  if (!extension || file.size < 1 || file.size > 5 * 1024 * 1024) {
    return { url: null, error: "عکس را با فرمت JPG، PNG یا WebP و حداکثر حجم ۵ مگابایت انتخاب کن." };
  }

  const path = userId + "/" + crypto.randomUUID() + "." + extension;
  const { error } = await supabase.storage.from("member-business-images").upload(path, file, {
    cacheControl: "60",
    contentType: file.type,
    upsert: false,
  });
  if (error) return { url: null, error: "عکس بارگذاری نشد. دوباره تلاش کن." };
  return { url: "/api/business-image/" + path, error: null };
}
