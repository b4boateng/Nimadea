import Link from "next/link";

import AuthStatus from "@/components/AuthStatus";
import { ChatHistoryToggle } from "@/components/nimadea/sidebar-context";
import ThemeToggle from "@/components/ThemeToggle";

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="app-brand-mark flex size-8 items-center justify-center rounded-[9px] bg-linear-to-br from-primary to-purple text-base font-bold text-primary-foreground"
      >
        S
      </span>
      <span className="font-display text-xl font-bold tracking-tight">StudyHub</span>
    </span>
  );
}

/** Global top bar: logo, theme switch and account menu. Server component; the two controls are client components. */
export default function Header() {
  return (
    <header className="sticky top-0 z-50 flex h-16 items-center gap-2 border-b border-border bg-header px-4 min-[860px]:px-6">
      <ChatHistoryToggle />
      <Link href="/" aria-label="StudyHub, all workspaces" className="flex min-h-11 items-center rounded-[12px]">
        <Logo />
      </Link>
      <div className="ml-auto flex items-center gap-2">
        <ThemeToggle />
        <AuthStatus />
      </div>
    </header>
  );
}
