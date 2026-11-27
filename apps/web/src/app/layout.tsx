import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "@tuego/ui/styles.css";
import "./globals.css";
import { getBrandId } from "@/lib/brand";
import { brandById } from "@/lib/brands";
import { getLocale } from "@/lib/i18n";

// Tuego type: one family, Archivo, in three weights.
const archivo = Archivo({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-sans", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const name = brandById(await getBrandId()).name;
  return {
    title: { default: `${name} Tracker`, template: `%s · ${name} Tracker` },
    description: `Enquiry review and ad reporting for ${name} campaigns.`,
    robots: { index: false, follow: false },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={archivo.variable}>
      <body>{children}</body>
    </html>
  );
}
