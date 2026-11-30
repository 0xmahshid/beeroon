"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { accountReturnPath } from "@/lib/account-routing";
import { iranianMobile, phoneAuthPin } from "@/lib/phone-auth";

const endpoint = "/api/account/phone-auth";

async function request(action: "start" | "verify", input: object) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(endpoint + "?action=" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify(input),
      signal: controller.signal,
    });
    return await response.json() as { status?: string; next?: string; expiresIn?: number; retryAfter?: number };
  } finally {
    clearTimeout(timeout);
  }
}

export default function PhoneSignIn({ next }: { next: string }) {
  const [mobile, setMobile] = useState("");
  const [pin, setPin] = useState("");
  const [expiresAt, setExpiresAt] = useState(0);
  const [retryAt, setRetryAt] = useState(0);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const cooldown = Math.max(0, Math.ceil((retryAt - now) / 1000));

  useEffect(() => {
    if (!expiresAt) return;
    input.current?.focus();
    const timeout = setTimeout(() => {
      setExpiresAt(0);
      setPin("");
      setFeedback("زمان کد تمام شد. دوباره کد بگیر.");
    }, Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timeout);
  }, [expiresAt]);

  useEffect(() => {
    if (retryAt <= Date.now()) return;
    const interval = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= retryAt) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [retryAt]);

  function waitBeforeResend(seconds: number) {
    const current = Date.now();
    setNow(current);
    setRetryAt(current + seconds * 1000);
  }

  async function send() {
    const number = iranianMobile(mobile);
    if (!number) {
      setFeedback("شمارهٔ موبایل ایران رو درست وارد کن.");
      return;
    }
    setBusy(true);
    setFeedback("");
    try {
      const result = await request("start", { mobile: number });
      if (result.status === "sent" && typeof result.expiresIn === "number" && typeof result.retryAfter === "number") {
        setMobile(number);
        setPin("");
        setExpiresAt(Date.now() + result.expiresIn * 1000);
        waitBeforeResend(result.retryAfter);
        return;
      }
      if (result.status === "too-many") {
        if (result.retryAfter && result.retryAfter <= 60) {
          waitBeforeResend(result.retryAfter);
          setFeedback("برای کد تازه کمی صبر کن.");
        } else {
          setFeedback("درخواست‌های زیادی ثبت شده. بعداً دوباره امتحان کن.");
        }
        return;
      }
      setFeedback("ارسال پیامک فعلاً انجام نشد. بعداً امتحان کن.");
    } catch {
      setFeedback("ارتباط برقرار نشد. دوباره امتحان کن.");
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    const code = phoneAuthPin(pin);
    if (!code) {
      setFeedback("کد ۶ رقمی پیامک رو کامل وارد کن.");
      return;
    }
    setBusy(true);
    setFeedback("");
    try {
      const result = await request("verify", { mobile, pin: code, next });
      if (result.status === "signed-in") {
        window.location.assign(accountReturnPath(result.next));
      } else if (result.status === "expired") {
        setExpiresAt(0);
        setPin("");
        setFeedback("این کد دیگه معتبر نیست. کد تازه بگیر.");
      } else {
        setFeedback(result.status === "incorrect" ? "کد درست نیست. پیامک رو دوباره بررسی کن." : "ورود کامل نشد. دوباره امتحان کن.");
      }
    } catch {
      setFeedback("ارتباط برقرار نشد. دوباره امتحان کن.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (expiresAt) void verify();
    else if (!cooldown) void send();
  }

  return (
    <form method="post" onSubmit={submit} className="member-fields" aria-label="ورود با موبایل">
      {expiresAt ? (
        <>
          <p>کد ۶ رقمی که به <bdi>{mobile.slice(0, 4)}•••{mobile.slice(-4)}</bdi> پیامک شده رو وارد کن.</p>
          <label>کد پیامک
            <input ref={input} type="text" value={pin} onChange={(event) => setPin(event.currentTarget.value)}
              inputMode="numeric" autoComplete="one-time-code" maxLength={6} dir="ltr" required />
          </label>
        </>
      ) : (
        <label>شمارهٔ موبایل
          <input type="tel" value={mobile} onChange={(event) => setMobile(event.currentTarget.value)}
            autoComplete="tel-national" maxLength={32} dir="ltr" placeholder="09123456789" required />
        </label>
      )}
      {feedback && <p className="member-message member-message--error" role="alert">{feedback}</p>}
      <button type="submit" className="member-primary" disabled={busy || (!expiresAt && cooldown > 0)}>
        {busy ? (expiresAt ? "در حال بررسی…" : "در حال ارسال…") : expiresAt ? "ورود با کد"
          : cooldown > 0 ? `ارسال کد تا ${cooldown.toLocaleString("fa-IR")} ثانیهٔ دیگه` : "ارسال کد پیامکی"}
      </button>
      {expiresAt > 0 && (
        <div className="member-switch">
          <button type="button" className="member-secondary" disabled={busy || cooldown > 0} onClick={() => void send()}>
            {cooldown > 0 ? `ارسال دوباره تا ${cooldown.toLocaleString("fa-IR")} ثانیهٔ دیگه` : "ارسال دوباره"}
          </button>
          <button type="button" className="member-secondary" disabled={busy} onClick={() => {
            setExpiresAt(0);
            setPin("");
            setFeedback("");
          }}>تغییر شماره</button>
        </div>
      )}
    </form>
  );
}
