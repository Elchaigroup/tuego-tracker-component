import type { Dictionary } from "../../i18n";

/** Excel workbook export: sheet names, column headers, the About sheet and metric definitions. */
export const EXPORT: Dictionary = {
  // Sheet names (at most 31 characters)
  About: "Informazioni",
  Summary: "Riepilogo",
  Campaigns: "Campagne",
  Creatives: "Creatività",
  Daily: "Giornaliero",
  "Ad data (raw)": "Dati annunci (grezzi)",
  "Site traffic (raw)": "Traffico sito (grezzi)",
  "Enquiry quality": "Qualità delle richieste",
  Definitions: "Definizioni",

  // Column headers and KPI names
  Current: "Attuale",
  Previous: "Precedente",
  "Change (%)": "Variazione (%)",
  "Cost per view": "Costo per visualizzazione",
  "Cost per enquiry": "Costo per richiesta",
  "Cost per qualified": "Costo per qualificato",
  "Over benchmark": "Sopra il benchmark",
  "Enquiry rate": "Tasso di richiesta",
  "Qualification rate": "Tasso di qualificazione",
  Benchmark: "Benchmark",
  "Repeat contacts": "Contatti ricorrenti",
  "Site sessions (all sources)": "Sessioni sul sito (tutte le fonti)",
  "Sessions from paid campaigns": "Sessioni da campagne a pagamento",
  "Enquiries (all sources)": "Richieste (tutte le fonti)",
  "Buyer requests": "Richieste di acquirenti",
  "Buyer requests with contact": "Richieste di acquirenti con contatto",
  "Buyer requests, contact withheld": "Richieste di acquirenti senza contatto",
  "Enquiries from paid campaigns": "Richieste da campagne a pagamento",
  "Unique contacts (all sources)": "Contatti unici (tutte le fonti)",
  "Qualified contacts (all sources)": "Contatti qualificati (tutte le fonti)",
  "Qualified from paid campaigns": "Qualificati da campagne a pagamento",
  "Campaign ID": "ID campagna",
  "Campaign name": "Nome campagna",
  "Platform status": "Stato sulla piattaforma",
  "Creative ID": "ID creatività",
  "Creative name": "Nome creatività",
  "Spend: {platform}": "Spesa: {platform}",
  Currency: "Valuta",
  Dimension: "Dimensione di analisi",
  Value: "Valore",
  "(no campaign tag)": "(nessun tag di campagna)",
  "(unmatched) {tag}": "(non abbinata) {tag}",
  Metric: "Metrica",
  "How it is computed": "Come viene calcolata",

  // About sheet
  "{brand} Tracker data export": "Esportazione dati {brand} Tracker",
  "Comparison period": "Periodo di confronto",
  "Generated at (UTC)": "Generato il (UTC)",
  Currencies: "Valute",
  "Last successful sync: {source}": "Ultima sincronizzazione riuscita: {source}",
  "This file contains aggregates only: no names, email addresses, phone numbers, company names or free text from enquiries.":
    "Questo file contiene solo dati aggregati: nessun nome, indirizzo email, numero di telefono, nome di azienda o testo libero dalle richieste.",
  "This period includes synthetic records, so the figures are not real.": "Questo periodo include record sintetici, quindi i dati non sono reali.",
  "What each sheet contains": "Contenuto di ogni foglio",
  "Key figures for the period and the comparison period, with the change.": "Dati principali del periodo e del periodo di confronto, con la variazione.",
  "Paid figures per ad platform, with a total row.": "Dati a pagamento per piattaforma pubblicitaria, con una riga di totale.",
  "One row per paid campaign.": "Una riga per campagna a pagamento.",
  "One row per creative (ad), with its campaign.": "Una riga per creatività (annuncio), con la sua campagna.",
  "One row per day, with spend per platform.": "Una riga per giorno, con la spesa per piattaforma.",
  "Every ad row synced from the platforms: date × platform × campaign × creative. Use this sheet for pivot tables.":
    "Ogni riga degli annunci sincronizzata dalle piattaforme: data × piattaforma × campagna × creatività. Usa questo foglio per le tabelle pivot.",
  "Every GA4 row: date × utm_campaign × utm_source × utm_medium × utm_content.": "Ogni riga GA4: data × utm_campaign × utm_source × utm_medium × utm_content.",
  "Enquiries, unique contacts and qualified contacts by status, workflow, company size, city, organisation type, GPU, duration, role, fit, source and campaign (every source).":
    "Richieste, contatti unici e contatti qualificati per stato, flusso di lavoro, dimensione aziendale, città, tipo di organizzazione, GPU, durata, ruolo, adeguatezza, fonte e campagna (tutte le fonti).",
  "How each figure is computed.": "Come viene calcolato ogni dato.",

  // Definitions sheet
  Matching: "Abbinamento",
  "Paid vs all sources": "A pagamento e tutte le fonti",
  Dates: "Date",
  "Ad spend reported by LinkedIn, Google Ads and Meta for the period, in the account currency.":
    "Spesa pubblicitaria riportata da LinkedIn, Google Ads e Meta per il periodo, nella valuta dell'account.",
  "Times an ad was shown, as reported by each platform.": "Volte in cui un annuncio è stato mostrato, come riportato da ogni piattaforma.",
  "Clicks on an ad, as reported by each platform.": "Clic su un annuncio, come riportati da ogni piattaforma.",
  "Click-through rate: clicks ÷ impressions.": "Percentuale di clic: clic ÷ impressioni.",
  "Cost per click: spend ÷ clicks.": "Costo per clic: spesa ÷ clic.",
  "Cost per thousand impressions: spend ÷ impressions × 1,000.": "Costo per mille impressioni: spesa ÷ impressioni × 1.000.",
  "Video views as reported by each platform.": "Visualizzazioni video come riportate da ogni piattaforma.",
  "Spend ÷ video views.": "Spesa ÷ visualizzazioni video.",
  "Conversions as reported by each platform, by its own rules. Not the same as enquiries.":
    "Conversioni come riportate da ogni piattaforma, secondo le sue regole. Non coincidono con le richieste.",
  "GA4 sessions on the website. In the campaign and creative sheets, only the sessions whose utm_campaign (and utm_content) match that campaign (or creative).":
    "Sessioni GA4 sul sito. Nei fogli di campagne e creatività, solo le sessioni il cui utm_campaign (e utm_content) corrisponde a quella campagna (o creatività).",
  "Website enquiry form submissions. Test records and spam are excluded.": "Invii del modulo di richiesta sul sito. Record di test e spam sono esclusi.",
  "Buyer requests that reached the tracker as a count with no contact. They count as enquiries, never as contacts.":
    "Richieste di acquirenti arrivate al tracker come conteggio, senza contatto. Contano come richieste, mai come contatti.",
  "Distinct people behind the enquiries; someone who enquires twice counts once.": "Persone distinte dietro le richieste; chi invia due richieste conta una volta.",
  "Unique contacts a reviewer marked qualified.": "Contatti unici che un revisore ha segnato come qualificati.",
  "Unique contacts who had already enquired before.": "Contatti unici che avevano già inviato una richiesta in precedenza.",
  "Spend ÷ enquiries attributed to the same platform or campaign.": "Spesa ÷ richieste attribuite alla stessa piattaforma o campagna.",
  "Spend ÷ unique qualified contacts attributed to the same platform or campaign.": "Spesa ÷ contatti qualificati unici attribuiti alla stessa piattaforma o campagna.",
  "Acquisition costs are shown by platform and campaign.": "I costi di acquisizione sono riportati per piattaforma e campagna.",
  "The target cost per qualified contact. Over benchmark = cost per qualified above it, or no qualified contact yet and spend already above it.":
    "Il costo obiettivo per contatto qualificato. Sopra il benchmark = costo per qualificato superiore, oppure nessun contatto qualificato finora e spesa già superiore.",
  "Enquiries ÷ clicks.": "Richieste ÷ clic.",
  "Qualified contacts ÷ unique contacts.": "Contatti qualificati ÷ contatti unici.",
  "Enquiries and sessions are matched to a campaign by utm_campaign and to a creative by utm_content, including the tags read from the ads' own links.":
    "Richieste e sessioni sono abbinate a una campagna tramite utm_campaign e a una creatività tramite utm_content, compresi i tag letti dai link degli annunci.",
  "Paid figures count only enquiries and sessions matched to a synced paid campaign. All-sources figures count every enquiry and session, including organic, direct and untagged.":
    "I dati a pagamento contano solo richieste e sessioni abbinate a una campagna a pagamento sincronizzata. I dati di tutte le fonti contano ogni richiesta e sessione, comprese quelle organiche, dirette e senza tag.",
  "Every date is a UTC calendar day.": "Ogni data è un giorno di calendario UTC.",
};
