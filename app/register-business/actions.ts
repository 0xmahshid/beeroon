import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient, hasSupabaseConfiguration } from "@/lib/supabase-server";
import { getOwnedBusinessDraft, getOwnedBusinessEdit, OwnedBusinessError, submitOwnedBusiness, submitOwnedBusinessEdit } from "@/lib/owned-business.server";
import type { BusinessSubmissionInput } from "@/lib/owned-business";
import { checkRateLimit, isValidUuid } from "@/lib/rate-limit";
import { validateRegistration } from "@/lib/registration";
import {
  buildRegistrationInput, emptyRegistrationState, readRegistrationDraft, readRegistrationValues,
  registrationFormUrl, storeRegistrationDraft, validateRegistrationStep,
  type RegistrationActionMode, type RegistrationFormState,
} from "@/lib/registration-action";
import { drainTelegramOutbox } from "@/lib/telegram-outbox.server";
import { businessTelegramLinked } from "@/lib/telegram-account-link.server";
import { accountUrl, telegramConnectionPath } from "@/lib/account-routing";

const errors = {
  "invalid-input": "اطلاعات برای ثبت کافی نیست. شهر، دسته و راه تماس رو بررسی کن.",
  "not-authenticated": "برای ادامه دوباره وارد حسابت شو.",
  "retry-unavailable": "این درخواست دیگه قابل ارسال نیست. وضعیت تازه رو در حسابت ببین.",
  "edit-unavailable": "پروفایل برای ویرایش در دسترس نیست.",
  "edit-pending": "تغییرات قبلی در حال بررسیه.",
  "edit-stale": "در این مدت اطلاعات صفحه به‌روز شده. تغییراتت رو از نسخهٔ تازه وارد کن.",
  "telegram-required": "برای ثبت کسب‌وکار، ربات رو به حسابت وصل کن.",
  "online-city-fixed": "شهر آنلاین‌شاپ بعد از انتشار به همین پروفایل وابسته‌ست.",
  "online-subcategory-required": "دستهٔ محصولات آنلاین‌شاپ رو انتخاب کن.",
  "storefront-in-use": "این پیج یا سایت قبلاً برای یک آنلاین‌شاپ ثبت شده. برای پیگیری به پشتیبانی پیام بده.",
  "too-many": "تعداد درخواست‌ها زیاد شد. یک دقیقه صبر کن و دوباره تلاش کن.",
  unavailable: "ارتباط برقرار نشد. چند لحظه دیگه دوباره تلاش کن.",
};
const imageMimes = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
const imageError = "یک عکس JPG، PNG یا WebP تا ۳ مگابایت انتخاب کن یا بدون عکس ادامه بده.";

export async function readRegistrationFormState(mode: RegistrationActionMode, userId: string, retryId?: string | null, editId?: string | null) {
  return await readRegistrationDraft({ mode, userId, retryId: retryId ?? null, editId }) ?? emptyRegistrationState();
}

function matchesImage(bytes: Buffer, extension: string) {
  if (extension === "jpg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (extension === "png") return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
}

async function uploadRegistrationPhoto(supabase: SupabaseClient, photo: File, owner: string, requestId: string) {
  if (!Object.hasOwn(imageMimes, photo.type) || photo.size > 3 * 1024 * 1024) return { error: imageError };
  const extension = imageMimes[photo.type as keyof typeof imageMimes];
  const bytes = Buffer.from(await photo.arrayBuffer());
  if (!matchesImage(bytes, extension)) return { error: imageError };
  const digest = createHash("sha256").update(requestId).update(bytes).digest("hex").slice(0, 32);
  const filename = `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-a${digest.slice(17, 20)}-${digest.slice(20)}.${extension}`;
  const path = owner + "/" + filename;
  const bucket = supabase.storage.from("member-business-images");
  const { error } = await bucket.upload(path, bytes, { contentType: photo.type, cacheControl: "60", upsert: false });
  if (error) {
    const { data } = await bucket.info(path);
    if (!data) return { error: "عکس ذخیره نشد. دوباره امتحان کن یا بدون عکس ادامه بده." };
  }
  return { url: "/api/business-image/" + path };
}

export async function submitRegistrationForm(mode: RegistrationActionMode, citySlug: string, retryId: string | null, editId: string | null, form: FormData) {
  "use server";

  if (mode !== "physical" && mode !== "online_shop") redirect("/register-business");
  if (!isValidUuid(retryId)) retryId = null;
  if (!isValidUuid(editId)) editId = null;
  if (retryId && editId) redirect("/account?status=edit-unavailable#member-businesses");
  const url = registrationFormUrl(mode, citySlug, retryId, editId);
  const signIn = accountUrl("login", url);
  if (!hasSupabaseConfiguration()) redirect(signIn);
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(signIn);
  const linked = await businessTelegramLinked(user.id);
  if (linked === false) redirect(telegramConnectionPath(url));
  if (linked === null) redirect(url);

  const context = { mode, userId: user.id, retryId, editId };
  const intent = form.get("intent");
  if (intent === "new" && !editId) {
    await storeRegistrationDraft(context, null);
    redirect(registrationFormUrl(mode, citySlug));
  }

  const edit = editId ? await getOwnedBusinessEdit(supabase, user.id, editId, mode).catch(() => undefined) : null;
  const editFlagUrl = (flag: "edit_stale" | "edit_error") => url + (url.includes("?") ? "&" : "?") + flag + "=1";
  if (editId && edit === undefined) redirect(editFlagUrl("edit_error"));
  if (editId && !edit) redirect("/account?status=edit-unavailable#member-businesses");
  if (edit?.edit_review?.status === "pending") redirect(url);
  async function resetStaleEdit(): Promise<never> {
    await storeRegistrationDraft(context, null);
    redirect(editFlagUrl("edit_stale"));
  }
  if (edit && (form.get("edit_baseline") !== (edit.published_at ?? ""))) await resetStaleEdit();

  const storedState = await readRegistrationDraft(context);
  const postedStep = form.get("form_step");
  const staleState = edit && storedState && storedState.editPublishedAt !== edit.published_at;
  if (staleState && postedStep !== "0") await resetStaleEdit();
  const previous = staleState ? null : storedState;
  const postedId = form.get("request_id");
  const sameDraft = previous && previous.requestId === postedId ? previous : null;
  const state = sameDraft ?? emptyRegistrationState(isValidUuid(postedId) ? postedId : undefined);
  if (edit) state.editPublishedAt = edit.published_at;

  async function saveAndReturn() {
    if (!await storeRegistrationDraft(context, state)) {
      redirect(url + (url.includes("?") ? "&" : "?") + "draft_error=1");
    }
    redirect(url);
  }

  if (state.done) redirect(url);
  if (postedStep !== String(state.step) || (previous && !sameDraft && previous.step > 0)) {
    // A different tab or an expired draft must not replay a later step or
    // overwrite the current screen with values from an older form.
    const current = sameDraft ?? previous;
    if (current?.done) redirect(url);
    if (current) Object.assign(state, current);
    state.fieldErrors = {};
    state.error = current
      ? "این فرم در برگهٔ دیگری تغییر کرده. از همین مرحله ادامه بده."
      : "زمان این فرم تموم شده. لطفاً از مرحلهٔ اول دوباره شروع کن.";
    return saveAndReturn();
  }

  const { values, overflow } = readRegistrationValues(form, state.values);
  state.values = values;
  state.error = null;
  state.fieldErrors = {};

  if (intent === "back") {
    state.step = state.step === 2 ? 1 : 0;
    return saveAndReturn();
  }

  if (intent !== "submit" && state.step !== 2) {
    state.fieldErrors = { ...validateRegistrationStep(values, mode, state.step), ...overflow };
    if (!Object.keys(state.fieldErrors).length) state.step = state.step === 0 ? 1 : 2;
    return saveAndReturn();
  }

  const introErrors = validateRegistrationStep(values, mode, 0);
  const contactErrors = validateRegistrationStep(values, mode, 1);
  if (Object.keys(introErrors).length || Object.keys(contactErrors).length || Object.keys(overflow).length) {
    state.step = Object.keys(introErrors).length ? 0 : 1;
    state.fieldErrors = { ...introErrors, ...contactErrors, ...overflow };
    return saveAndReturn();
  }

  state.step = 2;
  if (form.get("confirmation") !== "yes") {
    state.fieldErrors.confirmation = "بعد از بررسی اطلاعات، تیک تأیید رو بزن.";
    return saveAndReturn();
  }
  if (!checkRateLimit("submit-business", user.id, 60_000, 8).ok) {
    state.error = errors["too-many"];
    return saveAndReturn();
  }

  let editQueued = false;
  let onlinePaymentBusinessId: string | null = null;
  try {
    const oldProfile = retryId ? await getOwnedBusinessDraft(supabase, user.id, retryId, mode) : null;
    const rawInput = buildRegistrationInput(values, mode, state.requestId, retryId, oldProfile?.image_url);
    const input: BusinessSubmissionInput | null = validateRegistration(rawInput);
    if (!input) {
      state.error = errors["invalid-input"];
    } else {
      if (edit) {
        delete input.business.image_url;
        if (edit.edit_review?.status === "rejected") input.business.image_url = edit.image_url ?? null;
        if (form.get("remove_photo") === "yes") input.business.image_url = null;
      }
      const photo = form.get("photo");
      if (photo instanceof File && photo.size > 0) {
        const uploaded = await uploadRegistrationPhoto(supabase, photo, user.id, state.requestId);
        if ("error" in uploaded) {
          state.fieldErrors.photo = uploaded.error;
          return saveAndReturn();
        }
        input.business.image_url = uploaded.url;
      }
      const result = editId && edit
        ? await submitOwnedBusinessEdit(supabase, input, editId, state.editPublishedAt)
        : await submitOwnedBusiness(supabase, input);
      if (result.is_new && isValidUuid(result.business_id)) {
        after(async () => { await drainTelegramOutbox(); });
      }
      editQueued = Boolean(editId);
      if (mode === "online_shop" && !editId && isValidUuid(result.business_id)) {
        onlinePaymentBusinessId = result.business_id;
        state.completedBusinessId = result.business_id;
      }
      state.values = {};
      state.fieldErrors = {};
      state.done = true;
    }
  } catch (error) {
    if (error instanceof OwnedBusinessError && error.code === "edit-stale") await resetStaleEdit();
    if (error instanceof OwnedBusinessError && error.code === "edit-pending") redirect(url);
    if (error instanceof OwnedBusinessError && error.code === "telegram-required") redirect(telegramConnectionPath(url));
    if (error instanceof OwnedBusinessError && error.code === "online-subcategory-required") state.step = 0;
    state.error = error instanceof OwnedBusinessError ? errors[error.code] : errors.unavailable;
  }
  if (editQueued) {
    await storeRegistrationDraft(context, null);
    redirect("/account#member-businesses");
  }
  if (onlinePaymentBusinessId) {
    await storeRegistrationDraft(context, state);
    redirect(`/account/online-shop-payment?business=${onlinePaymentBusinessId}`);
  }
  return saveAndReturn();
}
