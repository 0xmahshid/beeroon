import type { SupabaseClient } from "@supabase/supabase-js";
import { getGo2ViralPackage } from "@/lib/go2viral";
import { BUSINESS_ID_PATTERN } from "@/lib/owned-business";
import { iranianMobile } from "@/lib/phone-auth";
import { createSupabaseServiceClient } from "@/lib/supabase-service";

export type ConsultationStatus = "pending" | "contacted" | "cancelled";

type Consultation = {
  id: string;
  business_name: string;
  package_name: string | null;
  status: ConsultationStatus;
  created_at: string;
};

type ConsultationInput = {
  businessId: string;
  requestId: string;
  contactName: string;
  contactPhone: string;
  selectedPackage: NonNullable<ReturnType<typeof getGo2ViralPackage>> | null;
  notes: string | null;
};

export function parseConsultationForm(form: FormData): ConsultationInput | null {
  const phrase = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const businessId = phrase("business");
  const requestId = phrase("request_id");
  const contactName = phrase("contact_name");
  const contactPhone = iranianMobile(form.get("contact_phone"));
  const packageId = form.get("package");
  const notes = form.get("notes");
  if (form.get("consent") !== "yes" || !BUSINESS_ID_PATTERN.test(businessId) || !BUSINESS_ID_PATTERN.test(requestId)
    || !contactPhone || contactName.length < 2 || contactName.length > 100 || /[\u0000-\u001f\u007f]/u.test(contactName)
    || (packageId !== null && (typeof packageId !== "string" || packageId.length > 40))
    || (notes !== null && (typeof notes !== "string" || notes.length > 1000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(notes)))) return null;

  const selectedPackage = packageId ? getGo2ViralPackage(packageId) : null;
  if (packageId && !selectedPackage) return null;
  return { businessId, requestId, contactName, contactPhone, selectedPackage: selectedPackage ?? null, notes: notes?.trim() || null };
}

export async function listGo2ViralConsultations(supabase: SupabaseClient, ownerId: string): Promise<Consultation[]> {
  const { data, error } = await supabase.from("go2viral_consultations")
    .select("id,business_name,package_name,status,created_at")
    .eq("owner_id", ownerId).order("created_at", { ascending: false }).order("id", { ascending: false });
  if (error) throw new Error("consultations-unavailable");
  return data ?? [];
}

export async function saveGo2ViralConsultation(ownerId: string, input: ConsultationInput) {
  const service = createSupabaseServiceClient();
  if (!service) return { status: "unavailable" as const };
  const { data, error } = await service.rpc("submit_go2viral_consultation", {
    p_owner_id: ownerId,
    p_business_id: input.businessId,
    p_request_id: input.requestId,
    p_contact_name: input.contactName,
    p_contact_phone: input.contactPhone,
    p_package_id: input.selectedPackage?.id ?? null,
    p_package_name: input.selectedPackage?.name ?? null,
    p_notes: input.notes,
  }).single<{ consultation_id: string; is_new: boolean }>();
  if (data) return { status: "saved" as const, isNew: data.is_new };
  if (error?.message === "not-owned") return { status: "not-owned" as const };
  if (error?.message === "rate-limited") return { status: "rate-limited" as const };
  if (error?.code === "22023" || error?.code === "22P02") return { status: "invalid" as const };
  return { status: "unavailable" as const };
}
