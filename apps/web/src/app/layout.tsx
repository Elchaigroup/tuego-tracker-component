import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "@tuego/ui/styles.css";
import "./globals.css";

// Tuego type: one family, Archivo, in three weights.
const archivo = Archivo({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: { default: "TUEGO Tracker", template: "%s · TUEGO Tracker" },
  description: "Enquiry review and ad reporting for TUEGO campaigns.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>{children}</body>
    </html>
  );
}
