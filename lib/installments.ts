import { normalizeSearch } from "./persian";
import type { InstallmentMethod } from "./types";

export const INSTALLMENT_OPTIONS = [
  ["direct", "اقساط مستقیم"],
  ["digipay", "دیجی‌پی"],
  ["snapppay", "اعتبار اسنپ‌پی"],
] as const satisfies readonly (readonly [InstallmentMethod, string])[];

export type InstallmentFilter = InstallmentMethod | "any";

export function isInstallmentMethod(value: unknown): value is InstallmentMethod {
  return INSTALLMENT_OPTIONS.some(([key]) => key === value);
}

export function installmentLabels(methods: readonly string[] | null | undefined) {
  return INSTALLMENT_OPTIONS.filter(([key]) => methods?.includes(key)).map(([, label]) => label);
}

export function matchesInstallments(methods: readonly string[] | null | undefined, filter: InstallmentFilter) {
  return filter === "any" ? methods?.some(isInstallmentMethod) === true : methods?.includes(filter) === true;
}

const methodTerms = [
  ["digipay", /(?:^|\s)(?:دیجی\s*پی|digi\s*pay)(?=\s|$)/g],
  ["snapppay", /(?:^|\s)(?:اسنپ\s*پی|snap{1,2}\s*pay)(?=\s|$)/g],
  ["direct", /(?:^|\s)(?:اقساط مستقیم|قسطی مستقیم)(?=\s|$)/g],
] as const;
const installmentsTerm = /(?:^|\s)(?:فروش قسطی|خرید قسطی|پرداخت اقساطی|فروش اقساطی|خرید اقساطی|قسطی|اقساطی|اقساط)(?=\s|$)/g;

export function extractInstallmentSearch(query: string): { term: string; filter?: InstallmentFilter } {
  let term = normalizeSearch(query);
  const methods = new Set<InstallmentMethod>();
  for (const [method, pattern] of methodTerms) {
    term = term.replace(pattern, () => {
      methods.add(method);
      return " ";
    });
  }
  const withoutInstallments = term.replace(installmentsTerm, " ");
  if (!methods.size && withoutInstallments === term) return { term: query };
  const words = withoutInstallments.trim().split(/\s+/).filter(word => !["با", "یا", "اعتبار", "پرداخت"].includes(word));
  return { term: words.join(" "), filter: methods.size === 1 ? [...methods][0] : "any" };
}
