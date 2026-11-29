"use client";

import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export default function PwaRegistration() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showAppleHelp, setShowAppleHelp] = useState(false);
  const [appleDevice, setAppleDevice] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "development") return;

    const rememberPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const dismissPrompt = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", rememberPrompt);
    window.addEventListener("appinstalled", dismissPrompt);

    const onApple = /iPhone|iPad|iPod/.test(navigator.userAgent)
      || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || (navigator as Navigator & { standalone?: boolean }).standalone;
    setAppleDevice(onApple && !standalone);

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {
        // Installation is optional. The ordinary website remains available.
      });
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", rememberPrompt);
      window.removeEventListener("appinstalled", dismissPrompt);
    };
  }, []);

  async function install() {
    if (!installPrompt) return;
    setInstallPrompt(null);
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch {
      // The browser may expire an unused prompt.
    }
  }

  if (installPrompt) return <button type="button" onClick={install}>نصب بیرون</button>;
  if (!appleDevice) return null;
  return (
    <div>
      <button type="button" onClick={() => setShowAppleHelp(!showAppleHelp)} aria-expanded={showAppleHelp}>
        نصب بیرون
      </button>
      {showAppleHelp && (
        <p role="status" className="mt-2 max-w-xs leading-7">
          در سافاری، دکمهٔ اشتراک‌گذاری و سپس «افزودن به صفحهٔ اصلی» را بزن.
        </p>
      )}
    </div>
  );
}
