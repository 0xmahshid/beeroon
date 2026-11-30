"use client";

import { useEffect, useId, useState } from "react";

const endpoint = "/api/account/telegram-link";

export default function TelegramAccountLink({ context = "account", initialLinked, continueHref }: {
  context?: "account" | "pin" | "business";
  initialLinked?: boolean;
  continueHref?: string;
}) {
  const heading = useId();
  const [linked, setLinked] = useState<boolean | null>(initialLinked ?? null);
  const [required, setRequired] = useState(context === "business");
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        if (!response.ok || controller.signal.aborted) return;
        const data = await response.json();
        if (controller.signal.aborted) return;
        setLinked(data.linked === true);
        setRequired(context === "business" || data.required === true);
        if (data.linked) setUrl("");
      } catch {
        // Keep the last known status while the browser is offline.
      }
    }
    void refresh();
    function onVisibility() {
      if (document.visibilityState === "visible") void refresh();
    }
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [context]);

  async function update(method: "POST" | "DELETE") {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch(endpoint, { method, cache: "no-store" });
      const data = await response.json();
      if (data.error === "telegram-required") {
        setRequired(true);
        return;
      }
      if (!response.ok) throw new Error("unavailable");
      if (method === "POST") {
        if (typeof data.url !== "string") throw new Error("unavailable");
        setUrl(data.url);
      } else {
        setLinked(false);
        setUrl("");
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (linked === null && !required) return null;
  return (
    <section className="rounded-3xl border border-current/10 p-5" aria-labelledby={heading}>
      <h2 id={heading} className="text-lg font-black">ربات تلگرام بیرون</h2>
      <p className="mt-2 text-sm leading-7">
        {required
          ? (linked ? "ربات وصله. نتیجهٔ بررسی و خبرهای کسب‌وکارت رو در گفت‌وگوی خصوصی با ربات می‌گیری." : "برای ثبت و مدیریت کسب‌وکار، ربات رو به همین حساب وصل کن تا خبرهای بررسی، انتشار و گزارش‌های کسب‌وکارت بهت برسه.")
          : context === "pin"
          ? (linked ? "تلگرام وصله. ربات بیرون نتیجهٔ بررسی واریز رو هم برات می‌فرسته." : "اگه خواستی، نتیجهٔ بررسی واریز رو در تلگرام هم بگیر.")
          : (linked ? "تلگرام وصله. وقتی کسب‌وکارت تأیید و منتشر بشه یا نیاز به اصلاح داشته باشه، ربات بیرون خبر می‌ده." : "اگه خواستی، خبر تأیید و انتشار یا پیام اصلاح رو در تلگرام هم بگیر.")}
      </p>
      {url ? (
        <>
          <a href={url} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 items-center rounded-full border border-current/20 px-4 font-bold">باز کردن ربات بیرون</a>
          <p className="mt-2 text-xs leading-6">در ربات «شروع» رو بزن و به همین صفحه برگرد. لینک تا ده دقیقه فعاله.</p>
          <button type="button" onClick={() => void update("POST")} disabled={busy} className="mt-1 min-h-11 underline">
            ساخت لینک تازه
          </button>
        </>
      ) : linked && continueHref ? (
        <a href={continueHref} className="member-primary mt-3 inline-flex">ادامه</a>
      ) : (!linked || !required) && (
        <button type="button" onClick={() => void update(linked ? "DELETE" : "POST")} disabled={busy}
          className="mt-3 min-h-11 rounded-full border border-current/20 px-4 font-bold disabled:opacity-60 no-js-hidden">
          {busy ? "کمی صبر کن…" : linked ? "قطع اتصال تلگرام" : "وصل کردن ربات"}
        </button>
      )}
      {error && <p role="alert" className="mt-3 text-sm">ارتباط برقرار نشد. یه بار دیگه امتحان کن.</p>}
    </section>
  );
}
