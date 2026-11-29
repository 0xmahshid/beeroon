"use client";

import { useEffect, useState } from "react";

const endpoint = "/api/account/telegram-link";

export default function TelegramAccountLink() {
  const [linked, setLinked] = useState<boolean | null>(null);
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
        if (data.linked) setUrl("");
      } catch {
        // Linking is optional. Review notices stay in the account.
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
  }, []);

  async function update(method: "POST" | "DELETE") {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch(endpoint, { method, cache: "no-store" });
      if (!response.ok) throw new Error("unavailable");
      const data = await response.json();
      if (method === "POST") {
        if (typeof data.url !== "string") throw new Error("unavailable");
        setUrl(data.url);
      }
      else {
        setLinked(false);
        setUrl("");
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (linked === null) return null;
  return (
    <section className="rounded-3xl border border-current/10 p-5" aria-labelledby="telegram-link-title">
      <h2 id="telegram-link-title" className="text-lg font-black">اعلان در تلگرام</h2>
      <p className="mt-2 text-sm leading-7">
        {linked ? "تلگرام وصل است. اگر درخواستت نیاز به اصلاح داشته باشد، ربات بیرون هم خبرت می‌کند." :
          "اگه خواستی، راهنمای اصلاح درخواستت رو در تلگرام هم بگیر."}
      </p>
      {url ? (
        <>
          <a href={url} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 items-center rounded-full border border-current/20 px-4 font-bold">باز کردن ربات بیرون</a>
          <p className="mt-2 text-xs leading-6">در تلگرام «شروع» را بزن. لینک تا ده دقیقه معتبر است.</p>
          <button type="button" onClick={() => void update("POST")} disabled={busy} className="mt-1 min-h-11 underline">
            ساخت لینک تازه
          </button>
        </>
      ) : (
        <button type="button" onClick={() => void update(linked ? "DELETE" : "POST")} disabled={busy}
          className="mt-3 min-h-11 rounded-full border border-current/20 px-4 font-bold disabled:opacity-60">
          {busy ? "کمی صبر کن…" : linked ? "قطع اتصال تلگرام" : "وصل کردن تلگرام"}
        </button>
      )}
      {error && <p role="alert" className="mt-3 text-sm">ارتباط برقرار نشد. یه بار دیگه امتحان کن.</p>}
    </section>
  );
}
