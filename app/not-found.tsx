import Link from "next/link";
import { DirectoryEmpty } from "@/components/DirectoryControls";

export default function NotFound() {
  return (
    <div className="directory-wrap">
      <DirectoryEmpty title="این صفحه پیدا نشد" description="از صفحهٔ اول می‌تونی شهر یا کسب‌وکار موردنظرت رو پیدا کنی.">
        <Link href="/" className="directory-button directory-primary">صفحهٔ اول</Link>
        <Link href="/search" className="directory-button">جست‌وجوی کسب‌وکار</Link>
      </DirectoryEmpty>
    </div>
  );
}
