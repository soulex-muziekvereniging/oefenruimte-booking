@AGENTS.md

# Soulex oefenruimte - projectcontext

Boekingssysteem voor de oefenruimte van Muziekvereniging Soulex (ruimte 0.37 in
gemeenschapshuis De Borgh, Budel). Leden boeken los of hebben een vaste plek; het bestuur
beheert via `/admin`. Gebruikers en beheerders zijn vrijwilligers: **eenvoudig en
storingsarm gaat boven slim**. Zeg het eerlijk als een wens het systeem niet beter maakt.

Taal: alle UI-teksten, mails en code-commentaar in het Nederlands. Bands worden met "je/jullie"
aangesproken.

## Spelregels (niet zonder overleg met het bestuur veranderen)

- **Dagdelen**: ochtend 9-13, middag 14-18, avond 19-23 (`config.dagdelen`). Alles wordt per
  dagdeel geboekt.
- **Los boeken**: per dagdeel, vooraf betalen via Mollie, zo ver vooruit als ingesteld (settings
  `booking_horizon`, standaard `maxWeeksAhead`; geldt ook voor de startdatum van een vaste plek).
  Beheer kan een losse boeking zelf inplannen (ook verder vooruit), met of zonder
  betaalverzoek: `bookings.payment_status` open/paid/waived (migratie 022), betaallink
  `/boeking/betalen?token=` (Mollie-betaling pas bij klikken, webhook `kind: "request"`).
  Annuleren tot `cancellationCutoffHours` vooraf, met automatische terugbetaling.
- **Vaste plek** (tabel `subscriptions`): elke week of om de week hetzelfde dagdeel, vanaf een
  zelfgekozen startdatum, zonder einddatum.
  - "Om de week" telt vanaf de eigen startdatum van de band, niet vanaf weeknummers
    (`src/lib/schedule.ts`). Twee bands kunnen zo om en om hetzelfde dagdeel delen.
  - **Vooraf betalen met verrekening** (besluit bestuur 21 okt 2026,
    `docs/PLAN-vooraf-met-verrekening.md`): de vaste plek is direct actief zonder betaling.
    De cron zet de rekening voor een periode van 4 weken (`periodWeeks`) klaar
    `subscriptionInvoiceDaysBefore` (7) dagen voor de periode (`src/lib/billing.ts`): alle
    keren behalve wat al geannuleerd is, x prijs per keer (= price_cents min opslag, gedeeld
    door sessionsPerPeriod), + altijd de volle opslag, - tegoed (keren geannuleerd nadat hun
    periode al gefactureerd was; `subscription_swaps.credited_in`, migratie 021). Factuurregel
    in `subscription_payments` (sessions_held, credit_cents e.a.). 0 euro = "waived".
  - Geen automatische incasso. Herinnering (+7 dagen), laatste waarschuwing (7 dagen voor
    het einde), en de vaste plek **vervalt** als er na de vervaltermijn nog niet betaald is
    (instelbaar 7-21 dagen, standaard 21: mails op dag 7 en 14).
  - **Annuleren en verzetten** van één keer door de band: tot de afmeldtermijn (instelbaar,
    standaard 72 uur, settings `payment_terms.cancelHours`); losse boekingen houden
    `cancellationCutoffHours` (48). Annuleren zonder maximum; rij in `subscription_swaps`
    zonder nieuwe datum. Geannuleerd (band) en vrijgegeven (beheer, `by_admin`) worden niet
    gerekend of verrekend. Een al verzette keer kan de band niet annuleren.
  - Verplaatsen: elk bandlid, tot 14 dagen later, 2x per periode (annuleringen tellen niet
    mee). Een verzette keer wordt gerekend. Beheer kan terugdraaien.
  - Opzeggen door de band: slot loopt door t/m de laatste betaalde periode. Door beheer:
    direct vrij. Openstaand tegoed staat in de melding aan het bestuur (handmatig terug).
    `subscriptions.bill_until` (migratie 019) wordt niet meer gebruikt.
  - Bands zien hun planning een jaar vooruit in de kalender.
  - **Korting** per vaste plek (bijv. halve prijs voor een korte repetitie): beheer zet hem
    aan/uit met een percentage en reden (`subscriptions.discount_percent`/`discount_note`,
    migratie 023, `/api/admin/subscriptions/[id]/discount`). Alleen op de repetities, niet op
    de opslag. Zit verwerkt in `price_cents`, dus de facturatie hoeft er niets van te weten;
    een tariefwijziging "op bestaande plekken" houdt de korting. Optioneel wordt een al
    verstuurde, onbetaalde rekening herberekend en krijgt de band een aangepaste rekening.
- **Opslagruimte**: ruimtes 2, 3 en 4 (1 en 5 zijn van Soulex), alleen bij een vaste plek, per
  periode van 4 weken, altijd het volle bedrag.
- **Alleen leden** kunnen boeken. Nieuwe bands tekenen eerst een contract en betalen borg
  (buiten het systeem); pas daarna keurt beheer de aanvraag goed. Sleutels zijn fysiek
  geregeld; beheer houdt alleen een overzicht bij (tab Sleutels, tabel `keys`, migratie 020,
  `holder` = bandnaam uit de ledenlijst of vrije tekst). Sleutel- en alarmtagnummers nooit in
  de repo zetten (ook niet in migraties of voorbeelddata).
- **Sleuteloverdracht losse boekingen** (`src/lib/keyLoans.ts`, migratie 024): bij elke
  bevestigde losse boeking (webhook of beheer) en annulering krijgt settings `key_recipients`
  een mail. Band zonder sleutel (`holder` = bandnaam, of "Band (..)") krijgt een vrije sleutel
  toegewezen: `status` uitgegeven + `keys.loan_booking_id`; "Terug" in tab Sleutels maakt hem
  weer vrij. Bij annuleren schuift de uitlening door naar een volgende boeking van de band.
  Lege lijst = uit. Mag een boeking nooit laten mislukken.
- **Testband** (`src/lib/testBand.ts`, settings `test_band` {band, email}): meldingen over die
  band (`orgRecipientsFor`, sleuteloverdracht) gaan alleen naar het testadres, met een
  testregel; de band telt niet mee voor De Borgh (Zalenplanner en mails). Een losse boeking
  op de site is voor de testband gratis (`isFreeTestBooking`: bandnaam én testadres moeten
  kloppen), zonder Mollie. Boekingen bezetten wel echt een dagdeel.
- Te laat afzeggen of niet komen bij een vaste plek wordt gewoon gerekend. Bouw geen andere
  verrekening zonder besluit van het bestuur.

## De Borgh (verhuurder)

De Borgh wil weten **wanneer** er iemand in de ruimte is, niet wie (in verband met calamiteiten).
Ze hebben een eigen zalenplanner (VirtueelPlein MRBS, `deborghbudel.nl/mrbs`, ruimte 0.37 =
`room=2`) zonder API of iCal-import.

- Beheer kan daar na inloggen reserveringen **toevoegen**, maar niet verwijderen: verwijderen
  gaat via mail of telefoon naar De Borgh.
- Tab Zalenplanner (`src/lib/borghSync.ts`) is een werklijst per bezet dagdeel: reeksen
  (`sub:`) en afwijkingen per datum (`extra:`, `vrij:`). Een knop opent hun formulier met
  datum en tijd ingevuld.
- Vrijgekomen tijden kunnen automatisch naar De Borgh gemaild worden, standaard **uit**
  (settings `borgh_auto`): gaat het om vandaag, dan meteen bij de annulering
  (`noteBorghChanges`); anders de volgende ochtend in één mail (cron `/api/cron/borgh/ochtend`).
  Tekst instelbaar (settings `borgh_mail_text`).
- Hun planner niet automatisch invullen met een bot (inloggen namens iemand, breekbaar,
  waarschijnlijk tegen hun voorwaarden).

## Techniek

- Next.js 16 (App Router) + TypeScript + Tailwind v4. In `globals.css` is het `blue`-palet
  overschreven met Soulex-petrol; accentkleur `soulex-orange`. Koppen in Zilla Slab
  (`--font-slab`), tekst in Geist.
- **Supabase** (Postgres): alleen server-side met de service-role key, RLS staat aan op alle
  tabellen. Migraties staan in `supabase/migrations/` en worden **met de hand** uitgevoerd in
  de Supabase SQL Editor (er is geen CLI-koppeling). Een nieuwe migratie dus altijd melden.
- **Mollie** voor betalingen (nog in testmodus). Webhooks: `/api/webhooks/mollie` (losse
  boekingen) en `/api/webhooks/mollie-subscription` (periodes). Mollie volgt geen redirects
  bij webhooks, dus `/api` nooit doorsturen.
- **Resend** voor mail vanaf `beheer@soulex.nl`. Altijd via `send()` in `src/lib/email.ts`
  (voegt het logo toe). Mails na een al uitgevoerde actie via `sendSafely`, zodat een
  mislukte mail de actie niet terugdraait.
- **Vercel** (team van de vereniging, Hobby). Push naar `main` = deploy. Hobby: elke cronjob
  draait hooguit 1x per dag, daarom aparte paden per tijdstip in `vercel.json`.
- Instellingen die beheer zelf wijzigt staan in tabel `settings` (met log in
  `settings_history`). Keys: `tariffs`, `whatsapp_templates`, `payment_terms` (graceDays, cancelHours),
  `invoicing` (enabled, fromDate: hoofdschakelaar rekeningen, standaard uit), `borgh_email`,
  `borgh_auto`, `borgh_mail_text`, `fiscal_year` (startmaand boekjaar), `booking_horizon` (weeks), `mail_log` (verzendlog van de
  cron, `src/lib/mailLog.ts`, geschreven door de cron), `join_request_recipients`
  (ontvangers "Lid worden"-aanvragen; leeg = tabel `notification_recipients`). `src/config.ts` bevat de standaardwaarden.
- Beheerders loggen in met een eigen account (`admin_users`, HMAC-sessiecookie). Bands loggen
  in met een magic link per mail (alleen e-mailadres).

## Werkafspraken

- **De repo is openbaar.** Nooit wachtwoorden, sleutels of persoonsgegevens committen.
  `TOEGANG.md` en `*.docx` blijven lokaal (staan in `.gitignore`).
- Na elke wijziging: `npx tsc --noEmit`, `npx eslint <bestanden>` en `npx next build`.
- Voor tests tegen de database: de lokale `.env.local` wijst naar de **live** database.
  Alleen lezen, tenzij expliciet anders afgesproken.
- Gegevens definitief verwijderen doet de beheerder zelf (SQL Editor), niet de assistent.
- Documentatie bijwerken bij gedragswijzigingen: `HANDLEIDING.md` (voor bands),
  `BESTUUR.md` (voor het bestuur), `README.md` (techniek).
- Windows: Python schrijft CRLF; gebruik `newline='\n'` bij scriptmatige bewerkingen.
