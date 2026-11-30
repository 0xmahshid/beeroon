"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { accountUrl } from "@/lib/account-routing";
import { GO2VIRAL_CONSULTATION_PATH } from "@/lib/go2viral";
import { parseConsultationForm, saveGo2ViralConsultation } from "@/lib/go2viral.server";
import { createSupabaseServerClient, hasSupabaseConfiguration } from "@/lib/supabase-server";
import { drainTelegramOutbox } from "@/lib/telegram-outbox.server";

export async function submitGo2ViralConsultation(form: FormData) {
  const path = GO2VIRAL_CONSULTATION_PATH;
  if (!hasSupabaseConfiguration()) redirect(`${path}?status=unavailable#consultation`);
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(accountUrl("login", path));

  const input = parseConsultationForm(form);
  if (!input) redirect(`${path}?status=invalid#consultation`);

  const result = await saveGo2ViralConsultation(user.id, input).catch(() => ({ status: "unavailable" as const }));
  if (result.status !== "saved") redirect(`${path}?status=${result.status}#consultation`);

  if (result.isNew) after(async () => { await drainTelegramOutbox(); });
  revalidatePath(path);
  redirect(`${path}?status=saved#consultation-history`);
}
