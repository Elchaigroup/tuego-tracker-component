import type { Dictionary } from "../../i18n";

/** The printable campaign performance report (/report, also printed to PDF). */
export const REPORT: Dictionary = {
  // Cover
  "Campaign performance report": "Report sulle performance delle campagne",
  "Campaign performance report {from} – {to}": "Report sulle performance delle campagne {from} – {to}",
  "Print / save as PDF": "Stampa / salva come PDF",
  "Compared with": "Confrontato con",
  Contents: "Indice",
  Generated: "Generato il",
  "Data freshness": "Aggiornamento dei dati",
  "Last successful sync per source.": "Ultima sincronizzazione riuscita per ogni fonte.",
  "This period includes synthetic sample records, so these figures are not real results.":
    "Questo periodo include record di esempio sintetici, quindi questi dati non sono risultati reali.",
  "All dates and times are UTC. This report holds aggregates only, with no personal data.":
    "Tutte le date e gli orari sono in UTC. Questo report contiene solo dati aggregati, senza dati personali.",

  // Executive summary
  "Executive summary": "Sintesi",
  "Each figure shows this period, the previous period of the same length and the change. Paid ads cover the ad platforms; all sources count every visit and enquiry; paid, matched is the part matched to a paid campaign by utm_campaign.":
    "Ogni dato mostra questo periodo, il periodo precedente della stessa durata e la variazione. Annunci a pagamento riguarda le piattaforme pubblicitarie; tutte le fonti conta ogni visita e richiesta; a pagamento, abbinati è la parte abbinata a una campagna a pagamento tramite utm_campaign.",
  "All sources": "Tutte le fonti",
  "all sources": "tutte le fonti",
  "Paid, matched": "A pagamento, abbinati",
  CTR: "CTR",
  CPC: "CPC",
  CPM: "CPM",
  "Previous period: {value}": "Periodo precedente: {value}",
  "Above benchmark": "Sopra il benchmark",

  // Key findings
  "Key findings": "Risultati principali",
  "Paid campaigns spent {amount} with no qualified contact yet.": "Le campagne a pagamento hanno speso {amount} senza ancora alcun contatto qualificato.",
  "Overall cost per qualified contact on paid campaigns is {amount}, above the {benchmark} benchmark.":
    "Il costo complessivo per contatto qualificato delle campagne a pagamento è {amount}, sopra il benchmark di {benchmark}.",
  "Overall cost per qualified contact on paid campaigns is {amount}, within the {benchmark} benchmark.":
    "Il costo complessivo per contatto qualificato delle campagne a pagamento è {amount}, entro il benchmark di {benchmark}.",
  "{campaign} ({platform}) had the most spend: {amount}, {share} of paid spend.":
    "{campaign} ({platform}) ha la spesa più alta: {amount}, il {share} della spesa a pagamento.",
  "Lowest cost per qualified contact: {campaign} at {amount}, above the {benchmark} benchmark.":
    "Costo per contatto qualificato più basso: {campaign} con {amount}, sopra il benchmark di {benchmark}.",
  "Lowest cost per qualified contact: {campaign} at {amount}, within the {benchmark} benchmark.":
    "Costo per contatto qualificato più basso: {campaign} con {amount}, entro il benchmark di {benchmark}.",
  "{campaign} spent {amount} with no qualified contact yet.": "{campaign} ha speso {amount} senza ancora alcun contatto qualificato.",
  "{n} campaigns spent {amount} in total with no qualified contact yet.":
    "Campagne che hanno speso senza ancora alcun contatto qualificato: {n}, per un totale di {amount}.",
  "Largest change against the previous period: {metric}, {change} ({prev} → {cur}).":
    "Variazione maggiore rispetto al periodo precedente: {metric}, {change} ({prev} → {cur}).",
  "{share} of enquiries ({n} of {total}) carried no campaign tag, so they cannot be tied to a campaign.":
    "Il {share} delle richieste ({n} su {total}) non aveva un tag di campagna, quindi non può essere collegato a una campagna.",
  "1 enquiry carried a campaign tag that matched no synced campaign.":
    "1 richiesta aveva un tag di campagna che non corrisponde a nessuna campagna sincronizzata.",
  "{n} enquiries carried a campaign tag that matched no synced campaign.":
    "{n} richieste avevano un tag di campagna che non corrisponde a nessuna campagna sincronizzata.",

  // Benchmark
  "Target cost per qualified contact: {benchmark}.": "Costo obiettivo per contatto qualificato: {benchmark}.",
  "On track: cost per qualified contact below 80% of the benchmark, or less than half the benchmark spent with no qualified contact yet. At risk: cost per qualified at 80% of the benchmark or more without going over it, or at least half the benchmark spent with no qualified contact yet. Off track: cost per qualified above the benchmark, or more than the benchmark spent with no qualified contact. Campaigns with no spend are left out.":
    "In linea: costo per contatto qualificato inferiore all'80% del benchmark, oppure meno di metà del benchmark spesa senza ancora alcun contatto qualificato. A rischio: costo per qualificato pari ad almeno l'80% del benchmark senza superarlo, oppure almeno metà del benchmark spesa senza ancora alcun contatto qualificato. Fuori obiettivo: costo per qualificato sopra il benchmark, oppure spesa superiore al benchmark senza alcun contatto qualificato. Le campagne senza spesa sono escluse.",

  // Funnel
  "Paid campaigns only: sessions, enquiries and qualified contacts are the ones matched to a paid campaign by utm_campaign.":
    "Solo campagne a pagamento: sessioni, richieste e contatti qualificati sono quelli abbinati a una campagna a pagamento tramite utm_campaign.",
  "No campaign data for this period.": "Nessun dato sulle campagne per questo periodo.",
  Step: "Fase",
  Count: "Numero",
  "From previous step": "Dalla fase precedente",
  "No GA4 traffic for this period, so the sessions step is left out.":
    "Nessun traffico GA4 per questo periodo, quindi la fase delle sessioni è esclusa.",

  // Platforms and campaigns
  "By platform": "Per piattaforma",
  "Sessions, enquiries and contacts are those matched to each platform's campaigns. A contact who came through several platforms counts once in the total.":
    "Sessioni, richieste e contatti sono quelli abbinati alle campagne di ciascuna piattaforma. Un contatto arrivato da più piattaforme conta una sola volta nel totale.",
  Delivery: "Erogazione",
  Outcomes: "Risultati",
  "Cost / view": "Costo / visualizzazione",
  "Cost / enquiry": "Costo / richiesta",
  "↑ marks a cost per qualified contact above the {benchmark} benchmark.":
    "↑ indica un costo per contatto qualificato sopra il benchmark di {benchmark}.",
  "One row per synced campaign, by spend. Status is the platform's at the last sync.":
    "Una riga per campagna sincronizzata, in ordine di spesa. Lo stato è quello della piattaforma all'ultima sincronizzazione.",

  // Creatives
  Creative: "Creatività",
  "(no matching creative)": "(nessuna creatività corrispondente)",
  "(campaign level)": "(livello di campagna)",
  "Each campaign's creatives, by spend. Enquiries are matched to a creative by utm_content; those matched to the campaign but to none of its creatives are listed as (no matching creative).":
    "Le creatività di ogni campagna, in ordine di spesa. Le richieste sono abbinate a una creatività tramite utm_content; quelle abbinate alla campagna ma a nessuna delle sue creatività sono elencate come (nessuna creatività corrispondente).",
  "No creatives in this period.": "Nessuna creatività in questo periodo.",

  // Daily trend
  "Daily trend": "Andamento giornaliero",
  "Daily spend and enquiries": "Spesa e richieste giornaliere",
  "left axis": "asse sinistro",
  "right axis": "asse destro",
  "Spend, impressions and clicks are paid ads. Site sessions and enquiries count every source. Every day of the period is listed.":
    "Spesa, impressioni e clic riguardano gli annunci a pagamento. Sessioni sul sito e richieste contano ogni fonte. Sono elencati tutti i giorni del periodo.",
  Total: "Totale",

  // Site traffic
  "Site traffic (GA4)": "Traffico del sito (GA4)",
  "Google Analytics 4 sessions from every source, by campaign, source and medium. The top {n} rows by sessions are listed; the rest are summed on one line.":
    "Sessioni Google Analytics 4 da ogni fonte, per campagna, sorgente e mezzo. Sono elencate le prime {n} righe per sessioni; le altre sono sommate in una riga.",
  "No GA4 traffic for this period.": "Nessun traffico GA4 per questo periodo.",
  "{n} other rows": "Altre {n} righe",
  "Users are summed per day, so a person who visits on several days is counted more than once.":
    "Gli utenti sono sommati giorno per giorno, quindi una persona che visita il sito in più giorni viene contata più volte.",

  // Enquiry quality
  "Every source. Qualification rate = qualified contacts ÷ unique contacts. A contact with several enquiries can appear in more than one row, so contacts do not add up across rows.":
    "Tutte le fonti. Tasso di qualificazione = contatti qualificati ÷ contatti unici. Un contatto con più richieste può comparire in più righe, quindi i contatti non si sommano tra le righe.",
  "No enquiries in this period.": "Nessuna richiesta in questo periodo.",
  Share: "Quota",

  // Definitions and method
  "Definitions and method": "Definizioni e metodo",
  "Ad spend as reported by each platform for the period, in {currency}.": "Spesa pubblicitaria riportata da ogni piattaforma per il periodo, in {currency}.",
  "Clicks ÷ impressions.": "Clic ÷ impressioni.",
  "Spend ÷ clicks.": "Spesa ÷ clic.",
  "Spend ÷ impressions × 1,000.": "Spesa ÷ impressioni × 1.000.",
  "Unique contacts a reviewer marked qualified. One contact counts once, however many enquiries they send.":
    "Contatti unici che un revisore ha segnato come qualificati. Un contatto conta una sola volta, indipendentemente da quante richieste invia.",
  "Spend ÷ unique qualified contacts, compared with the {benchmark} benchmark.": "Spesa ÷ contatti qualificati unici, confrontata con il benchmark di {benchmark}.",
  "Contacts with an enquiry flagged as a repeat of an earlier one.": "Contatti con una richiesta segnata come ripetizione di una precedente.",
  "Enquiries and GA4 sessions are matched to a campaign by utm_campaign and to a creative by utm_content. A campaign matches the tags its ads use (read automatically from their landing URLs at every sync), its platform ID or its name, case-insensitive, or an override tag set in Settings.":
    "Richieste e sessioni GA4 sono abbinate a una campagna tramite utm_campaign e a una creatività tramite utm_content. Una campagna corrisponde ai tag usati dai suoi annunci (letti automaticamente dagli URL di destinazione a ogni sincronizzazione), al suo ID sulla piattaforma o al suo nome, senza distinzione tra maiuscole e minuscole, oppure a un tag di sostituzione impostato in Impostazioni.",
  "Paid and all sources": "A pagamento e tutte le fonti",
  "Paid figures (spend, impressions, clicks, views and anything marked paid, matched) cover paid campaigns only. Figures marked all sources count every visit and enquiry, including organic, direct and untagged ones.":
    "I dati a pagamento (spesa, impressioni, clic, visualizzazioni e tutto ciò che è indicato come a pagamento, abbinati) riguardano solo le campagne a pagamento. I dati indicati come tutte le fonti contano ogni visita e richiesta, comprese quelle organiche, dirette e senza tag.",
  "Dates and times": "Date e orari",
  "All dates and times are UTC. The comparison period has the same number of days and ends the day before this period starts.":
    "Tutte le date e gli orari sono in UTC. Il periodo di confronto ha lo stesso numero di giorni e termina il giorno prima dell'inizio di questo periodo.",
  "Sessions, engaged sessions and key events come from Google Analytics 4. Users are summed per day, so a person who visits on several days is counted more than once.":
    "Sessioni, sessioni con coinvolgimento ed eventi chiave provengono da Google Analytics 4. Gli utenti sono sommati giorno per giorno, quindi una persona che visita il sito in più giorni viene contata più volte.",
  "As reported by each platform, under its own attribution rules. They are not used in any cost per enquiry or per qualified contact.":
    "Come riportate da ogni piattaforma, secondo le sue regole di attribuzione. Non sono usate in alcun costo per richiesta o per contatto qualificato.",
  Exclusions: "Esclusioni",
  "Test enquiries (from preview deployments and test origins) and spam are left out of every figure.":
    "Le richieste di test (da deployment di anteprima e origini di test) e lo spam sono esclusi da ogni dato.",
  Privacy: "Privacy",
  "This report holds aggregates only: no names, emails, phone numbers or free text from enquiries.":
    "Questo report contiene solo dati aggregati: nessun nome, email, numero di telefono o testo libero dalle richieste.",
  "Unique registrations": "Registrazioni uniche",
  "Meta website registrations": "Registrazioni sito attribuite da Meta",
  "Meta returned more outbound clicks than clicks (all). Those metrics are shown as supplied.": "Meta riporta più clic in uscita che clic (tutti). Le due metriche sono riportate come fornite da Meta.",
  "Console accounts are unique by Dubai day and attributed by their captured first-touch tags. Meta website registrations are reported separately and use Meta attribution.": "Gli account unici della console sono conteggiati per giorno di Dubai e attribuiti con i tag di primo contatto disponibili. Le registrazioni attribuite da Meta sono esposte separatamente.",
  "Ad spend reported by Google Ads and Meta for the period, in the account currency.": "Spesa comunicata da Google Ads e Meta per il periodo, nella valuta dell’account.",
  "Talk to sales (console)": "Talk to sales (console)",
  "Confirmed Stripe top-ups": "Ricariche Stripe confermate",
  "Delivered GPU orders": "Ordini GPU consegnati",
  "Campaign planning currency: USD. The historical reference is not an approved target.": "Valuta del piano campagna: USD. Il riferimento storico non è una soglia approvata.",
};
