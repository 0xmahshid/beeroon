"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import styles from "./admin.module.css";

const DEFAULT_NEXT = "/admin/dashboard";

function isSafeNextPath(value: string | null): value is string {
  return value === DEFAULT_NEXT || Boolean(value?.startsWith(DEFAULT_NEXT + "/") && !/[\\\u0000-\u001f]/.test(value));
}

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [nextPath, setNextPath] = useState(DEFAULT_NEXT);
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const next = params.get("next");
    if (isSafeNextPath(next)) setNextPath(next);
    if (params.get("error") === "not-authorized") {
      setNotice("این حساب اجازه‌ی ورود به پنل مدیریت بیرون را ندارد.");
    }
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setNotice("");
    setBusy(true);

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error || data.user?.app_metadata?.role !== "admin") {
      if (!error) await supabase.auth.signOut();
      setBusy(false);
      setErr(error ? "ایمیل یا رمز عبور درست نیست." : "این حساب اجازه‌ی ورود به پنل مدیریت را ندارد.");
      return;
    }

    setBusy(false);
    router.replace(nextPath);
    router.refresh();
  }

  return (
    <div className={`${styles.shell} ${styles.login}`}>
      <header className={styles.banner}>
        <div><h1>ورود پشتیبانی</h1><p>برای بررسی درخواست‌های ثبت کسب‌وکار وارد شو.</p></div>
      </header>
      <form onSubmit={submit} className={styles.sheet}>
        <div className={styles.inputs}>
          <label>ایمیل<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} dir="ltr" /></label>
          <label>رمز عبور<input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} dir="ltr" /></label>
        </div>
        {notice && <div className={styles.notice} role="status">{notice}</div>}
        {err && <div className={styles.error} role="alert">{err}</div>}
        <button disabled={busy} className={styles.primary}>{busy ? "در حال ورود…" : "ورود"}</button>
      </form>
    </div>
  );
}
