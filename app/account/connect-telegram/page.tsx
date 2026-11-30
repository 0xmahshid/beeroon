import Link from "next/link";
import { redirect } from "next/navigation";
import TelegramAccountLink from "@/components/TelegramAccountLink";
import { accountReturnPath, accountUrl, telegramConnectionPath } from "@/lib/account-routing";
import { createSupabaseServerClient, hasSupabaseConfiguration } from "@/lib/supabase-server";
import { businessTelegramLinked, createTelegramConnectionUrl } from "@/lib/telegram-account-link.server";
import "../member.css";

export const metadata = { title: "وصل کردن ربات تلگرام | بیرون", robots: { index: false, follow: false } };

function connectionDestination(value: unknown) {
  const path = accountReturnPath(value);
  return path.split("?")[0] === "/account/connect-telegram" ? "/account" : path;
}

async function beginConnection(destination: string) {
  "use server";

  const next = connectionDestination(destination);
  const connectionPage = telegramConnectionPath(next);
  if (!hasSupabaseConfiguration()) redirect(accountUrl("login", connectionPage));
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(accountUrl("login", connectionPage));
  if (await businessTelegramLinked(user.id)) redirect(next);
  const botUrl = await createTelegramConnectionUrl(user.id);
  redirect(botUrl ?? `${connectionPage}&status=retry`);
}

export default async function ConnectTelegramPage({ searchParams }: {
  searchParams: Promise<{ next?: string; status?: string }>;
}) {
  const query = await searchParams;
  const next = connectionDestination(query.next);
  const self = telegramConnectionPath(next);
  if (!hasSupabaseConfiguration()) redirect(accountUrl("login", self));
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(accountUrl("login", self));
  const linked = await businessTelegramLinked(user.id);

  return (
    <section className="member-auth" aria-labelledby="connect-telegram-title">
      <div className="member-intro">
        <div>
          <h1 id="connect-telegram-title">وصل کردن ربات تلگرام</h1>
          <p>خبرهای کسب‌وکارت توی گفت‌وگوی خصوصی با ربات بیرون میاد.</p>
        </div>
      </div>
      <div className="member-card">
        {query.status === "retry" && <p role="alert" className="member-message member-message--error">ربات باز نشد. دوباره امتحان کن.</p>}
        <TelegramAccountLink context="business" initialLinked={linked ?? false} continueHref={next} />
        {!linked && (
          <noscript>
            <style>{".no-js-hidden{display:none!important}"}</style>
            <div className="member-dashboard-actions">
              <form action={beginConnection.bind(null, next)}><button type="submit" className="member-primary">باز کردن ربات بیرون</button></form>
              <a href={self} className="member-secondary">بررسی اتصال</a>
            </div>
          </noscript>
        )}
        <p className="member-hint mt-3">شناسهٔ گفت‌وگوی ربات برای رساندن پیام‌ها استفاده می‌شه. <Link href="/privacy#telegram">حریم خصوصی</Link></p>
      </div>
    </section>
  );
}
