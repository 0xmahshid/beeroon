import sharp from "sharp";
import { BUSINESS_PIN_RECEIPT_MAX_BYTES } from "./business-pins";

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const inputOptions = { failOn: "warning", limitInputPixels: 25_000_000, sequentialRead: true } as const;
const jpegOptions = { chromaSubsampling: "4:4:4", mozjpeg: true } as const;
const mimeType = "image/jpeg" as const;

function imageFormat(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(pngSignature)) return "png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpeg";
  if (bytes.length >= 16 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

export async function readPinReceipt(value: FormDataEntryValue | null) {
  if (!(value instanceof File) || value.size === 0) return { error: "receipt-required" } as const;
  if (value.size > BUSINESS_PIN_RECEIPT_MAX_BYTES) return { error: "receipt-too-large" } as const;

  try {
    const source = Buffer.from(await value.arrayBuffer());
    const format = imageFormat(source);
    if (!format) return { error: "receipt-format" } as const;
    const image = sharp(source, inputOptions);
    const metadata = await image.metadata();
    if (metadata.format !== format || (metadata.pages ?? 1) !== 1) return { error: "invalid-receipt" } as const;

    // Apply the camera orientation and save only the visible picture, without source metadata.
    let bytes = await image.autoOrient().flatten({ background: "#ffffff" }).toColourspace("srgb")
      .resize({ width: 3200, height: 3200, fit: "inside", withoutEnlargement: true })
      .jpeg({ ...jpegOptions, quality: 89 }).toBuffer();
    if (bytes.length > BUSINESS_PIN_RECEIPT_MAX_BYTES) {
      bytes = await sharp(bytes, inputOptions)
        .resize({ width: 2600, height: 2600, fit: "inside", withoutEnlargement: true })
        .jpeg({ ...jpegOptions, quality: 80 }).toBuffer();
    }
    if (bytes.length > BUSINESS_PIN_RECEIPT_MAX_BYTES) return { error: "receipt-too-large" } as const;
    return { receipt: { bytes, mimeType } } as const;
  } catch {
    return { error: "invalid-receipt" } as const;
  }
}
