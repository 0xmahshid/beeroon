import { normalizeSearch } from "./persian";

export type SearchIntent = {
  name: string;
  keywords: string[];
  categorySlugs?: string[];
  subcategorySlugs?: string[];
};

const intents: SearchIntent[] = [
  { name: "لباس بچگانه", keywords: ["لباس بچگانه", "لباس بچه", "لباس کودک", "لباس کودکان", "لباس نوزاد", "لباس نوزادی", "لباس دختر بچه", "لباس پسر بچه"], subcategorySlugs: ["kids-clothing"] },
  { name: "سیسمونی", keywords: ["سیسمونی", "لوازم نوزاد", "وسایل نوزاد", "فروشگاه کودک", "فروشگاه نوزاد"], subcategorySlugs: ["baby-store", "online-baby-store"] },
  { name: "فروشگاه آنلاین", keywords: ["فروشگاه انلاین", "فروشگاه اینترنتی", "انلاین شاپ"], categorySlugs: ["online-shops"] },
  { name: "تعمیر موبایل", keywords: ["تعمیر موبایل", "تعمیرات موبایل", "تعمیر موبایلکار", "تعمیرکار موبایل", "تعمیر ایفون", "تعویض صفحه موبایل", "تعمیر ال سی دی موبایل"], subcategorySlugs: ["mobile-repair"] },
  { name: "کافه", keywords: ["کافه", "کافی شاپ", "قهوه خانه", "قهوه"], subcategorySlugs: ["cafe"] },
  { name: "رستوران", keywords: ["رستوران"], subcategorySlugs: ["restaurant", "international-food", "traditional-food"] },
  { name: "فست‌فود", keywords: ["فست فود", "ساندویچ"], subcategorySlugs: ["fast-food", "sandwich"] },
  { name: "غذا و نوشیدنی", keywords: ["غذا و نوشیدنی", "غذا"], categorySlugs: ["food"] },
  { name: "گل‌فروشی", keywords: ["گل فروشی", "دسته گل", "گل"], subcategorySlugs: ["flower-shop"] },
  { name: "دندان‌پزشکی", keywords: ["دندان پزشک", "دندان پزشکی", "دکتر دندان"], subcategorySlugs: ["dentistry"] },
  { name: "آموزش زبان", keywords: ["کلاس زبان", "اموزش زبان", "معلم زبان", "زبان انگلیسی"], subcategorySlugs: ["language"] },
  { name: "آرایشگاه", keywords: ["ارایشگاه", "پیرایشگاه", "سالن زیبایی", "کوتاهی مو"], subcategorySlugs: ["womens-salon", "mens-salon"] },
  { name: "مکانیکی", keywords: ["تعمیر خودرو", "تعمیر ماشین", "مکانیکی", "مکانیک"], subcategorySlugs: ["car-repair", "mobile-mechanic"] },
  { name: "لوازم خانگی", keywords: ["یخچال", "لباسشویی", "لوازم خانه", "لوازم خانگی"], subcategorySlugs: ["home-appliances"] },
  { name: "سوارکاری", keywords: ["اسب سواری", "سوارکاری", "باشگاه اسب سواری"], subcategorySlugs: ["equestrian"] },
  { name: "لوازم سوارکاری", keywords: ["لوازم اسب", "شلوار اسب", "شلوار اسب سواری", "شلوار سوارکاری", "تجهیزات سوارکاری", "زین اسب", "پوشاک سوارکاری"], subcategorySlugs: ["sports-store"] },
];

const wordAliases = new Map<string, string>([
  ["پوشاک", "لباس"],
  ["مغازه", "فروشگاه"],
  ["بچگونه", "بچگانه"], ["بچگنه", "بچگانه"], ["بچگانهه", "بچگانه"], ["بچه گانه", "بچگانه"], ["بچه گونه", "بچگانه"], ["بچهگانه", "بچگانه"],
  ["گوشی", "موبایل"], ["موبایلل", "موبایل"],
  ["دندان پزشک", "دندانپزشک"], ["دندان پزشکی", "دندانپزشک"], ["دندانپزشکی", "دندانپزشک"], ["دندون پزشک", "دندانپزشک"], ["دندونپزشک", "دندانپزشک"], ["دندون پزشکی", "دندانپزشک"],
  ["گل فروشی", "گلفروشی"],
  ["فست فود", "فستفود"],
  ["اسب سواری", "اسبسواری"],
  ["کافی شاپ", "کافیشاپ"],
  ["قهوه خانه", "قهوهخانه"],
  ["انلاین شاپ", "انلاینشاپ"],
  ["ارایشگا", "ارایشگاه"],
]);

const fillerWords = new Set([
  "یه", "یک", "دنبال", "خرید", "در", "تو", "توی", "من", "نزدیک", "اطراف",
  "بگرد", "پیدا", "کن", "میخوام", "می", "خوام", "برم", "داری", "کجاست", "ها", "های",
]);

function searchWords(value: string) {
  const normalized = normalizeSearch(value).split(" ").filter((word) => /[\p{L}\p{N}]/u.test(word));
  const words: string[] = [];
  for (let i = 0; i < normalized.length; i++) {
    const pair = wordAliases.get(normalized[i] + " " + normalized[i + 1]);
    if (pair) {
      words.push(pair);
      i++;
      continue;
    }
    words.push(wordAliases.get(normalized[i]) ?? normalized[i]);
  }
  return words;
}

type PreparedIntent = { intent: SearchIntent; remaining: string[] };
type SearchPreparation = {
  words: string[];
  phrase: string;
  intents: PreparedIntent[];
};

const intentPhrases = intents.flatMap((intent) => intent.keywords.map((value) => ({
  intent, words: searchWords(value).filter((word) => !fillerWords.has(word)),
})));

export function prepareBusinessSearch(query: string): SearchPreparation {
  const allWords = searchWords(query);
  const meaningful = allWords.filter((word) => word.length >= 2 && !fillerWords.has(word));
  const words = meaningful.length ? meaningful : allWords.filter((word) => word.length >= 2);
  const found: PreparedIntent[] = [];
  for (const { intent, words: phrase } of intentPhrases) {
    if (!phrase.length || phrase.length > words.length) continue;
    const start = words.findIndex((word, index) =>
      word === phrase[0] && phrase.every((part, offset) => words[index + offset] === part),
    );
    if (start !== -1) {
      const remaining = words.filter((word, index) => word !== "فروشگاه" && (index < start || index >= start + phrase.length));
      found.push({ intent, remaining });
    }
  }
  return { words, phrase: allWords.join(" "), intents: found.sort((a, b) => a.remaining.length - b.remaining.length) };
}

type ListingDetails = {
  name: string;
  category?: { name: string; slug: string };
  subcategory?: { name: string; slug: string };
  locality?: string;
  terms?: string[] | null;
  address?: string | null;
  summary?: string | null;
};

export type BusinessSearchMatch = { tier: number; intent?: SearchIntent };

export function matchBusinessSearch(search: SearchPreparation, item: ListingDetails, allowTypo = false): BusinessSearchMatch | null {
  if (!search.words.length) return null;
  const name = searchWords(item.name);
  if (name.join(" ") === search.phrase) return { tier: 5 };

  const whole = new Set(name);
  if (search.words.every((word) => whole.has(word))) return { tier: 4 };

  const tags = (item.terms ?? []).flatMap(searchWords);
  const summary = searchWords(item.summary ?? "");
  const description = new Set([...name, ...tags, ...summary]);
  const place = searchWords([item.address, item.locality].filter(Boolean).join(" "));
  const locationAndDetails = new Set([...description, ...place]);

  for (const { intent, remaining } of search.intents) {
    if (!remaining.every((word) => locationAndDetails.has(word))) continue;
    if (item.subcategory && intent.subcategorySlugs?.includes(item.subcategory.slug)) return { tier: 4, intent };
    if (item.category && intent.categorySlugs?.includes(item.category.slug)) return { tier: 3, intent };
  }
  const labels = [item.category?.name, item.subcategory?.name].flatMap((value) => searchWords(value ?? ""));
  const primary = new Set([...description, ...labels]);
  if (search.words.every((word) => primary.has(word))) return { tier: 3 };
  const all = new Set([...primary, ...place]);
  if (search.words.every((word) => all.has(word))) return { tier: 2 };

  // Fall back to one misspelling in a name or specialty. A short word alone is too ambiguous.
  if (!allowTypo) return null;
  const missing = search.words.filter((word) => !all.has(word));
  if (missing.length !== 1) return null;
  const [unmatched] = missing;
  const minimumLength = search.words.length > 1 ? 4 : 5;
  if ([...name, ...tags, ...labels].some((word) =>
    Math.max(word.length, unmatched.length) >= minimumLength && oneEditApart(word, unmatched),
  )) return { tier: 1 };
  return null;
}

function oneEditApart(a: string, b: string) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) [a, b] = [b, a];
  let index = 0;
  while (index < a.length && a[index] === b[index]) index++;
  if (a.length !== b.length) return a.slice(index) === b.slice(index + 1);
  return a.slice(index + 1) === b.slice(index + 1) ||
    (a[index] === b[index + 1] && a[index + 1] === b[index] && a.slice(index + 2) === b.slice(index + 2));
}
