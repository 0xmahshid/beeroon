"use client";

import { useEffect, useState } from "react";

export default function CopyValue({ value, label }: { value: string; label: string }) {
  const [canCopy, setCanCopy] = useState(false);
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    setCanCopy(typeof navigator.clipboard?.writeText === "function");
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  if (!canCopy) return null;
  return (
    <>
      <button type="button" className="pin-secondary pin-copy" aria-label={`کپی ${label}`} onClick={copy}>
        {status === "copied" ? "کپی شد" : "کپی"}
      </button>
      <span className="pin-copy-status" role="status" data-hidden={status !== "failed"}>
        {status === "copied" && `${label} کپی شد.`}
        {status === "failed" && "کپی انجام نشد. خود شماره را انتخاب کن و کپی بزن."}
      </span>
    </>
  );
}
