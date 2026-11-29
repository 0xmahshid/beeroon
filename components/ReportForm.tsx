"use client";

import { useState } from "react";

const REASONS: { key: string; label: string }[] = [
  { key: "wrong_phone", label: "شماره تماس اشتباه است" },
  { key: "wrong_address", label: "نشانی اشتباه است" },
  { key: "closed", label: "کسب‌وکار دیگر فعال نیست" },
  { key: "wrong_category", label: "دسته‌بندی درست نیست" },
  { key: "other", label: "دلیل دیگر" },
];

export default function ReportForm({ businessId }: { businessId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string>("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) {
      setStatus("error");
      setErrorMsg("یک دلیل را انتخاب کن.");
      return;
    }
    setStatus("loading");
    setErrorMsg("");
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId,
          reason,
          note: note.trim() || undefined,
          page_source: typeof window !== "undefined" ? window.location.pathname : undefined,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const message = data?.error === "rate_limited"
          ? "تعداد گزارش‌ها زیاد است. کمی بعد دوباره امتحان کن."
          : data?.error || "گزارش ثبت نشد. دوباره تلاش کن.";
        throw new Error(message);
      }
      setStatus("success");
      setReason("");
      setNote("");
    } catch (err) {
      setStatus("error");
      setErrorMsg(err instanceof Error ? err.message : "گزارش ثبت نشد. دوباره تلاش کن.");
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="directory-button"
      >
        اطلاعات این کسب‌وکار اشتباه است؟ گزارش بده
      </button>
    );
  }

  return (
    <form onSubmit={onSubmit} className="directory-report">
      <div className="flex items-center justify-between">
        <h3>گزارش اشتباه در اطلاعات</h3>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setStatus("idle");
            setErrorMsg("");
          }}
          className="directory-button"
        >
          بستن
        </button>
      </div>

      {status === "success" ? (
        <div className="directory-report-result" role="status">
          گزارشت ثبت شد. تیم بیرون آن را بررسی می‌کند.
        </div>
      ) : (
        <div>
          <fieldset>
            <legend>دلیل گزارش</legend>
            <div className="directory-checks">
              {REASONS.map((item) => (
                <label key={item.key}>
                  <input type="radio" name="report_reason" value={item.key} checked={reason === item.key} onChange={() => setReason(item.key)} required />
                  {item.label}
                </label>
              ))}
            </div>
          </fieldset>

          <label className="directory-report-note">
            توضیح بیشتر (اختیاری)
            <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} rows={3} placeholder="ایراد رو توضیح بده…" />
          </label>

          {status === "error" && errorMsg && <p className="directory-report-result" role="alert">{errorMsg}</p>}

          <button type="submit" disabled={status === "loading"} className="directory-button directory-primary">
            {status === "loading" ? "در حال ثبت…" : "ثبت گزارش"}
          </button>
        </div>
      )}
    </form>
  );
}
