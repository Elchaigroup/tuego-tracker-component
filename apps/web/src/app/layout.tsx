import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "@tuego/ui/styles.css";
import "./globals.css";
import { getLocale } from "@/lib/i18n";

// Tuego type: one family, Archivo, in three weights.
const archivo = Archivo({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: { default: "TUEGO Tracker", template: "%s · TUEGO Tracker" },
  description: "Enquiry review and ad reporting for TUEGO campaigns.",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={archivo.variable}>
      <body>{children}</body>
    </html>
  );
}
