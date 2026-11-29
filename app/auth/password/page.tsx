import Link from "next/link";
import { redirect } from "next/navigation";
import { hasSupabaseConfiguration, createSupabaseServerClient } from "@/lib/supabase-server";
import "../../account/member.css";

export const metadata = { title: "رمز تازه | بیرون", robots: { index: false, follow: false } };

async function changePassword(form: FormData) {
  "use server";
  const password = form.get("password");
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    redirect("/auth/password?error=length");
  }
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/account?view=reset");
  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect("/auth/password?error=update");
  redirect("/account?status=password-changed");
}

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!hasSupabaseConfiguration()) redirect("/account?view=reset");
  const query = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/account?view=reset");
  return (
    <section className="member-auth">
      <div className="member-card">
        <h1>یک رمز تازه بساز</h1>
        <p>حداقل ۸ کاراکتر بنویس و رمزت را جایی امن نگه دار.</p>
        {query.error && <p className="member-message" role="alert">
          {query.error === "length" ? "رمز باید دست‌کم ۸ کاراکتر باشد." : "رمز عوض نشد. یک رمز تازه امتحان کن."}
        </p>}
        <form className="member-fields" action={changePassword}>
          <label>رمز تازه <input name="password" type="password" required autoComplete="new-password" dir="ltr" minLength={8} maxLength={128}/></label>
          <button className="member-primary" type="submit">ذخیرهٔ رمز تازه</button>
        </form>
        <Link href="/account">بازگشت به حساب من</Link>
      </div>
    </section>
  );
}
