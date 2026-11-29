import RegisterBusinessPage, { registrationMetadata, type RegistrationQuery } from "@/components/RegisterBusinessPage";

export const metadata = registrationMetadata("physical");

export default async function RegisterBusiness({ searchParams }: { searchParams: Promise<RegistrationQuery> }) {
  return <RegisterBusinessPage mode="physical" query={await searchParams} />;
}
