import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "@tuego/ui/styles.css";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: { default: "TUEGO Tracker", template: "%s · TUEGO Tracker" },
  description: "Enquiry review and ad reporting for TUEGO campaigns.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
