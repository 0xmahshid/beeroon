import { createHash } from "node:crypto";
import { type TelegramConfig, telegramCall, telegramCallResult } from "./telegram";
import type { TelegramService } from "./telegram-delivery";

export type StoredReceipt = {
  id: string;
  owner_id: string | null;
  receipt_path?: string | null;
  receipt_mime?: string | null;
  receipt_bytes?: number | null;
  receipt_sha256?: string | null;
};

const ID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/;
const LIMIT = 3 * 1024 * 1024;
const EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

function matchesImage(bytes: Buffer, ext: string) {
  if (ext === "jpg") return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (ext === "png") return bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
}

async function downloadReceipt(supabase: TelegramService, bucket: string, item: StoredReceipt) {
  const { id, owner_id: ownerId, receipt_path: path, receipt_mime: mime, receipt_bytes: size, receipt_sha256: digest } = item;
  if (!ownerId || !ID.test(ownerId) || !ID.test(id) || !mime || !Object.hasOwn(EXTENSIONS, mime) ||
      !size || !Number.isSafeInteger(size) || size < 1 || size > LIMIT || !digest || !/^[a-f\d]{64}$/.test(digest)) return null;
  const ext = EXTENSIONS[mime as keyof typeof EXTENSIONS];
  const [storedOwner, storedOrder, name, ...extra] = path?.split("/") ?? [];
  const [uploadId, storedExt, ...suffix] = name?.split(".") ?? [];
  if (!path || storedOwner !== ownerId || storedOrder !== id || extra.length || suffix.length || !ID.test(uploadId) || storedExt !== ext) return null;
  const { data, error } = await supabase.storage.from(bucket).download(path);
  if (error || !data || data.size !== size) return null;
  const fetchedMime = data.type.split(";", 1)[0].toLowerCase();
  if (fetchedMime && fetchedMime !== mime && fetchedMime !== "application/octet-stream") return null;
  const body = await data.arrayBuffer();
  const bytes = Buffer.from(body);
  if (!matchesImage(bytes, ext) || createHash("sha256").update(bytes).digest("hex") !== digest) return null;
  return { photo: new Blob([body], { type: mime }), filename: `receipt-${id.slice(0, 8)}.${ext}` };
}

export async function sendProtectedReceipt(
  supabase: TelegramService, config: TelegramConfig, bucket: string, item: StoredReceipt, caption: string,
  keyboard: { inline_keyboard: { text: string; callback_data: string }[][] },
) {
  const image = await downloadReceipt(supabase, bucket, item).catch(() => null);
  if (!image) return false;
  const upload = (key: "photo" | "document") => {
    const form = new FormData();
    form.set("chat_id", config.adminId);
    form.set("caption", caption);
    form.set("protect_content", "true");
    form.set("reply_markup", JSON.stringify(keyboard));
    form.set(key, image.photo, image.filename);
    return form;
  };
  const sent = await telegramCallResult(config, "sendPhoto", upload("photo"));
  if (sent.ok || sent.status !== 400) return sent.ok;
  // Telegram rejects photos with unusual dimensions even when the image file is valid.
  return telegramCall(config, "sendDocument", upload("document"));
}

export async function closeCommercialCard(config: TelegramConfig, messageId: number, text: string, hasMedia: boolean) {
  const target = { chat_id: config.adminId, message_id: messageId, reply_markup: { inline_keyboard: [] } };
  if (await telegramCall(config, hasMedia ? "editMessageCaption" : "editMessageText", { ...target, [hasMedia ? "caption" : "text"]: text })) return;
  await telegramCall(config, "editMessageReplyMarkup", target);
}
