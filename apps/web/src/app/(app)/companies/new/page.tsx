import Link from "next/link";
import { redirect } from "next/navigation";
import { getT } from "@/lib/i18n";
import { isHr } from "@/lib/hr";
import { requireUser } from "@/lib/session";
import { LOGO_MAX_BYTES } from "@/server/companies";
import { addCompanyAction } from "../actions";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Add company") };
}

const ERRORS: Record<string, string> = {
  name: "Enter the company's name (up to 60 characters).",
  too_big: "The logo is over 800 KB. Choose a smaller file.",
  not_an_image: "The logo must be a PNG, JPEG or WebP image.",
};

/** "+ Add company" from the brand menu: a name and a logo; everything else is set in the company's Settings. */
export default async function AddCompanyPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (isHr()) redirect("/");
  const { t } = await getT();
  const isAdmin = user.role === "admin";
  return (
    <div className="stack">
      <div>
        <h1>{t("Add company")}</h1>
        <p className="tt-sub">
          {t("The company gets its own Overview, Enquiries, Paid ads, Insights, Ask and Settings, empty until you connect its ad accounts, Google Analytics and website in Settings.")}
        </p>
      </div>
      {sp.error && ERRORS[sp.error] && <p className="banner banner-error">{t(ERRORS[sp.error]!)}</p>}
      <section className="tt-card">
        {!isAdmin ? (
          <p className="tt-empty">{t("Only admins can add a company.")}</p>
        ) : (
          <form action={addCompanyAction} className="tt-form">
            <label>
              {t("Company name")}
              <input name="name" required maxLength={60} autoFocus placeholder={t("e.g. NFC")} />
            </label>
            <label>
              {t("Logo")}
              <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" />
              <span className="tt-sub">{t("PNG, JPEG or WebP, up to {kb} KB. A square image looks best.", { kb: String(LOGO_MAX_BYTES / 1000) })}</span>
            </label>
            <div className="tt-form-inline">
              <button className="tt-button" type="submit">
                {t("Add company")}
              </button>
              <Link href="/" className="tt-link-quiet">
                {t("Cancel")}
              </Link>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
