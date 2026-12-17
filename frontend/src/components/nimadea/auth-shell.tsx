import type { ReactNode } from "react";

import { Logo } from "@/components/Header";
import ThemeToggle from "@/components/ThemeToggle";
import { Card } from "./ui";

export const textLink =
  "inline-flex min-h-11 items-center rounded-[8px] font-semibold text-link underline underline-offset-4 hover:brightness-110";

/** Centred card layout shared by the sign-in, register, forgot and reset screens. */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-[440px] px-4 py-12">
      <h1 className="text-3xl font-bold break-words">{title}</h1>
      {subtitle && <p className="mt-2 text-muted-foreground">{subtitle}</p>}
      <Card className="mt-6 p-6">{children}</Card>
      {footer && (
        <p className="mt-4 flex flex-wrap items-center justify-center gap-x-2 text-center text-muted-foreground">
          {footer}
        </p>
      )}
    </main>
  );
}

/**
 * Split-screen layout for /auth: brand and showcase on the left, the account form on the right (560px).
 * Below 1024px it is one column in the order logo, form, showcase.
 */
export function AuthSplit({ showcase, children }: { showcase: ReactNode; children: ReactNode }) {
  const leftCell = "min-[1024px]:border-r min-[1024px]:border-border min-[1024px]:bg-sidebar";
  return (
    <main className="min-h-dvh min-[1024px]:grid min-[1024px]:grid-cols-[minmax(0,1fr)_560px] min-[1024px]:grid-rows-[auto_1fr]">
      <div className={`flex items-center justify-between gap-3 px-4 pt-6 min-[1024px]:px-14 min-[1024px]:pt-10 ${leftCell} min-[1024px]:col-start-1 min-[1024px]:row-start-1`}>
        <Logo />
        <span className="min-[1024px]:hidden">
          <ThemeToggle />
        </span>
      </div>

      <div className="px-4 py-8 min-[1024px]:col-start-2 min-[1024px]:row-span-2 min-[1024px]:row-start-1 min-[1024px]:flex min-[1024px]:flex-col min-[1024px]:px-14">
        <div className="hidden justify-end min-[1024px]:flex">
          <ThemeToggle />
        </div>
        <div className="mx-auto w-full max-w-[400px] min-[1024px]:my-auto">{children}</div>
      </div>

      <div className={`border-t border-border bg-sidebar px-4 py-10 min-[1024px]:border-t-0 min-[1024px]:px-14 min-[1024px]:pb-10 min-[1024px]:pt-0 ${leftCell} min-[1024px]:col-start-1 min-[1024px]:row-start-2 min-[1024px]:flex min-[1024px]:flex-col`}>
        {showcase}
      </div>
    </main>
  );
}
