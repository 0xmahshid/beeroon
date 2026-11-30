import type { SocialNetworkKey } from "@/lib/social";

const brandFiles: Record<SocialNetworkKey, string> = {
  instagram: "instagram.svg",
  telegram: "telegram.svg",
  telegram_group: "telegram.svg",
  telegram_channel: "telegram.svg",
  whatsapp: "whatsapp.svg",
  bale: "bale.png",
  eitaa: "eitaa.svg",
  rubika: "rubika.png",
  soroush: "soroush.svg",
  tiktok: "tiktok.svg",
  youtube: "youtube.svg",
  linkedin: "linkedin.svg",
  facebook: "facebook.svg",
  x: "x-twitter.svg",
  aparat: "aparat.png",
};

export default function SocialIcon({ network }: { network: SocialNetworkKey }) {
  return <img src={`/icons/social/${brandFiles[network]}`} alt="" width={24} height={24} decoding="async" />;
}
