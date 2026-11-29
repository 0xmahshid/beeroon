import { BUSINESS_ID_PATTERN } from "@/lib/owned-business";
import { createSupabaseServerClient } from "@/lib/supabase-server";

const mimeTypes: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export async function GET(_: Request, { params }: { params: Promise<{ owner: string; file: string }> }) {
  const { owner, file } = await params;
  const [imageId, extension] = file.split(".");
  if (!BUSINESS_ID_PATTERN.test(owner) || !BUSINESS_ID_PATTERN.test(imageId) || !Object.hasOwn(mimeTypes, extension)
    || file !== imageId + "." + extension) {
    return new Response(null, { status: 404 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.storage.from("member-business-images").download(owner + "/" + file);
  if (error || !data) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

  return new Response(data, {
    headers: {
      "Content-Type": mimeTypes[extension],
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
