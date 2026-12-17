"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/** Hides the global header on the sign-in page, which draws its own logo and theme switch. */
export default function HeaderGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/auth" || pathname === "/auth/") return null;
  return <>{children}</>;
}
