import type { ReactNode } from "react";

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
