import type { Metadata } from "next";
import "@tuego/ui/styles.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "TUEGO Tracker", template: "%s · TUEGO Tracker" },
  description: "Enquiry review and ad reporting for TUEGO campaigns.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
