import type { Dictionary } from "../../i18n";

/** Enquiries list, enquiry detail and Settings pages. */
export const ADMIN: Dictionary = {
  // Enquiries list
  "1 enquiry. Spam is hidden unless you include it.": "1 richiesta. Lo spam è nascosto, a meno che tu non lo includa.",
  "{n} enquiries. Spam is hidden unless you include it.": "{n} richieste. Lo spam è nascosto, a meno che tu non lo includa.",
  "{n} enquiries (showing the latest 500). Spam is hidden unless you include it.":
    "{n} richieste (sono mostrate le 500 più recenti). Lo spam è nascosto, a meno che tu non lo includa.",

  // Enquiry detail
  Enquiry: "Richiesta",
  "All enquiries": "Tutte le richieste",
  "Review saved.": "Revisione salvata.",
  "Nothing changed.": "Nessuna modifica.",
  "Some fields were not valid. Nothing was saved.": "Alcuni campi non sono validi. Non è stato salvato nulla.",
  "Other enquiries from this contact ({n})": "Altre richieste da questo contatto ({n})",
  "One contact counts once in the cost per qualified enquiry, however many times they submit.":
    "Un contatto conta una sola volta nel costo per richiesta qualificata, indipendentemente da quante volte invia il modulo.",

  // Settings: banners
  "Something went wrong: {error}.": "Si è verificato un errore: {error}.",
  "{platform} connected.": "{platform} collegato.",
  "GA4 sync finished: {status}.": "Sincronizzazione GA4 completata: {status}.",
  "Sync finished: {status}.": "Sincronizzazione completata: {status}.",
  queued: "in coda",
  running: "in corso",
  succeeded: "riuscita",
  failed: "non riuscita",
  skipped: "saltata",

  // Settings: data sources
  "Reads campaign and creative analytics (r_ads, r_ads_reporting).": "Legge le analisi di campagne e creatività (r_ads, r_ads_reporting).",
  "Reads ad-level metrics with GAQL (adwords scope + developer token).":
    "Legge le metriche a livello di annuncio con GAQL (scope adwords + developer token).",
  "Built but switched off for this release (META_ENABLED=false). Meta tagging is off.":
    "Pronto ma disattivato in questa versione (META_ENABLED=false). Il tagging Meta è disattivato.",
  "Redirect URI: {uri}": "URI di reindirizzamento: {uri}",
  "Ad account to sync": "Account pubblicitario da sincronizzare",
  "Choose…": "Scegli…",
  "Use this account": "Usa questo account",

  // Settings: campaign matching
  "Campaign matching": "Abbinamento campagne",
  "Status comes from each platform at the last sync (Active, Paused, or Ended for completed, archived or removed campaigns).":
    "Lo stato proviene da ciascuna piattaforma all'ultima sincronizzazione (Attiva, In pausa, oppure Terminata per le campagne completate, archiviate o rimosse).",
  "Enquiries are matched to campaigns by {campaign} and to creatives by {content}.":
    "Le richieste vengono abbinate alle campagne tramite {campaign} e alle creatività tramite {content}.",
  "A campaign matches automatically: the tags its ads use (read from their landing URLs at every sync), its platform ID, or its name, case-insensitive. Set a tag below only to override.":
    "Una campagna viene abbinata automaticamente: tramite i tag usati dai suoi annunci (letti dagli URL di destinazione a ogni sincronizzazione), il suo ID sulla piattaforma o il suo nome, senza distinzione tra maiuscole e minuscole. Imposta un tag qui sotto solo per sostituirlo.",
  "Creatives match the same way with {content}.": "Le creatività vengono abbinate allo stesso modo con {content}.",
  "Tip: ID tags such as {tag} in Meta or LinkedIn URL tracking always match with no setup.":
    "Suggerimento: i tag con ID come {tag} nel tracciamento URL di Meta o LinkedIn vengono sempre abbinati senza configurazione.",
  "No campaigns synced yet.": "Nessuna campagna ancora sincronizzata.",
  Platform: "Piattaforma",
  Status: "Stato",
  Campaign: "Campagna",
  "Detected from ads": "Rilevato dagli annunci",
  "Override tag": "Tag di sostituzione",
  "Sample data": "Dati di esempio",
  "(automatic)": "(automatico)",
  Save: "Salva",

  // Settings: sites
  "Sites that can post enquiries": "Siti che possono inviare richieste",
  "The site key is public (it ships in the site's JavaScript). Browsers may only post from the listed origins.":
    "La chiave del sito è pubblica (è inclusa nel JavaScript del sito). I browser possono inviare solo dalle origini elencate.",
  "Add a site with {command}.": "Aggiungi un sito con {command}.",
  Site: "Sito",
  "Site key": "Chiave del sito",
  "Allowed origins": "Origini consentite",
  Active: "Attivo",
  Inactive: "Non attivo",

  // Settings: recent sync jobs
  "Recent sync jobs": "Sincronizzazioni recenti",
  "No jobs yet. The daily sync runs at 03:00 UTC.": "Nessuna sincronizzazione ancora. La sincronizzazione giornaliera viene eseguita alle 03:00 UTC.",
  Started: "Avvio",
  Kind: "Tipo",
  Trigger: "Attivazione",
  Detail: "Dettaglio",
};
