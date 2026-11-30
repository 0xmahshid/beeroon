"use client";

import { useEffect, useId, useRef, useState } from "react";
import "./business-profile-share.css";

export default function BusinessProfileShare({ url, label = "لینک این کسب‌وکار" }: { url: string; label?: string }) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [interactive, setInteractive] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => setInteractive(true), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("لینک کپی شد.");
    } catch {
      input.current?.focus();
      input.current?.select();
      setFeedback("لینک انتخاب شد. از منوی دستگاه گزینهٔ کپی رو بزن.");
    }
  }

  return (
    <div className="business-profile-share">
      <label htmlFor={inputId}>{label}</label>
      <div className="business-profile-share-controls">
        <input ref={input} id={inputId} type="url" value={url} readOnly dir="ltr" onFocus={(event) => event.currentTarget.select()} />
        {interactive && <button type="button" onClick={copy}>کپی لینک</button>}
      </div>
      <p role="status" aria-live="polite" className="business-profile-share-feedback">{feedback}</p>
    </div>
  );
}
