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
          <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-10">
            <a
              href="https://github.com/ryauy"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors underline"
            >
             made by ryauy
            </a>
          </div>
        </footer>
      </body>
    </html>
  );
}
