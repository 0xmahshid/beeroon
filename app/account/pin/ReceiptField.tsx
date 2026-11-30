"use client";

import { useState } from "react";
import type { ChangeEvent } from "react";

export default function ReceiptField({ maxBytes }: { maxBytes: number }) {
  const [problem, setProblem] = useState("");

  function checkSize(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const selected = input.files?.[0];
    const message = selected && selected.size > maxBytes ? "حجم عکس بیشتر از ۳ مگابایته. یک عکس کوچک‌تر انتخاب کن." : "";
    input.setCustomValidity(message);
    setProblem(message);
  }

  return (
    <>
      <label htmlFor="pin-receipt" className="pin-receipt-label">عکس فیش واریز</label>
      <input id="pin-receipt" className="pin-receipt" name="receipt" type="file" required onChange={checkSize}
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" aria-describedby="pin-receipt-hint pin-receipt-error"
        aria-invalid={problem ? true : undefined} />
      <p className="pin-note" id="pin-receipt-hint">JPG، PNG یا WebP تا ۳ مگابایت</p>
      <p className="pin-file-error" id="pin-receipt-error" role="status">{problem}</p>
    </>
  );
}
