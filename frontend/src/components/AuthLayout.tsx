import { ReactNode } from "react";
import Link from "next/link";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-page">
      <section className="auth-intro">
        <Link href="/" className="auth-brand"><span className="auth-brand-mark"><span className="auth-glyph">S</span></span> StudyHub</Link>
        <div className="auth-intro-copy">
          <p className="eyebrow">A quieter way to learn</p>
          <h1>Turn scattered notes into a study rhythm.</h1>
          <p>Keep every notebook, document, session, and question in one private workspace built for steady progress.</p>
        </div>
      </section>

      <section className="auth-panel-wrap">{children}</section>
    </main>
  );
}
