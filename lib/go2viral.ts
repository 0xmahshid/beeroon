export const GO2VIRAL_CONSULTATION_PATH = "/account/advertising";
export const GO2VIRAL_CONSULTATION_TITLE = "تبلیغات کسب و کار شما";

export const go2viralPackageGroups = [
  {
    title: "تولید محتوا و مدیریت پیج",
    source: "https://go2viral.ir/#packages",
    packages: [
      {
        id: "frame", name: "قاب", price: "۲۵ میلیون تومان در ماه",
        detail: "۶ ریلز و ۳۰ استوری اختصاصی، فیلم‌برداری با موبایل و مدیریت یک پیج",
      },
      {
        id: "motion", name: "حرکت", price: "۳۵ میلیون تومان در ماه",
        detail: "۸ ریلز، ۴۰ استوری، ۲ موشن‌گرافیک، فیلم‌برداری با موبایل، مدیریت یک پیج و سئوی اینستاگرام",
      },
      {
        id: "peak", name: "اوج", price: "۵۰ میلیون تومان در ماه",
        detail: "۱۲ ریلز، ۶۰ استوری، ۴ موشن‌گرافیک، فیلم‌برداری سینمایی، سئوی حرفه‌ای اینستاگرام، مدیریت یک پیج و هدیهٔ سایت معرفی",
      },
    ],
  },
  {
    title: "طراحی سایت",
    source: "https://go2viral.ir/#website-packages",
    packages: [
      {
        id: "business-website", name: "سایت غیر فروشگاهی", price: "۵۰ میلیون تومان برای پروژه",
        detail: "تا ۸ صفحه برای معرفی کسب‌وکار، پنل مدیریت و ۳۰ روز پشتیبانی فنی",
      },
      {
        id: "ecommerce-website", name: "سایت فروشگاهی", price: "از ۶۰ میلیون تومان برای پروژه",
        detail: "مدیریت محصول، موجودی و سفارش، ورود ۳۰ محصول اولیه و ۳۰ روز پشتیبانی فنی",
      },
    ],
  },
  {
    title: "سئو و جئو",
    source: "https://go2viral.ir/#seo-packages",
    packages: [
      {
        id: "seo-standard", name: "سئو معمولی", price: "۱۵ میلیون تومان در ماه",
        detail: "۴ محتوای تازه و بهینه‌سازی حداکثر ۵ صفحه در ماه",
      },
      {
        id: "seo-professional", name: "سئو حرفه‌ای", price: "۲۵ میلیون تومان در ماه",
        detail: "۸ محتوای تازه و بهینه‌سازی حداکثر ۱۰ صفحه در ماه، همراه با تحلیل رقبا",
      },
      {
        id: "seo-geo", name: "سئو و جئو رقابتی", price: "۳۵ میلیون تومان در ماه",
        detail: "۱۲ محتوای تازه، بهینه‌سازی حداکثر ۱۵ صفحه و پایش جست‌وجو در ابزارهای هوش مصنوعی",
      },
    ],
  },
] as const;

export function getGo2ViralPackage(id: string) {
  return go2viralPackageGroups.flatMap(({ packages }) => [...packages]).find((item) => item.id === id);
}
