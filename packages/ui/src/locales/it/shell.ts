import type { Dictionary } from "../../i18n";

/** Header and navigation. */
export const SHELL: Dictionary = {
  Overview: "Panoramica",
  Enquiries: "Richieste",
  "Paid ads": "Annunci a pagamento",
  "Data sources": "Fonti dati",
  Settings: "Impostazioni",
  Language: "Lingua",
  "Search enquiries": "Cerca richieste",
  "Sign-in off": "Accesso disattivato",
  "Sign out": "Esci",
  Export: "Esporta",
  "Report language": "Lingua del report",
  "Switch brand": "Cambia brand",
  "Ad accounts, GA4, website and campaign tags for {brand}. Reviewers are shared by every brand.":
    "Account pubblicitari, GA4, sito web e tag delle campagne per {brand}. I revisori sono condivisi tra tutti i brand.",
  "PDF report": "Report PDF",
  "Excel workbook (every number)": "Cartella Excel (tutti i numeri)",
  "Open report in browser": "Apri il report nel browser",
  "For {from} to {to}. Aggregates only: no names, emails or phone numbers.": "Dal {from} al {to}. Solo dati aggregati: nessun nome, email o numero di telefono.",
  "{platform} has stopped syncing for {brand}: its login expired or was revoked. Ads, spend and statuses are not updating.":
    "{platform} non si sincronizza più per {brand}: l'accesso è scaduto o è stato revocato. Annunci, spesa e stati non si aggiornano.",
  "{platform} is connected for {brand}, but no ad account is chosen, so nothing syncs.":
    "{platform} è collegato per {brand}, ma nessun account pubblicitario è scelto, quindi non si sincronizza nulla.",
  "The {platform} login for {brand} ends on {date}. Reconnect before then so syncing doesn't stop.":
    "L'accesso a {platform} per {brand} scade il {date}. Ricollegalo prima, così la sincronizzazione non si ferma.",
  "{platform} sync for {brand} is failing. The tracker keeps retrying; if this stays, reconnect it.":
    "La sincronizzazione di {platform} per {brand} non riesce. Il tracker continua a riprovare; se resta così, ricollegalo.",
  "Reconnect {platform}": "Ricollega {platform}",
  "Choose the ad account": "Scegli l'account pubblicitario",
  "Open {brand} Settings": "Apri le impostazioni di {brand}",
  "Ask an admin to reconnect it in Settings.": "Chiedi a un amministratore di ricollegarlo nelle Impostazioni.",
  "{platform} data for {brand} hasn't updated since {time}. The automatic sync has stopped; check Settings.":
    "I dati di {platform} per {brand} non si aggiornano da {time}. La sincronizzazione automatica si è fermata; controlla le Impostazioni.",
  "it was connected": "il collegamento",
  "Open Settings": "Apri le impostazioni",
  "Ad data updated {ago}, automatically every 5 minutes; statuses every minute.":
    "Dati degli annunci aggiornati {ago}, in automatico ogni 5 minuti; stati ogni minuto.",
  "just now": "proprio ora",
  "1 minute ago": "1 minuto fa",
  "{n} minutes ago": "{n} minuti fa",
  "1 hour ago": "1 ora fa",
  "{n} hours ago": "{n} ore fa",
  "{n} days ago": "{n} giorni fa",
  "{platform} has paused the tracker's requests until {time} ({brand}): its daily request limit is used up. Nothing to reconnect; figures already synced stay, and new ones resume on their own.":
    "{platform} ha sospeso le richieste del tracker fino a {time} ({brand}): il limite giornaliero di richieste è esaurito. Non serve ricollegare; i dati già sincronizzati restano e i nuovi riprendono da soli.",
  "Dubai time": "ora di Dubai",
  "Raise the limit": "Aumenta il limite",
  "Apply for Basic access there to raise the limit to 15,000 a day.": "Lì puoi richiedere l'accesso Basic per portare il limite a 15.000 al giorno.",
  "{platform} is having a problem on its side for {brand}, so its figures aren't updating. Nothing to reconnect: the tracker retries every 5 minutes and catches up once it recovers.":
    "{platform} ha un problema dal suo lato per {brand}, quindi i dati non si aggiornano. Non serve ricollegare: il tracker riprova ogni 5 minuti e recupera quando torna a funzionare.",
  "{platform} is partly down on its side for {brand}: spend, impressions and clicks are up to date; video views, outbound clicks, landing page views and conversions show their last known figures until it recovers.":
    "{platform} è in parte fuori servizio dal suo lato per {brand}: spesa, impression e clic sono aggiornati; visualizzazioni video, clic in uscita, visualizzazioni della pagina di destinazione e conversioni mostrano gli ultimi dati noti finché non torna a funzionare.",
};
