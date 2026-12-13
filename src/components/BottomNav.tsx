"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";

const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/groups", label: "Groups", icon: "groups" },
  { href: "/friends", label: "Friends", icon: "friends" },
  { href: "/me", label: "You", icon: "user" },
];

export default function BottomNav() {
  const path = usePathname();
  // Hide on full-screen forms and the onboarding screens.
  if (
    /\/(new|settle|edit)$/.test(path) ||
    path.startsWith("/expenses/") ||
    path.startsWith("/welcome") ||
    path.startsWith("/join/") ||
    path.startsWith("/setup")
  ) {
    return null;
  }

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[440px] px-4 pb-4">
      <div className="flex items-center justify-around rounded-[28px] border border-line/80 bg-card/80 px-2 py-2 shadow-[0_20px_50px_-20px_rgb(0_0_0/0.9)] backdrop-blur-xl">
        {TABS.map((t) => {
          const active = t.href === "/" ? path === "/" : path.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`press relative flex flex-1 flex-col items-center gap-1 rounded-2xl py-2 text-[11px] font-medium transition-colors ${
                active ? "text-text" : "text-muted"
              }`}
            >
              {active && (
                <span className="absolute -top-2 h-1 w-8 rounded-full bg-gradient-to-r from-brand to-brand-2" />
              )}
              <Icon name={t.icon} className={`h-[22px] w-[22px] ${active ? "text-brand" : ""}`} />
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
