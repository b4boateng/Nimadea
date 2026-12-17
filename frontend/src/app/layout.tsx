import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import Header from "@/components/Header";
import HeaderGate from "@/components/nimadea/header-gate";
import Providers from "@/components/Providers";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

// Runs before first paint so a saved light theme does not flash dark.
// Same storage key and values as ThemeToggle ("dark" | "light" | "system").
const THEME_INIT_SCRIPT = `try{var t=localStorage.getItem("nimadea_theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="dark"}`;

export const metadata: Metadata = {
  title: "StudyHub - AI Study & Research Hub",
  description: "Study workspace powered by Django, Next.js, and Gemini RAG.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${spaceGrotesk.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="bg-appDark text-appText min-h-screen flex flex-col antialiased">
        <Providers>
        <HeaderGate><Header /></HeaderGate>

        {/* Dynamic Page Content */}
        <div className="flex-1 flex flex-col min-h-0">{children}</div>
        </Providers>
      </body>
    </html>
  );
}