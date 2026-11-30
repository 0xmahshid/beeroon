"use client";

import { useEffect, useRef, useState } from "react";

const endpoint = "/api/account/telegram-auth";

type Challenge = { pin: string; botUrl: string; expiresAt: number };

export default function TelegramSignIn({ next, enabled }: { next: string; enabled: boolean }) {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState("");
  const checkNow = useRef<() => void>(() => {});

  useEffect(() => {
    if (!challenge) return;
    const controller = new AbortController();
    let checking = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function check() {
      if (!challenge || controller.signal.aborted || checking || document.visibilityState === "hidden") return;
      if (Date.now() > challenge.expiresAt) {
        if (timer) clearTimeout(timer);
        setChallenge(null);
        setFeedback("زمان ورود تمام شد. کد تازه بگیر.");
        return;
      }
      checking = true;
      try {
        const query = new URLSearchParams({ action: "poll", next });
        const response = await fetch(endpoint + "?" + query, {
          method: "POST", cache: "no-store", signal: controller.signal,
        });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (data.status === "signed-in" && typeof data.next === "string") {
          controller.abort();
          window.location.assign(data.next);
        } else if (data.status === "expired" || data.status === "unavailable") {
          setChallenge(null);
          setFeedback(data.status === "expired"
            ? "زمان ورود تمام شد. کد تازه بگیر."
            : "ورود کامل نشد. دوباره امتحان کن.");
        }
      } catch {
        // Wait for the next check if connectivity is interrupted.
      } finally {
        checking = false;
      }
    }

    async function tick() {
      await check();
      if (!controller.signal.aborted) timer = setTimeout(tick, 4500);
    }

    function checkVisible() {
      void check();
    }

    checkNow.current = checkVisible;
    timer = setTimeout(tick, 2200);
    window.addEventListener("focus", checkVisible);
    document.addEventListener("visibilitychange", checkVisible);
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
      window.removeEventListener("focus", checkVisible);
      document.removeEventListener("visibilitychange", checkVisible);
      checkNow.current = () => {};
    };
  }, [challenge, next]);

  async function start() {
    setBusy(true);
    setCopied(false);
    setFeedback("");
    try {
      const response = await fetch(endpoint + "?action=start", { method: "POST", cache: "no-store" });
      if (!response.ok) throw new Error("unavailable");
      const data = await response.json();
      if (typeof data.pin !== "string" || typeof data.botUrl !== "string" || typeof data.expiresIn !== "number") {
        throw new Error("invalid");
      }
      setChallenge({ pin: data.pin, botUrl: data.botUrl, expiresAt: Date.now() + data.expiresIn * 1000 });
    } catch {
      setFeedback("ارتباط با تلگرام برقرار نشد. یه بار دیگه امتحان کن.");
    } finally {
      setBusy(false);
    }
  }

  async function copyPin() {
    if (!challenge || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(challenge.pin);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="member-telegram">
      {!challenge ? (
        <button type="button" className="member-primary" onClick={() => void start()} disabled={busy || !enabled}>
          {busy ? "در حال ساخت کد…" : "ربات تلگرام"}
        </button>
      ) : (
        <section className="member-telegram-steps" aria-label="ربات تلگرام">
          <p>ربات بیرون رو باز کن، «شروع» رو بزن و این کد رو براش بفرست.</p>
          <div className="member-telegram-code">
            <code dir="ltr">{challenge.pin}</code>
            <button type="button" className="member-secondary" onClick={() => void copyPin()}>
              {copied ? "کپی شد" : "کپی کد"}
            </button>
          </div>
          <a href={challenge.botUrl} className="member-primary" target="_blank" rel="noreferrer">باز کردن ربات بیرون</a>
          <p>بعد از فرستادن کد، به همین صفحه برگرد.</p>
          <button type="button" className="member-telegram-check" onClick={() => checkNow.current()}>بررسی ورود</button>
        </section>
      )}
      {feedback && <p className="member-message member-message--error" role="alert">{feedback}</p>}
    </div>
  );
}
