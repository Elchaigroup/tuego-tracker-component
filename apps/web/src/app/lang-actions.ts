"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { LANG_COOKIE } from "@/lib/i18n";

/** EN / IT switch: remember the choice for a year and re-render the page in that language. */
export async function setLanguageAction(fd: FormData) {
  const lang = fd.get("lang") === "it" ? "it" : "en";
  (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}
