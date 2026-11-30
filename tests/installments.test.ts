import { describe, expect, it } from "vitest";
import { extractInstallmentSearch, installmentLabels, matchesInstallments } from "../lib/installments";
import { parseFiltersFromUrl } from "../lib/search-filters";
import { buildRegistrationInput, readRegistrationValues } from "../lib/registration-action";
import { validateRegistration } from "../lib/registration";

const requestId = "ed44a765-d043-4afd-bdb7-5562dd03bb0a";
const business = {
  name: "فروشگاه لباس کودک", city_id: "mashhad", category_id: "67f2b80f-e14c-4c8f-a656-a4c801961f81",
  address: "مشهد، احمدآباد", phone: "۰۵۱ ۳۸۴۰۰۰۰۰",
};

describe("installment discovery and declarations", () => {
  it("keeps the shopping intent when a Persian provider or method is in the search text", () => {
    expect(extractInstallmentSearch("لباس بچگانه با دیجی‌پی")).toEqual({ term: "لباس بچگانه", filter: "digipay" });
    expect(extractInstallmentSearch("فروش اقساطی")).toEqual({ term: "", filter: "any" });
    expect(extractInstallmentSearch("خرید قسطی با اعتبار اسنپ‌پی")).toEqual({ term: "", filter: "snapppay" });
    expect(extractInstallmentSearch("اسم یه کافه")).toEqual({ term: "اسم یه کافه" });
  });

  it("matches only declared methods and recognizes known URL filters", () => {
    expect(matchesInstallments(undefined, "any")).toBe(false);
    expect(matchesInstallments(["digipay"], "any")).toBe(true);
    expect(matchesInstallments(["digipay"], "snapppay")).toBe(false);
    expect(installmentLabels(["snapppay", "bad", "snapppay"])).toEqual(["اعتبار اسنپ‌پی"]);
    expect(parseFiltersFromUrl(new URLSearchParams("installment=direct")).installment).toBe("direct");
    expect(parseFiltersFromUrl(new URLSearchParams("installment=other")).installment).toBeUndefined();
  });

  it("retains checkbox state until an explicitly empty choice is submitted", () => {
    const initial = { installment_methods: ["digipay"] };
    expect(readRegistrationValues(new FormData(), initial).values).toEqual(initial);
    const step = new FormData();
    step.set("installment_methods_present", "yes");
    const { values } = readRegistrationValues(step, initial);
    expect(buildRegistrationInput(values, "physical", requestId, null).business.installment_methods).toEqual([]);
  });

  it("preserves valid selections and rejects unknown methods in submission JSON", () => {
    const valid = validateRegistration({ business: { ...business, installment_methods: ["digipay", "direct"] }, requestId });
    expect(valid?.business.installment_methods).toEqual(["direct", "digipay"]);
    expect(validateRegistration({ business: { ...business, installment_methods: ["other"] }, requestId })).toBeNull();
    expect(validateRegistration({ business, requestId })?.business.installment_methods).toBeUndefined();
  });
});
