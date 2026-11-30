import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildRegistrationInput, emptyRegistrationState, readRegistrationDraft,
  readRegistrationValues, registrationFormUrl, storeRegistrationDraft, validateRegistrationStep,
} from "../lib/registration-action";
import { validateRegistration } from "../lib/registration";
import { accountReturnPath } from "../lib/account-routing";

const { cookieValues } = vi.hoisted(() => ({ cookieValues: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => cookieValues.has(name) ? { name, value: cookieValues.get(name) } : undefined,
    has: (name: string) => cookieValues.has(name),
    set: (name: string, value: string, options: { maxAge: number }) => {
      if (options.maxAge === 0) cookieValues.delete(name);
      else cookieValues.set(name, value);
    },
  }),
}));

const owner = { mode: "physical", userId: "synthetic-owner", retryId: null } as const;
const taxonomyId = "febf04c0-b10b-4385-93a0-a6a3868e8d73";

describe("server-rendered registration", () => {
  beforeEach(() => {
    cookieValues.clear();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-secret-not-for-deployment");
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("stores private form values for the same signed-in owner and retry only", async () => {
    const state = emptyRegistrationState();
    state.step = 1;
    state.values = { name: "کافهٔ آزمایشی", city_id: "mashhad", category_id: taxonomyId };
    expect(await storeRegistrationDraft(owner, state)).toBe(true);
    expect([...cookieValues.values()].join("")).not.toContain(state.values.name);
    expect(await readRegistrationDraft(owner)).toEqual(state);
    expect(await readRegistrationDraft({ ...owner, userId: "someone-else" })).toBeNull();
    expect(await readRegistrationDraft({ ...owner, retryId: taxonomyId })).toBeNull();

    const [key, encrypted] = [...cookieValues.entries()][0];
    cookieValues.set(key, (encrypted[0] === "a" ? "b" : "a") + encrypted.slice(1));
    expect(await readRegistrationDraft(owner)).toBeNull();
  });

  it("isolates approved edits and their published baseline from other forms and profiles", async () => {
    const newListing = emptyRegistrationState();
    const draft = { ...emptyRegistrationState(), editPublishedAt: "2026-11-30T12:05:00Z" };
    const anotherId = "cbd59a5f-3e46-4cab-b5ba-eea1dcee52a2";
    const edit = { ...owner, editId: taxonomyId };
    await storeRegistrationDraft(owner, newListing);
    await storeRegistrationDraft(edit, draft);
    expect(await readRegistrationDraft(edit)).toEqual(draft);
    expect(await readRegistrationDraft(owner)).toEqual(newListing);
    expect(await readRegistrationDraft({ ...edit, userId: "another-owner" })).toBeNull();
    expect(await readRegistrationDraft({ ...edit, editId: anotherId })).toBeNull();
    const encryptedEdit = [...cookieValues.entries()].find(([key]) => key.includes(taxonomyId))!;
    cookieValues.set(encryptedEdit[0].replace(taxonomyId, anotherId), encryptedEdit[1]);
    expect(await readRegistrationDraft({ ...edit, editId: anotherId })).toBeNull();
    await storeRegistrationDraft(edit, null);
    expect(await readRegistrationDraft(edit)).toBeNull();
    expect(await readRegistrationDraft(owner)).toEqual(newListing);
  });

  it("preserves the approved target after account login for an online shop", () => {
    const path = registrationFormUrl("online_shop", "tehran", null, taxonomyId);
    expect(path).toBe("/register-online-shop?city=tehran&edit=" + taxonomyId);
    expect(accountReturnPath(new URL("/account?" + new URLSearchParams({ next: path }), "https://beeroon.example").searchParams.get("next"))).toBe(path);
  });

  it("retains earlier fields when posting contact fields and lets users clear choices on Back", () => {
    const form = new FormData();
    form.set("phone", "۰۹۱۲۰۰۰۰۰۰۰");
    form.set("shipping_methods_present", "yes");
    form.set("payment_methods_present", "yes");
    form.append("payment_methods", "gateway");
    const { values } = readRegistrationValues(form, { name: "کارگاه رنگ", shipping_methods: ["post"] });
    expect(values).toEqual({ name: "کارگاه رنگ", phone: "۰۹۱۲۰۰۰۰۰۰۰", shipping_methods: [], payment_methods: ["gateway"] });
    expect(validateRegistrationStep(values, "online_shop", 1)).toMatchObject({
      website_url: expect.any(String),
      shipping_methods: expect.any(String),
    });
  });

  it("passes the same validated registration payload through for the final submission", () => {
    const state = emptyRegistrationState();
    const values = {
      name: "کافهٔ آزمایشی", category_id: taxonomyId, city_id: "mashhad",
      phone: "۰۵۱۲۳۴۵۶۷۸۹", address: "خیابان نمونه، پلاک یک",
      social_instagram: "@qa_store",
    };
    expect(validateRegistrationStep(values, "physical", 0)).toEqual({});
    expect(validateRegistrationStep(values, "physical", 1)).toEqual({});
    expect(validateRegistration(buildRegistrationInput(values, "physical", state.requestId, null))).toMatchObject({
      requestId: state.requestId,
      business: { phone: "05123456789", social_links: { instagram: "@qa_store" } },
    });
  });

  it("keeps selected and typed offerings across steps and lets an owner clear the list", () => {
    const form = new FormData();
    form.set("offerings_present", "yes");
    form.append("offerings", "لباس دخترانه");
    form.set("offering_extra", "کفش بچگانه، لباس دخترانه\nشلوار سوارکاری");
    const earlier = {
      name: "فروشگاه آزمایشی", category_id: taxonomyId, city_id: "mashhad",
      phone: "۰۵۱۲۳۴۵۶۷۸۹", address: "خیابان نمونه، پلاک یک",
    };
    const { values, overflow } = readRegistrationValues(form, earlier);
    expect(overflow).toEqual({});
    const offerings = ["لباس دخترانه", "کفش بچگانه", "شلوار سوارکاری"];
    expect(values.offerings).toEqual(offerings);
    expect(readRegistrationValues(new FormData(), values).values.offerings).toEqual(offerings);
    expect(validateRegistration(buildRegistrationInput(values, "physical", emptyRegistrationState().requestId, null))?.business.offerings).toEqual(offerings);

    form.delete("offerings");
    form.delete("offering_extra");
    expect(readRegistrationValues(form, values).values.offerings).toEqual([]);
    form.set("offering_extra", "الف".repeat(61));
    expect(readRegistrationValues(form, values).overflow.offerings).toEqual(expect.any(String));
  });
});
