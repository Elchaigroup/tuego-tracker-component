import type { Dictionary } from "../../i18n";

/** Overview, Paid ads, period controls, platform cards, benchmark rows and sign-in. */
export const APP: Dictionary = {
  // Shared by Overview and Paid ads
  "Campaign performance": "Performance delle campagne",
  "{from} – {to} · changes compare with {prevFrom} – {prevTo} · UTC": "{from} – {to} · variazioni rispetto a {prevFrom} – {prevTo} · UTC",
  "Sync finished: {ok} of {total} sources succeeded. Campaign status and figures are refreshed everywhere.":
    "Sincronizzazione completata: {ok} fonti su {total} riuscite. Stato e dati delle campagne sono aggiornati ovunque.",
  "Sync finished: {n} sources succeeded. Campaign status and figures are refreshed everywhere.":
    "Sincronizzazione completata: fonti riuscite {n}. Stato e dati delle campagne sono aggiornati ovunque.",
  "Sample data.": "Dati di esempio.",
  "This period includes synthetic records from the seed script. Run {cmd} to remove them.":
    "Questo periodo include record sintetici generati dallo script di seed. Esegui {cmd} per rimuoverli.",
  "Spend comes in several currencies ({list}); totals add them as-is.": "La spesa è in più valute ({list}); i totali le sommano così come sono.",
  Spend: "Spesa",
  Impressions: "Impressioni",
  Clicks: "Clic",
  "Video views": "Visualizzazioni video",
  "Site sessions": "Sessioni sul sito",
  Sessions: "Sessioni",
  "Cost / qualified": "Costo / qualificato",
  "CTR {pct}": "CTR {pct}",
  "{n} from matched campaigns": "{n} da campagne abbinate",
  "{spent} spent, none qualified yet · target {target}": "{spent} spesi, nessun qualificato finora · obiettivo {target}",
  "Target {target}": "Obiettivo {target}",
  "Spend, impressions, clicks and views are paid ads. Sessions, enquiries and qualified count every source; the small text is the part matched to a paid campaign by utm_campaign. Qualified = unique contacts a reviewer marked qualified.":
    "Spesa, impressioni, clic e visualizzazioni riguardano gli annunci a pagamento. Sessioni, richieste e qualificati contano ogni fonte; il testo piccolo è la parte abbinata a una campagna a pagamento tramite utm_campaign. Qualificati = contatti unici che un revisore ha segnato come qualificati.",
  "Funnel conversion": "Conversione del funnel",
  "{n}D": "{n}G",
  Trends: "Andamento",
  "Spend by channel": "Spesa per canale",
  "Top campaigns": "Campagne principali",
  "All paid ads →": "Tutti gli annunci a pagamento →",
  "No campaigns yet. Connect a platform in Settings and run a sync.": "Ancora nessuna campagna. Collega una piattaforma in Impostazioni ed esegui una sincronizzazione.",
  Campaign: "Campagna",
  "None yet": "Ancora nessuno",
  "Benchmark tracking": "Monitoraggio del benchmark",
  "{amount} / qualified": "{amount} / qualificato",
  "Needs review": "Da revisionare",
  "All leads": "Tutti i lead",
  "No GA4 traffic yet. Add the service account in Settings.": "Ancora nessun traffico GA4. Aggiungi il service account in Impostazioni.",
  engaged: "coinvolte",
  "Engagement rate": "Tasso di coinvolgimento",
  "Engaged sessions": "Sessioni con coinvolgimento",
  "From paid campaigns": "Da campagne a pagamento",
  "Key events": "Eventi chiave",
  "Daily sessions, last 14 days": "Sessioni giornaliere, ultimi 14 giorni",

  // Paid ads
  "Platform conversions": "Conversioni della piattaforma",
  "As reported by the platform": "Come riportato dalla piattaforma",
  "{n} unique contacts": "{n} contatti unici",
  "Unique contacts": "Contatti unici",
  "Benchmark {amount}": "Benchmark {amount}",
  Platform: "Piattaforma",
  Platforms: "Piattaforme",
  "All platforms": "Tutte le piattaforme",
  "{platform} only. Enquiries are matched to campaigns by utm_campaign.": "Solo {platform}. Le richieste sono abbinate alle campagne tramite utm_campaign.",
  "All platforms. Enquiries are matched to campaigns by utm_campaign.": "Tutte le piattaforme. Le richieste sono abbinate alle campagne tramite utm_campaign.",
  "{platform} trend": "Andamento {platform}",
  "Campaigns and creatives": "Campagne e creatività",
  "Campaigns and ads": "Campagne e annunci",
  "Campaign status": "Stato della campagna",
  "Active ({n})": "Attive ({n})",
  "Paused or ended ({n})": "In pausa o terminate ({n})",
  "No active campaigns in this period. Paused and ended ones are under “Paused or ended”.": "Nessuna campagna attiva in questo periodo. Quelle in pausa o terminate sono in “In pausa o terminate”.",
  "No paused or ended campaigns in this period.": "Nessuna campagna in pausa o terminata in questo periodo.",
  "Campaign matching in Settings →": "Abbinamento campagne in Impostazioni →",

  // Period controls
  Period: "Periodo",
  From: "Dal",
  To: "Al",
  Apply: "Applica",
  "Last sync {when}": "Ultima sincronizzazione {when}",
  "Never synced": "Mai sincronizzato",
  never: "mai",
  "Sync all now": "Sincronizza tutto ora",

  // Platform card
  Off: "Disattivata",
  "No data synced for this period. Connect it in Settings.": "Nessun dato sincronizzato per questo periodo. Collegala in Impostazioni.",
  "Switched off for this release.": "Disattivata in questa versione.",
  qualified: "qualificati",
  "{qualified} of {total} contacts": "{qualified} contatti su {total}",
  "Daily spend, last 14 days": "Spesa giornaliera, ultimi 14 giorni",

  // Benchmark rows
  "Spent {amount}, none qualified yet": "Spesi {amount}, nessun qualificato finora",
  "{amount} per qualified": "{amount} per qualificato",

  // Sign-in
  "Sign in": "Accedi",
  "Sign in with your @{domain} Google account. You must be on the reviewer list.":
    "Accedi con il tuo account Google @{domain}. Devi essere nell'elenco dei revisori.",
  "Access denied. Use an @{domain} account that an admin has added to the reviewer list.":
    "Accesso negato. Usa un account @{domain} che un amministratore ha aggiunto all'elenco dei revisori.",
  "Sign-in failed. Try again.": "Accesso non riuscito. Riprova.",
  "Sign in with Google": "Accedi con Google",
  "Google sign-in is not configured: set AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET.": "L'accesso con Google non è configurato: imposta AUTH_GOOGLE_ID e AUTH_GOOGLE_SECRET.",
  "Development sign-in (local only)": "Accesso di sviluppo (solo in locale)",
  "you@{domain}": "nome@{domain}",
  "Sign in without Google": "Accedi senza Google",
  "Qualified|count": "Qualificati",
};
