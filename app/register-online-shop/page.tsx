import RegisterBusinessPage, { registrationMetadata, type RegistrationQuery } from "@/components/RegisterBusinessPage";

export const metadata = registrationMetadata("online_shop");

export default async function RegisterOnlineShop({ searchParams }: { searchParams: Promise<RegistrationQuery> }) {
  return <RegisterBusinessPage mode="online_shop" query={await searchParams} />;
}
