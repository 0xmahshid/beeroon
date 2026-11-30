import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { cookies } from "next/headers";
import { isValidUuid } from "./rate-limit";
import { INSTALLMENT_OPTIONS, isInstallmentMethod } from "./installments";
import { readOfferings } from "./offerings";
import { PAYMENT_OPTIONS, SHIPPING_OPTIONS, registrationPhone, websiteLink } from "./registration";
import { SOCIAL_NETWORKS, type SocialLinks } from "./social";

export type RegistrationActionMode = "physical" | "online_shop";
type Step = 0 | 1 | 2;
type SocialField = `social_${(typeof SOCIAL_NETWORKS)[number]["key"]}`;

const basicLengths = {
  name: 100, city_id: 46, category_id: 36, subcategory_id: 36, short_description: 180,
  phone: 26, address: 300, hours: 120, website_url: 350, neshan: 350,
  specialty_category: 120, sales_type: 10, shipping_area: 180,
  show_phone: 3,
};
const fields = Object.keys(basicLengths) as (keyof typeof basicLengths)[];
type TextField = (typeof fields)[number] | SocialField;
type ChoiceField = "shipping_methods" | "payment_methods" | "installment_methods" | "offerings";
type ErrorField = TextField | ChoiceField | "confirmation" | "photo";

export type RegistrationFormValues = Partial<Record<TextField, string>> & Partial<Record<ChoiceField, string[]>>;

export type RegistrationFormState = {
  step: Step;
  values: RegistrationFormValues;
  fieldErrors: Partial<Record<ErrorField, string>>;
  error: string | null;
  done: boolean;
  requestId: string;
  editPublishedAt?: string | null;
  completedBusinessId?: string;
};

type DraftContext = { mode: RegistrationActionMode; userId: string; retryId: string | null; editId?: string | null };
const draftLifetime = 30 * 60;
const chunkSize = 2350;
const maxChunks = 3;

export function registrationPagePath(mode: RegistrationActionMode) {
  return mode === "physical" ? "/register-business" : "/register-online-shop";
}

export function registrationFormUrl(mode: RegistrationActionMode, citySlug: string, retryId?: string | null, editId?: string | null) {
  const search = new URLSearchParams();
  if (/^[a-z0-9-]{1,50}$/.test(citySlug)) search.set("city", citySlug);
  if (retryId) search.set("retry", retryId);
  if (editId) search.set("edit", editId);
  return registrationPagePath(mode) + (search.size ? "?" + search : "");
}

function cookiePrefix({ mode, editId }: DraftContext) {
  const prefix = mode === "physical" ? "beeroon_physical_draft" : "beeroon_online_draft";
  return editId ? prefix + "_edit_" + editId + "_" : prefix;
}

function draftKey() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return null;
  return createHash("sha256").update("beeroon:registration:v1:").update(secret).digest();
}

export function emptyRegistrationState(requestId?: string): RegistrationFormState {
  return { step: 0, values: {}, fieldErrors: {}, error: null, done: false,
    requestId: isValidUuid(requestId) ? requestId : randomUUID() };
}

export async function readRegistrationDraft(context: DraftContext): Promise<RegistrationFormState | null> {
  const key = draftKey();
  if (!key) return null;
  const jar = await cookies();
  const prefix = cookiePrefix(context);
  const raw = Array.from({ length: maxChunks }, (_, index) => jar.get(prefix + index)?.value ?? "").join("");
  if (!raw || raw.length > chunkSize * maxChunks) return null;
  try {
    const encrypted = Buffer.from(raw, "base64url");
    const cipher = createDecipheriv("aes-256-gcm", key, encrypted.subarray(0, 12));
    cipher.setAuthTag(encrypted.subarray(12, 28));
    const payload = Buffer.concat([cipher.update(encrypted.subarray(28)), cipher.final()]);
    const record = JSON.parse(inflateRawSync(payload, { maxOutputLength: 20_000 }).toString("utf8"));
    if (record.userId !== context.userId || record.mode !== context.mode || record.retryId !== context.retryId ||
        (record.editId ?? null) !== (context.editId ?? null) || record.expiresAt < Date.now()) return null;
    return record.state as RegistrationFormState;
  } catch {
    return null;
  }
}

export async function storeRegistrationDraft(context: DraftContext, state: RegistrationFormState | null) {
  const key = draftKey();
  if (!key) return false;
  let packed = "";
  if (state) {
    const payload = deflateRawSync(JSON.stringify({ ...context, expiresAt: Date.now() + draftLifetime * 1000, state }));
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
    packed = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
    if (packed.length > chunkSize * maxChunks) return false;
  }

  const jar = await cookies();
  const prefix = cookiePrefix(context);
  for (let index = 0; index < maxChunks; index += 1) {
    const value = packed.slice(index * chunkSize, (index + 1) * chunkSize);
    const name = prefix + index;
    if (!value && !jar.has(name)) continue;
    jar.set(name, value, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production" && process.env.VERCEL === "1",
      sameSite: "lax",
      path: registrationPagePath(context.mode),
      maxAge: value ? draftLifetime : 0,
    });
  }
  return true;
}

export function readRegistrationValues(form: FormData, previous: RegistrationFormValues) {
  const values = { ...previous };
  const overflow: RegistrationFormState["fieldErrors"] = {};
  for (const field of fields) readField(field, basicLengths[field]);
  if (form.has("show_phone_present")) values.show_phone = form.get("show_phone") === "yes" ? "yes" : "no";
  if (form.has("offerings_present")) {
    const offerings = readOfferings(form);
    if (offerings) values.offerings = offerings;
    else overflow.offerings = "تا ۱۲ مورد بنویس. هر مورد باید بین ۲ تا ۶۰ کاراکتر باشه.";
  }
  for (const network of SOCIAL_NETWORKS) readField(`social_${network.key}`, 250);
  const choices = [
    ["shipping_methods", SHIPPING_OPTIONS],
    ["payment_methods", PAYMENT_OPTIONS],
    ["installment_methods", INSTALLMENT_OPTIONS],
  ] as const;
  for (const [field, options] of choices) {
    if (!form.has(field) && !form.has(field + "_present")) continue;
    const allowed = new Set<string>(options.map(([key]) => key));
    values[field] = [...new Set(form.getAll(field).filter((value): value is string => typeof value === "string" && allowed.has(value)))];
  }

  function readField(field: TextField, limit: number) {
    const raw = form.get(field);
    if (typeof raw !== "string") return;
    const trimmed = raw.trim();
    if (trimmed.length > limit) overflow[field] = "این متن بیش از اندازه طولانیه. لطفاً کوتاه‌ترش کن.";
    values[field] = trimmed.slice(0, limit);
  }

  return { values, overflow };
}

function readSocialLinks(values: RegistrationFormValues) {
  const links: SocialLinks = {};
  for (const { key } of SOCIAL_NETWORKS) {
    const value = values[`social_${key}`];
    if (value) links[key] = value;
  }
  return links;
}

export function validateRegistrationStep(values: RegistrationFormValues, mode: RegistrationActionMode, step: 0 | 1) {
  const errors: RegistrationFormState["fieldErrors"] = {};
  const online = mode === "online_shop";
  if (step === 0) {
    if ((values.name ?? "").length < 2) errors.name = "نام کسب‌وکارت رو بنویس.";
    if (!/^[a-z0-9][a-z0-9-]{0,45}$/.test(values.city_id ?? "")) errors.city_id = "یک شهر انتخاب کن.";
    if (!isValidUuid(values.category_id)) errors.category_id = "دستهٔ کسب‌وکارت رو انتخاب کن.";
    if (online && !isValidUuid(values.subcategory_id)) errors.subcategory_id = "دستهٔ محصولات رو انتخاب کن.";
    if (online && (values.specialty_category ?? "").length < 2) errors.specialty_category = "بنویس چه چیزی می‌فروشی.";
    return errors;
  }

  if (!/^\d{8,15}$/.test(registrationPhone(values.phone ?? ""))) errors.phone = "شماره موبایل یا شماره با کد شهر رو بنویس.";
  if (!online && values.subcategory_id && !isValidUuid(values.subcategory_id)) errors.subcategory_id = "زمینهٔ کسب‌وکارت رو دوباره انتخاب کن.";
  if (!online && (values.address ?? "").length < 4) errors.address = "نشانی کسب‌وکارت رو کامل بنویس.";
  const website = websiteLink(values.website_url ?? "");
  const map = websiteLink(values.neshan ?? "");
  if (website === null || website.length > 350) errors.website_url = "نشانی سایت رو درست بنویس.";
  if (map === null || map.length > 350) errors.neshan = "لینک نقشه رو از روی نقشه کپی کن و اینجا بذار.";
  for (const { key } of SOCIAL_NETWORKS) {
    const field = `social_${key}` as const;
    const value = values[field];
    if (value && (!/^(?:https?:\/\/[^\s]+|[@+\w][\w./+-]{1,249})$/i.test(value)
      || (/^https?:/i.test(value) && !websiteLink(value)))) errors[field] = "لینک یا نام کاربری رو بررسی کن.";
  }

  if (online) {
    if (!values.website_url && !Object.keys(readSocialLinks(values)).length) {
      errors.website_url = "آدرس سایت یا لینک پیج سفارش رو بنویس.";
    }
    if ((values.shipping_area ?? "").length < 2) errors.shipping_area = "محدودهٔ ارسال سفارش رو بنویس.";
    if (!values.shipping_methods?.length) errors.shipping_methods = "حداقل یک روش ارسال رو انتخاب کن.";
    if (!values.payment_methods?.length) errors.payment_methods = "حداقل یک روش پرداخت رو انتخاب کن.";
    if (!["retail", "wholesale", "both"].includes(values.sales_type ?? "")) errors.sales_type = "روش فروش رو انتخاب کن.";
  }
  return errors;
}

export function buildRegistrationInput(
  values: RegistrationFormValues, mode: RegistrationActionMode, requestId: string, retryId: string | null, imageUrl?: string | null,
) {
  const { specialty_category, sales_type, shipping_area, shipping_methods, payment_methods, installment_methods, show_phone, ...rest } = values;
  return {
    business: { ...rest, show_phone: show_phone === "yes", social_links: readSocialLinks(values), image_url: imageUrl,
      ...(installment_methods === undefined ? {} : { installment_methods: installment_methods.filter(isInstallmentMethod) }), },
    shop: mode === "online_shop" ? { specialty_category, sales_type, shipping_area, shipping_methods, payment_methods } : undefined,
    retryId: retryId ?? undefined,
    requestId,
  };
}
