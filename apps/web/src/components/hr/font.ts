import { Plus_Jakarta_Sans } from "next/font/google";

// preload off: only pages that use the HR look fetch it.
export const hrFont = Plus_Jakarta_Sans({ subsets: ["latin"], weight: "variable", variable: "--font-hr", display: "swap", preload: false });
