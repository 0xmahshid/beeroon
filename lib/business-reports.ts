export const businessReportReasons = {
  wrong_phone: "شماره تماس اشتباه است",
  wrong_address: "نشانی اشتباه است",
  closed: "کسب‌وکار دیگر فعال نیست",
  wrong_category: "دسته‌بندی درست نیست",
  wrong_offering: "کالا یا خدمت درج‌شده ارائه نمی‌شود",
  other: "دلیل دیگر",
} as const;

export function isBusinessReportReason(value: unknown): value is keyof typeof businessReportReasons {
  return typeof value === "string" && Object.hasOwn(businessReportReasons, value);
}
