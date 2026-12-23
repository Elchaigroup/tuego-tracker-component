import type { Dictionary } from "../../i18n";

/** Enquiries list, enquiry detail and Settings pages. */
export const ADMIN: Dictionary = {
  "Email signature": "Firma email",
  "Signature saved. It will be included in future replies.": "Firma salvata. Sarà inclusa nelle prossime risposte.",
  "One signature for all {brand} replies, including the fallback. Upload your HTML signature or paste it below, then save.": "Una firma per tutte le risposte di {brand}, inclusa quella predefinita. Carica la firma HTML o incollala qui sotto, poi salva.",
  "Upload HTML signature": "Carica firma HTML",
  "Signature HTML": "HTML della firma",
  "Plain-text signature": "Firma in testo semplice",
  "Save signature": "Salva firma",
  "Signature preview": "Anteprima della firma",
  "No signature set.": "Nessuna firma impostata.",
  "Choose an HTML file smaller than 50 KB.": "Scegli un file HTML inferiore a 50 KB.",
  "Clear signature fields": "Svuota i campi della firma",
  "The plain-text version is used by email clients that do not show HTML. Clear both fields and save to remove the signature.": "La versione in testo semplice viene usata dai client email che non mostrano HTML. Svuota entrambi i campi e salva per rimuovere la firma.",
  // Enquiries list
  "1 enquiry. Spam is hidden unless you include it.": "1 richiesta. Lo spam è nascosto, a meno che tu non lo includa.",
  "{n} enquiries. Spam is hidden unless you include it.": "{n} richieste. Lo spam è nascosto, a meno che tu non lo includa.",
  "{n} enquiries, showing {first}–{last}. Spam is hidden unless you include it.":
    "{n} richieste, mostrate {first}–{last}. Lo spam è nascosto, a meno che tu non lo includa.",
  Pages: "Pagine",
  Remove: "Rimuovi",
  Restore: "Ripristina",
  Undo: "Annulla",
  Actions: "Azioni",
  "Enquiry removed from the list. It is kept as a test message and no longer counts in reports.":
    "Richiesta rimossa dall'elenco. Resta salvata come messaggio di prova e non conta più nei report.",
  "This enquiry was classed as a test automatically (a test address or a preview site), so it stays out of the list and reports.":
    "Questa richiesta è stata classificata automaticamente come prova (indirizzo di prova o sito di anteprima), quindi resta fuori dall'elenco e dai report.",
  "Enquiry restored to the list and to reporting.": "Richiesta ripristinata nell'elenco e nei report.",
  "Show this enquiry in the list and count it in reports again.": "Mostra di nuovo questa richiesta nell'elenco e contala nei report.",
  "Hide this enquiry as a test message. It stays in the records and can be restored.":
    "Nascondi questa richiesta come messaggio di prova. Resta nei dati e può essere ripristinata.",
  Next: "Successiva",

  // Enquiry detail
  Enquiry: "Richiesta",
  "All enquiries": "Tutte le richieste",
  "Review saved.": "Revisione salvata.",
  "Nothing changed.": "Nessuna modifica.",
  "Answer every point of the NFC checklist with Yes or No before marking the enquiry qualified or not qualified. Nothing was saved.": "Rispondi Sì o No a ogni punto della checklist NFC prima di segnare la richiesta come qualificata o non qualificata. Non è stato salvato nulla.",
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
  // Settings → Replies (team API)
  "Replies and team API": "Risposte e API per il team",
  "Any other topic (fallback)": "Qualsiasi altro argomento (predefinita)",
  "The mail team's system reads new {brand} enquiries from the address below, emails each client the reply written here for their topic, then marks the enquiry as replied.":
    "Il sistema del team email legge le nuove richieste di {brand} dall'indirizzo qui sotto, invia a ogni cliente la risposta scritta qui per il suo argomento, poi segna la richiesta come risposta.",
  "Reply saved: {topic}.": "Risposta salvata: {topic}.",
  "Connection for the team": "Collegamento per il team",
  Address: "Indirizzo",
  "Sign-in": "Accesso",
  "(an API key from below)": "(una chiave API dall'elenco qui sotto)",
  "After emailing": "Dopo l'invio dell'email",
  "Waiting for a reply": "In attesa di risposta",
  "{n} enquiries": "{n} richieste",
  "Full instructions for the team's developer are in docs/team-api.md in the repository.": "Le istruzioni complete per lo sviluppatore del team sono in docs/team-api.md nel repository.",
  "Replies by topic": "Risposte per argomento",
  "Clients choose a topic on the form. Each enquiry comes with the reply for its topic, filled in; topics with no reply of their own use the fallback. Leave both boxes empty to remove a reply.":
    "I clienti scelgono un argomento nel modulo. Ogni richiesta arriva con la risposta del suo argomento già compilata; gli argomenti senza una risposta propria usano quella predefinita. Lascia vuoti entrambi i campi per eliminare una risposta.",
  "Placeholders:": "Segnaposto:",
  "Saved {when} by {who}": "Salvata {when} da {who}",
  "Not set": "Non impostata",
  "Uses the fallback": "Usa la predefinita",
  Subject: "Oggetto",
  "e.g. Your {brand} walkthrough, {first_name}": "es. La tua demo di {brand}, {first_name}",
  Message: "Messaggio",
  "Hi {first_name},\n\nThank you for your interest in {brand} for {topic} at {company}…": "Gentile {first_name},\n\ngrazie per l'interesse verso {brand} per {topic} in {company}…",
  "Save reply": "Salva risposta",
  Preview: "Anteprima",
  "Preview (made-up client: Sara Khan, HR Director, Acme Trading)": "Anteprima (cliente di esempio: Sara Khan, HR Director, Acme Trading)",
  "Save a reply to see it here.": "Salva una risposta per vederla qui.",
  "API keys": "Chiavi API",
  "Each key reads {brand} enquiries, including clients' names, emails and phone numbers. Give one to the mail team's system only, over a private channel, and revoke it if it leaks.":
    "Ogni chiave legge le richieste di {brand}, compresi nomi, email e numeri di telefono dei clienti. Consegnala solo al sistema del team email, tramite un canale privato, e revocala se viene divulgata.",
  "e.g. Mail team": "es. Team email",
  "Create key": "Crea chiave",
  "Creating…": "Creazione…",
  "Copy this key now and send it to the team privately. It is not shown again.": "Copia ora questa chiave e inviala al team in privato. Non verrà mostrata di nuovo.",
  "No keys yet.": "Ancora nessuna chiave.",
  Key: "Chiave",
  Created: "Creata",
  "Last used": "Ultimo utilizzo",
  Revoked: "Revocata",
  Revoke: "Revoca",
  "Give the key a name, e.g. the team or system that uses it.": "Dai un nome alla chiave, ad esempio il team o il sistema che la usa.",
  "Open →": "Apri →",
  "The reply the mail team sends each client, by topic, and the API keys their system uses to read new enquiries.":
    "La risposta che il team email invia a ogni cliente, per argomento, e le chiavi API che il loro sistema usa per leggere le nuove richieste.",
  "The mail team emailed this client on {when} ({by}).": "Il team email ha scritto a questo cliente il {when} ({by}).",
};
