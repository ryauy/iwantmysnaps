import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "iwantmysnaps",
  description: "process and organize your snapchat memories export locally",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
        <footer className="border-t border-[var(--border-subtle)] py-4 mt-auto">
          <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 sm:px-6 lg:px-10">
            <a
              href="https://github.com/ryauy"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors underline"
            >
             made by ryauy
            </a>
            {process.env.NEXT_PUBLIC_IWANT_REPORTS === "1" && (
              <p className="max-w-prose text-xs text-[var(--text-secondary)]">
                Sends basic usage and restore stats. No files, names or locations.
              </p>
            )}
          </div>
        </footer>
      </body>
    </html>
  );
}
