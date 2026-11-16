import type { Metadata } from "next";
import AuthStatus from "@/components/AuthStatus";
import ThemeToggle from "@/components/ThemeToggle";
import "./globals.css";

export const metadata: Metadata = {
  title: "StudyHub - AI Study & Research Hub",
  description: "Privacy-first study workspace powered by Django, Next.js, and Ollama RAG.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-appDark text-appText min-h-screen flex flex-col antialiased">
        {/* Global Top Navbar */}
        <header className="h-16 border-b border-slate-800 bg-appGray/70 backdrop-blur-md sticky top-0 z-50 px-6 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <div className="app-brand-mark w-9 h-9 rounded-xl bg-gradient-to-tr from-brandBlue to-aiPurple flex items-center justify-center text-white shadow-lg">
                S
              </div>
              <span className="text-lg font-bold text-brandBlue">
                StudyHub
              </span>
            </div>

          </div>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <AuthStatus />
          </div>
        </header>

        {/* Dynamic Page Content */}
        <div className="flex-1 flex flex-col min-h-0">{children}</div>
      </body>
    </html>
  );
}