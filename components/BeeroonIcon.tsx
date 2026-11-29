import type { ReactNode } from "react";

const icons: Record<string, ReactNode> = {
  search: <><circle cx="10.5" cy="10.5" r="6.3" /><path d="m15.2 15.2 4.3 4.3" /></>,
  left: <path d="M20 12H5m6-6-6 6 6 6" />,
  pin: <><path d="M12 21s6.5-5.5 6.5-11a6.5 6.5 0 1 0-13 0C5.5 15.5 12 21 12 21Z" /><circle cx="12" cy="10" r="2.15" /></>,
  user: <><circle cx="12" cy="7.6" r="3.3" /><path d="M5 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2" /></>,
  store: <><path d="M4 11v9h16v-9M3 10l2.5-6h13l2.5 6a2.3 2.3 0 0 1-4.6 0 2.2 2.2 0 0 1-4.4 0 2.2 2.2 0 0 1-4.4 0 2.3 2.3 0 0 1-4.6 0Z" /><path d="M10 20v-5h4v5" /></>,
};

export function BeeroonIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icons[name]}
    </svg>
  );
}
