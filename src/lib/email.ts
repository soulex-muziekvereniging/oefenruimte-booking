import { Resend } from "resend";
import { getJoinRequestRecipients, getOrgRecipients } from "./notifications";
import { orgRecipientsFor, testBandNote } from "./testBand";
import { INVITE_TTL_DAYS } from "./adminSession";
import { formatRhythm } from "./schedule";
import { getPaymentTerms } from "./paymentTerms";
import { sessionPriceCents } from "./billing";
import { getTariffs } from "./tariffs";
import { config } from "@/config";
import {
  Booking,
  Subscription,
  MembershipRequest,
  SubscriptionPayment,
} from "./supabase";

function dagdeelLabel(dagdeelId: string): string {
  return config.dagdelen.find((d) => d.id === dagdeelId)?.label.toLowerCase() ?? dagdeelId;
}

const resend = new Resend(process.env.RESEND_API_KEY!);

// Resend gooit geen exception bij een mislukte verzending maar geeft {error} terug -
// zonder deze check mislukt een mail stil en denkt de aanroeper dat hij verstuurd is.
// Elke mail krijgt bovenaan het Soulex-logo, zodat bands meteen zien van wie hij komt.
function withBranding(html: string): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL!;
  return `
    <div style="max-width: 600px; margin: 0 auto; padding: 16px 0 12px; border-bottom: 3px solid #f66a10;">
      <img src="${appUrl}/soulex-wordmark.png" alt="Soulex" width="140" style="display: block; height: auto;">
    </div>
    ${html}`;
}

async function send(payload: Parameters<typeof resend.emails.send>[0]) {
  if ("html" in payload && typeof payload.html === "string") {
    payload = { ...payload, html: withBranding(payload.html) };
  }
  const { error } = await resend.emails.send(payload);
  if (error) throw new Error(`E-mail versturen mislukt: ${error.message}`);
}

// Voor mails ná een al doorgevoerde wijziging: een mislukte mail mag de actie zelf niet
// alsnog laten mislukken, maar moet wel zichtbaar zijn in de Vercel-logs.
export async function sendSafely(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (err) {
    console.error(`[e-mail] ${label} mislukt:`, err);
  }
}

// Voor situaties die een mens moet oppakken (bv. een betaling die binnenkwam voor een
// inmiddels vergeven slot) - komt bij dezelfde ontvangers als de boekingsmeldingen.
export async function sendAdminAlertToOrg(subject: string, message: string) {
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: await getOrgRecipients(),
    subject: `Actie nodig: ${subject}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Actie nodig</h2>
        <p>${message}</p>
      </div>
    `,
  });
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr + "T00:00:00");
  return date.toLocaleDateString("nl-NL", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function formatTime(timeStr: string): string {
  return timeStr.slice(0, 5);
}

function formatPrice(cents: number): string {
  return `€${(cents / 100).toFixed(2).replace(".", ",")}`;
}

// "elke maandagavond" of "om de week op maandagavond".
function formatWeekdayDagdeel(subscription: Subscription): string {
  return formatRhythm(subscription);
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatPeriod(periodPayment: Pick<SubscriptionPayment, "period_start" | "period_end">): string {
  const short = (d: string) =>
    new Date(d + "T00:00:00").toLocaleDateString("nl-NL", { day: "numeric", month: "short" });
  return `${short(periodPayment.period_start)} t/m ${short(periodPayment.period_end)}`;
}

// De factuurregels van een periode (alleen het bedrag bij oude periodes zonder regels).
function invoiceTable(p: SubscriptionPayment): string {
  if (typeof p.sessions_held !== "number" || typeof p.session_price_cents !== "number") {
    return `<p>Bedrag: <strong>${formatPrice(p.amount_cents)}</strong></p>`;
  }
  const cell = "padding: 8px; border: 1px solid #ddd;";
  const rows = [
    `<tr><td style="${cell}">${p.sessions_held}× repetitie à ${formatPrice(p.session_price_cents)}${p.sessions_cancelled ? ` (${p.sessions_cancelled}× al geannuleerd, niet gerekend)` : ""}</td><td style="${cell} text-align: right;">${formatPrice(p.sessions_held * p.session_price_cents)}</td></tr>`,
    p.storage_cents
      ? `<tr><td style="${cell}">Opslagruimte</td><td style="${cell} text-align: right;">${formatPrice(p.storage_cents)}</td></tr>`
      : "",
    p.credit_cents
      ? `<tr><td style="${cell}">Verrekend: ${p.credit_sessions}× geannuleerd in een eerdere periode</td><td style="${cell} text-align: right;">-${formatPrice(p.credit_cents)}</td></tr>`
      : "",
    `<tr><td style="${cell} font-weight: bold;">Totaal</td><td style="${cell} text-align: right; font-weight: bold;">${formatPrice(p.amount_cents)}</td></tr>`,
  ];
  return `<table style="border-collapse: collapse; width: 100%; margin: 16px 0;">${rows.join("")}</table>`;
}

// Betaallink voor een losse boeking met betaalverzoek (beheer heeft hem ingepland).
export function payBookingUrl(booking: Booking): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL!;
  return `${appUrl}/boeking/betalen?token=${booking.pay_token}&direct=1`;
}

export async function sendConfirmationEmail(
  booking: Booking,
  extraRecipients: string[] = [],
  paidBy: string | null = null,
  // De band heeft nog geen sleutel: de sleutelbeheerder is ingelicht (src/lib/keyLoans.ts).
  noKey = false
) {
  const payDue = booking.payment_status === "open" && !!booking.pay_token;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL!;
  const cancelUrl = `${appUrl}/booking/cancel?id=${booking.id}&token=${booking.cancel_token}`;
  const recipients = Array.from(
    new Set([booking.contact_email, ...extraRecipients])
  );

  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: recipients,
    subject: `Bevestiging: ${config.roomName} op ${formatDate(booking.slot_date)}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Boeking bevestigd!</h2>
        <p>Hallo ${booking.contact_name},</p>
        <p>De boeking voor <strong>${booking.band_name}</strong> is bevestigd.</p>

        <table style="border-collapse: collapse; width: 100%; margin: 20px 0;">
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Ruimte</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${config.roomName}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Datum</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${formatDate(booking.slot_date)}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Tijd</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${formatTime(booking.slot_start_time)} - ${formatTime(booking.slot_end_time)}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Geboekt door</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${booking.contact_name} (${booking.contact_email})</td>
          </tr>
          ${
            paidBy
              ? `<tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Betaald door</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${paidBy}</td>
          </tr>`
              : ""
          }
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">${payDue ? "Nog te betalen" : "Betaald"}</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${formatPrice(booking.price_cents)}</td>
          </tr>
        </table>
${
  payDue
    ? `
        <p>De ruimte staat voor jullie vast. Wil je het bedrag betalen via onderstaande knop?</p>
        <p><a href="${payBookingUrl(booking)}" style="display:inline-block;padding:10px 20px;background:#175670;color:#fff;border-radius:6px;text-decoration:none;">Betalen — ${formatPrice(booking.price_cents)}</a></p>
        ${ONE_PAYMENT_NOTE}`
    : ""
}
${
  noKey
    ? `
        <p><strong>Sleutel:</strong> jullie hebben nog geen sleutel van de oefenruimte. De
        sleutelbeheerder neemt contact met je op om de sleutel te regelen.</p>`
    : ""
}
        <p>Moet je annuleren? Dat kan tot uiterlijk ${config.cancellationCutoffHours} uur van tevoren via onderstaande link:</p>
        <p><a href="${cancelUrl}">Boeking annuleren</a></p>

        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

export async function sendBookingNotificationToOrg(booking: Booking) {
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: await orgRecipientsFor(booking.band_name),
    subject: `Nieuwe boeking: ${booking.band_name} - ${formatDate(booking.slot_date)}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Nieuwe boeking ontvangen</h2>
        ${await testBandNote(booking.band_name)}
        <p>Er is een nieuwe boeking bevestigd en betaald:</p>

        <table style="border-collapse: collapse; width: 100%; margin: 20px 0;">
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Band</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${booking.band_name}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Contact</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${booking.contact_name} (${booking.contact_email})</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Telefoon</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${booking.contact_phone || "-"}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Datum</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${formatDate(booking.slot_date)}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Tijd</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${formatTime(booking.slot_start_time)} - ${formatTime(booking.slot_end_time)}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Betaald</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${formatPrice(booking.price_cents)}</td>
          </tr>
        </table>
      </div>
    `,
  });
}

export async function sendCancellationNotification(booking: Booking, refunded: boolean) {
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: await orgRecipientsFor(booking.band_name),
    subject: `Annulering: ${booking.band_name} - ${formatDate(booking.slot_date)}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Boeking geannuleerd</h2>
        ${await testBandNote(booking.band_name)}
        <p>De volgende boeking is geannuleerd${refunded ? " en er is een refund gestart" : ""}:</p>

        <table style="border-collapse: collapse; width: 100%; margin: 20px 0;">
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Band</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${booking.band_name}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Contact</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${booking.contact_name} (${booking.contact_email})</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Datum</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${formatDate(booking.slot_date)}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Tijd</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${formatTime(booking.slot_start_time)} - ${formatTime(booking.slot_end_time)}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Bedrag</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${formatPrice(booking.price_cents)}</td>
          </tr>
        </table>

        <p>${
          refunded
            ? "De refund wordt automatisch verwerkt via Mollie."
            : "Er is niets via Mollie teruggestort (niet online betaald, of terugstorten is overgeslagen)."
        }</p>
      </div>
    `,
  });
}

export async function sendBookingCancelledConfirmationEmail(
  booking: Booking,
  refunded: boolean,
  extraRecipients: string[] = []
) {
  const recipients = Array.from(new Set([booking.contact_email, ...extraRecipients]));

  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: recipients,
    subject: `Geannuleerd: ${config.roomName} op ${formatDate(booking.slot_date)}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Boeking geannuleerd</h2>
        <p>Hallo,</p>
        <p>De boeking van <strong>${booking.band_name}</strong> op <strong>${formatDate(booking.slot_date)}</strong>
        (${formatTime(booking.slot_start_time)} - ${formatTime(booking.slot_end_time)}) is geannuleerd.</p>
        <p>${
          refunded
            ? `Het bedrag van ${formatPrice(booking.price_cents)} wordt teruggestort; dat duurt meestal een paar werkdagen.`
            : "Er wordt niets teruggestort."
        }</p>
        <p>Klopt dit niet? Mail dan naar <a href="mailto:${config.organizationEmail}">${config.organizationEmail}</a>.</p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

export async function sendSubscriptionConfirmationEmail(
  subscription: Subscription,
  extraRecipients: string[] = [],
  paidBy: string | null = null
) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL!;
  const cancelUrl = `${appUrl}/subscription/cancel?id=${subscription.id}&token=${subscription.cancel_token}`;
  const recipients = Array.from(
    new Set([subscription.contact_email, ...extraRecipients])
  );
  const { graceDays, cancelHours } = await getPaymentTerms();
  const perSession = sessionPriceCents(subscription, await getTariffs());

  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: recipients,
    subject: `Vaste reservering bevestigd: ${config.roomName} ${formatWeekdayDagdeel(subscription)}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Vaste reservering bevestigd!</h2>
        <p>Hallo ${subscription.contact_name},</p>
        <p><strong>${capitalize(formatWeekdayDagdeel(subscription))}</strong> is van <strong>${subscription.band_name}</strong>,
        vanaf ${formatDate(subscription.start_date)}. Zolang jullie op tijd betalen, blijft dat
        tijdslot voor jullie gereserveerd - we geven het niet aan een andere band.</p>

        <table style="border-collapse: collapse; width: 100%; margin: 20px 0;">
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Ruimte</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${config.roomName}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Dagdeel</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${capitalize(formatWeekdayDagdeel(subscription))}</td>
          </tr>
          ${
            subscription.storage_unit
              ? `<tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Opslagruimte</td>
            <td style="padding: 8px; border: 1px solid #ddd;">Ruimte ${subscription.storage_unit} (zit in het bedrag per ${config.periodWeeks} weken)</td>
          </tr>`
              : ""
          }
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Aangevraagd door</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${subscription.contact_name} (${subscription.contact_email})</td>
          </tr>
          ${
            paidBy
              ? `<tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Betaald door</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${paidBy}</td>
          </tr>`
              : ""
          }
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Bedrag per ${config.periodWeeks} weken</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${formatPrice(subscription.price_cents)}</td>
          </tr>
        </table>

        <p>Jullie betalen <strong>vooraf per ${config.periodWeeks} weken</strong>: een week voor
        elke periode krijgen jullie een rekening per e-mail (${formatPrice(perSession)} per
        keer${subscription.storage_unit ? ", plus de opslagruimte" : ""}). Er wordt niets
        automatisch afgeschreven.</p>
        <p>Kan een keer niet? In "Mijn boekingen" kunnen jullie een repetitie tot
        <strong>${cancelHours} uur van tevoren</strong> verzetten of annuleren. Een geannuleerde
        keer wordt gekort op de volgende rekening. Later annuleren of niet komen wordt wel
        gerekend.</p>
        <p>Is een rekening ${graceDays} dagen na verzending nog niet betaald, dan vervalt de
        vaste plek en komt het dagdeel vrij voor een andere band.</p>

        <p>Let op: de eenmalige borg voor de sleutel wordt apart geregeld, zie
        <a href="mailto:${config.organizationEmail}">${config.organizationEmail}</a>.</p>

        <p>Wil je de vaste reservering stopzetten? Klik dan op onderstaande link:</p>
        <p><a href="${cancelUrl}">Vaste reservering opzeggen</a></p>

        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

export async function sendSubscriptionNotificationToOrg(subscription: Subscription) {
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: await orgRecipientsFor(subscription.band_name),
    subject: `Nieuwe vaste reservering: ${subscription.band_name} - ${formatWeekdayDagdeel(subscription)}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Nieuwe vaste reservering</h2>
        ${await testBandNote(subscription.band_name)}
        <p>Er is een nieuwe vaste reservering aangevraagd. Die is direct actief; de band
        betaalt vooraf per ${config.periodWeeks} weken, de eerste rekening gaat een week voor de
        startdatum uit (of meteen, als die eerder is).</p>

        <table style="border-collapse: collapse; width: 100%; margin: 20px 0;">
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Band</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${subscription.band_name}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Contact</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${subscription.contact_name} (${subscription.contact_email})</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Telefoon</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${subscription.contact_phone || "-"}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Dagdeel</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${capitalize(formatWeekdayDagdeel(subscription))}</td>
          </tr>
          ${
            subscription.storage_unit
              ? `<tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Opslagruimte</td>
            <td style="padding: 8px; border: 1px solid #ddd;">Ruimte ${subscription.storage_unit} (zit in het bedrag per ${config.periodWeeks} weken)</td>
          </tr>`
              : ""
          }
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Bedrag per ${config.periodWeeks} weken</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${formatPrice(subscription.price_cents)}</td>
          </tr>
        </table>

        <p>Denk aan de sleuteloverdracht en borg (buiten dit systeem om, zie BESTUUR.md).</p>
      </div>
    `,
  });
}

export async function sendMembershipRequestNotificationToOrg(
  request: MembershipRequest
) {
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: await getJoinRequestRecipients(),
    subject: `Nieuw lidmaatschapsverzoek: ${request.band_name}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Nieuw lidmaatschapsverzoek</h2>
        <p>Een band die nog geen lid is, wil kunnen boeken:</p>

        <table style="border-collapse: collapse; width: 100%; margin: 20px 0;">
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Band</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${request.band_name}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Contact</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${request.contact_name} (${request.contact_email})</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Telefoon</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${request.contact_phone || "-"}</td>
          </tr>
        </table>

        <p>Beoordeel dit verzoek in het beheerpaneel onder "Aanvragen".</p>
      </div>
    `,
  });
}

export async function sendMyBookingsLinkEmail(email: string, link: string) {
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: email,
    subject: `Jouw boekingen bij ${config.roomName}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Jouw boekingen</h2>
        <p>Klik op onderstaande link om je boekingen en vaste reservering te bekijken en te beheren.
        Deze link is 30 minuten geldig.</p>
        <p><a href="${link}">Bekijk mijn boekingen</a></p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

export async function sendAdminPasswordResetEmail(email: string, link: string) {
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: email,
    subject: `Wachtwoord instellen voor het beheerpaneel`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Wachtwoord instellen</h2>
        <p>Klik op onderstaande link om een (nieuw) wachtwoord in te stellen voor het
        beheerpaneel van ${config.roomName}. Deze link is 30 minuten geldig.</p>
        <p><a href="${link}">Wachtwoord instellen</a></p>
        <p>Heb je dit niet aangevraagd? Dan kun je deze e-mail negeren.</p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

// Uitnodiging voor een nieuwe beheerder (src/lib/adminInvite.ts).
export async function sendAdminInviteEmail(email: string, link: string) {
  const loginUrl = `${process.env.NEXT_PUBLIC_APP_URL!}/admin/login`;
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: email,
    subject: `Uitnodiging: beheer van ${config.roomName}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Je bent beheerder van ${config.roomName}</h2>
        <p>Hallo,</p>
        <p>${config.organizationName} heeft je toegevoegd als beheerder van de boekingssite van de
        oefenruimte. Kies eerst zelf een wachtwoord:</p>
        <p><a href="${link}" style="display:inline-block;padding:10px 20px;background:#175670;color:#fff;border-radius:6px;text-decoration:none;">Wachtwoord kiezen</a></p>
        <p>Deze link is ${INVITE_TTL_DAYS} dagen geldig. Daarna log je in met dit e-mailadres op
        <a href="${loginUrl}">${loginUrl}</a>. Link verlopen? Kies daar "Wachtwoord vergeten".</p>
        <p>Verwacht je deze mail niet? Dan kun je hem negeren.</p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

// In elke betaalmail: die gaat naar alle bandleden, dus geruststellen dat er maar één
// keer betaald kan worden (de betaalpagina toont "al betaald" zodra iemand betaald heeft).
const ONE_PAYMENT_NOTE = `<p style="color: #555; font-size: 14px;">Deze mail gaat naar alle
  bandleden. Er kan maar <strong>één keer</strong> betaald worden: heeft een ander bandlid al
  betaald, dan zie je dat meteen als je op de knop drukt. Dubbel betalen kan dus niet.</p>`;

function payPeriodUrl(periodPayment: SubscriptionPayment): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL!;
  // direct=1: de pagina stuurt meteen door naar iDEAL (en maakt dan pas de betaling aan,
  // zodat de link uit de mail niet verloopt).
  return `${appUrl}/vaste-reservering/betalen?token=${periodPayment.pay_token}&direct=1`;
}

export async function sendPeriodPaymentConfirmationEmail(
  subscription: Subscription,
  periodPayment: SubscriptionPayment,
  extraRecipients: string[] = [],
  paidBy: string | null = null
) {
  const recipients = Array.from(new Set([subscription.contact_email, ...extraRecipients]));

  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: recipients,
    subject: `Betaald — ${formatWeekdayDagdeel(subscription)}, ${formatPeriod(periodPayment)}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Betaling ontvangen</h2>
        <p>Hoi ${subscription.contact_name},</p>
        <p>De periode ${formatPeriod(periodPayment)} van <strong>${subscription.band_name}</strong>
        is betaald (${formatPrice(periodPayment.amount_cents)}${paidBy ? `, door ${paidBy}` : ""}). Dank je wel!</p>
        <p>De volgende rekening krijgen jullie automatisch per e-mail, een week voor de
        volgende periode.</p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

export async function sendPeriodPaymentRequestEmail(
  subscription: Subscription,
  periodPayment: SubscriptionPayment,
  extraRecipients: string[] = [],
  // Gezet als het bedrag van een al verstuurde rekening is aangepast (bijv. korting):
  // de uitleg die erbij moet. Dezelfde betaallink blijft geldig, met het nieuwe bedrag.
  correction: string | null = null
) {
  const recipients = Array.from(new Set([subscription.contact_email, ...extraRecipients]));

  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: recipients,
    subject: `${correction ? "Aangepaste rekening" : "Rekening"} oefenruimte ${subscription.band_name}: ${formatPeriod(periodPayment)}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>${correction ? "Aangepaste rekening" : "Rekening voor de komende periode"}</h2>
        <p>Hoi ${subscription.contact_name},</p>
        ${correction ? `<p>${escapeHtml(correction)} Deze rekening vervangt de vorige; betaal alleen het bedrag hieronder.</p>` : ""}
        <p>Hier is de rekening van <strong>${subscription.band_name}</strong> voor
        ${formatWeekdayDagdeel(subscription)} in de periode ${formatPeriod(periodPayment)}.</p>
        ${invoiceTable(periodPayment)}
        <p>Betaal vóór <strong>${formatDate(periodPayment.grace_until)}</strong>, dan blijft de
        vaste plek gewoon van jullie.</p>
        <p><a href="${payPeriodUrl(periodPayment)}" style="display:inline-block;padding:10px 20px;background:#175670;color:#fff;border-radius:6px;text-decoration:none;">Periode betalen — ${formatPrice(periodPayment.amount_cents)}</a></p>
        ${ONE_PAYMENT_NOTE}
        <p>Even niet doorgaan of lukt het niet? Laat het weten, dan zoeken we samen een oplossing.</p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

export async function sendPeriodReminderEmail(
  subscription: Subscription,
  periodPayment: SubscriptionPayment,
  extraRecipients: string[] = []
) {
  const recipients = Array.from(new Set([subscription.contact_email, ...extraRecipients]));

  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: recipients,
    subject: `Herinnering: periode ${subscription.band_name} nog niet betaald`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Even een herinnering</h2>
        <p>Hoi ${subscription.contact_name},</p>
        <p>We zagen de betaling voor de periode ${formatPeriod(periodPayment)}
        (${formatWeekdayDagdeel(subscription)}) nog niet binnenkomen. Geen paniek - betaal je
        vóór <strong>${formatDate(periodPayment.grace_until)}</strong>, dan blijft het tijdslot gewoon van jullie.</p>
        <p><a href="${payPeriodUrl(periodPayment)}" style="display:inline-block;padding:10px 20px;background:#175670;color:#fff;border-radius:6px;text-decoration:none;">Periode betalen — ${formatPrice(periodPayment.amount_cents)}</a></p>
        ${ONE_PAYMENT_NOTE}
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

export async function sendPeriodGraceWarningEmail(
  subscription: Subscription,
  periodPayment: SubscriptionPayment,
  extraRecipients: string[] = []
) {
  const recipients = Array.from(new Set([subscription.contact_email, ...extraRecipients]));

  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: recipients,
    subject: `Nog even: ${formatWeekdayDagdeel(subscription)} staat tot ${formatDate(periodPayment.grace_until)} voor jullie klaar`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Laatste kans om het tijdslot te behouden</h2>
        <p>Hoi ${subscription.contact_name},</p>
        <p>We hebben de betaling voor ${subscription.band_name} (${formatPeriod(periodPayment)})
        nog steeds niet ontvangen. We houden <strong>${formatWeekdayDagdeel(subscription)}</strong> nog vast
        <strong>tot en met ${formatDate(periodPayment.grace_until)}</strong>. Daarna geven we het tijdslot vrij
        aan een andere band, en is het dit jaar niet meer opnieuw te claimen.</p>
        <p><a href="${payPeriodUrl(periodPayment)}" style="display:inline-block;padding:10px 20px;background:#175670;color:#fff;border-radius:6px;text-decoration:none;">Periode betalen — ${formatPrice(periodPayment.amount_cents)}</a></p>
        ${ONE_PAYMENT_NOTE}
        <p>Lukt het niet of stopt de band ermee? Mail even naar
        <a href="mailto:${config.organizationEmail}">${config.organizationEmail}</a>, dan zoeken we een oplossing.</p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

export async function sendPeriodLapsedEmail(
  subscription: Subscription,
  extraRecipients: string[] = []
) {
  const recipients = Array.from(new Set([subscription.contact_email, ...extraRecipients]));

  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: recipients,
    subject: `${formatWeekdayDagdeel(subscription)} is vrijgegeven`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Tijdslot vrijgegeven</h2>
        <p>Hoi ${subscription.contact_name},</p>
        <p>We hebben geen betaling ontvangen voor ${subscription.band_name}, dus
        <strong>${formatWeekdayDagdeel(subscription)}</strong> staat weer open voor andere bands.</p>
        <p>Jullie zijn niets kwijt: losse dagdelen boeken kan gewoon, en komt er weer een vast
        tijdslot vrij, dan kunnen jullie het opnieuw aanvragen.</p>
        <p>Zit er iets anders achter? Laat het ons weten via
        <a href="mailto:${config.organizationEmail}">${config.organizationEmail}</a>.</p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

export async function sendPeriodLapsedNotificationToOrg(subscription: Subscription) {
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: await orgRecipientsFor(subscription.band_name),
    subject: `Vaste reservering vervallen (niet betaald): ${subscription.band_name}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Vaste reservering vervallen wegens niet-betalen</h2>
        ${await testBandNote(subscription.band_name)}
        <p><strong>${subscription.band_name}</strong> (${subscription.contact_name},
        ${subscription.contact_email}) heeft de periode niet op tijd betaald. Hun dagdeel
        (${formatWeekdayDagdeel(subscription)}) is vrijgegeven en weer beschikbaar.</p>
        <p>De eenmalige borg blijft ongewijzigd staan (hoort bij het lidmaatschap, niet bij dit
        tijdslot) - alleen relevant als deze band de vereniging helemaal verlaat.</p>
      </div>
    `,
  });
}

export async function sendSwapConfirmationEmail(
  subscription: Subscription,
  originalDate: string,
  newDate: string,
  newDagdeelId: string,
  extraRecipients: string[] = []
) {
  const recipients = Array.from(new Set([subscription.contact_email, ...extraRecipients]));

  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: recipients,
    subject: `Repetitie verplaatst: ${subscription.band_name}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Repetitie verplaatst</h2>
        <p>Hoi ${subscription.contact_name},</p>
        <p>Jullie repetitie op <strong>${formatDate(originalDate)}</strong> is verplaatst naar
        <strong>${formatDate(newDate)} (${dagdeelLabel(newDagdeelId)})</strong>. Jullie vaste
        ${formatWeekdayDagdeel(subscription)} blijft verder gewoon van jullie.</p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

// Beheer heeft één repetitie van een vaste reservering vrijgegeven (de band komt die keer
// niet); de vaste reservering zelf loopt gewoon door.
export async function sendRepetitionReleasedEmail(
  subscription: Subscription,
  originalDate: string,
  extraRecipients: string[] = []
) {
  const recipients = Array.from(new Set([subscription.contact_email, ...extraRecipients]));
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: recipients,
    subject: `Repetitie vervalt: ${subscription.band_name}, ${formatDate(originalDate)}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Repetitie vervalt deze keer</h2>
        <p>Hoi ${subscription.contact_name},</p>
        <p>Zoals afgesproken vervalt jullie repetitie op <strong>${formatDate(originalDate)}</strong>;
        het dagdeel is vrijgegeven en deze keer hoeven jullie niet te betalen (stond hij al op
        een rekening, dan wordt hij op de volgende rekening gekort). Jullie vaste
        ${formatWeekdayDagdeel(subscription)} blijft verder gewoon van jullie.</p>
        <p>Klopt dit niet? Mail dan naar
        <a href="mailto:${config.organizationEmail}">${config.organizationEmail}</a>.</p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

// De band heeft zelf één repetitie van de vaste plek geannuleerd (binnen de afmeldtermijn).
export async function sendRepetitionCancelledEmail(
  subscription: Subscription,
  date: string,
  extraRecipients: string[] = []
) {
  const recipients = Array.from(new Set([subscription.contact_email, ...extraRecipients]));
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: recipients,
    subject: `Repetitie geannuleerd: ${subscription.band_name}, ${formatDate(date)}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Repetitie geannuleerd</h2>
        <p>Hoi ${subscription.contact_name},</p>
        <p>Jullie repetitie op <strong>${formatDate(date)}</strong> is geannuleerd. Deze keer
        hoeven jullie niet te betalen: stond hij al op een rekening, dan wordt hij op de
        volgende rekening gekort. Het dagdeel is vrij voor andere bands. Jullie vaste
        ${formatWeekdayDagdeel(subscription)} blijft verder gewoon van jullie.</p>
        <p>Deze mail gaat naar alle bandleden. Klopt dit niet? Mail dan naar
        <a href="mailto:${config.organizationEmail}">${config.organizationEmail}</a>.</p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

export async function sendRepetitionCancelledNotificationToOrg(subscription: Subscription, date: string) {
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: await orgRecipientsFor(subscription.band_name),
    subject: `Repetitie geannuleerd: ${subscription.band_name}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Repetitie geannuleerd</h2>
        ${await testBandNote(subscription.band_name)}
        <p><strong>${subscription.band_name}</strong> komt niet op ${formatDate(date)}
        (${formatWeekdayDagdeel(subscription)}). Het dagdeel is vrij voor losse boekingen; deze
        keer wordt niet gerekend (of verrekend op de volgende rekening).</p>
      </div>
    `,
  });
}

export async function sendSwapNotificationToOrg(
  subscription: Subscription,
  originalDate: string,
  newDate: string,
  newDagdeelId: string
) {
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: await orgRecipientsFor(subscription.band_name),
    subject: `Repetitie verplaatst: ${subscription.band_name}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Repetitie verplaatst</h2>
        ${await testBandNote(subscription.band_name)}
        <p><strong>${subscription.band_name}</strong> heeft de repetitie van
        ${formatDate(originalDate)} verplaatst naar
        ${formatDate(newDate)} (${dagdeelLabel(newDagdeelId)}).</p>
      </div>
    `,
  });
}

export async function sendSubscriptionCancellationNotification(
  subscription: Subscription,
  credit: { sessions: number; cents: number } = { sessions: 0, cents: 0 }
) {
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: await orgRecipientsFor(subscription.band_name),
    subject: `Vaste reservering opgezegd: ${subscription.band_name} - ${formatWeekdayDagdeel(subscription)}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Vaste reservering opgezegd</h2>
        ${await testBandNote(subscription.band_name)}
        <p>De volgende vaste reservering is opgezegd. Er worden geen betaalverzoeken meer verstuurd.</p>

        <table style="border-collapse: collapse; width: 100%; margin: 20px 0;">
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Band</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${subscription.band_name}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Contact</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${subscription.contact_name} (${subscription.contact_email})</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Dagdeel</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${capitalize(formatWeekdayDagdeel(subscription))}</td>
          </tr>
        </table>

        ${
          credit.cents > 0
            ? `<p style="padding: 10px; background: #fff7e6; border: 1px solid #f0c36d; border-radius: 6px;"><strong>Tegoed terugbetalen:</strong> ${credit.sessions}× geannuleerd na de rekening, samen <strong>${formatPrice(credit.cents)}</strong>. Dat zou op de volgende rekening gekort worden, maar die komt er niet meer. Betaal het handmatig terug (buiten de site om).</p>`
            : ""
        }
        <p>Denk aan het terugkrijgen van de sleutel en het verrekenen van de borg (buiten dit systeem om).</p>
      </div>
    `,
  });
}

export async function sendSubscriptionCancelledConfirmationEmail(
  subscription: Subscription,
  activeUntil: string | null,
  extraRecipients: string[] = []
) {
  const recipients = Array.from(new Set([subscription.contact_email, ...extraRecipients]));

  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: recipients,
    subject: `Opzegging bevestigd: ${formatWeekdayDagdeel(subscription)}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Vaste reservering opgezegd</h2>
        <p>Hoi ${subscription.contact_name},</p>
        <p>De vaste reservering van <strong>${subscription.band_name}</strong> (elke
        ${formatWeekdayDagdeel(subscription)}) is opgezegd. Je ontvangt geen rekeningen meer.
        Hebben jullie nog tegoed van geannuleerde keren, dan neemt het bestuur contact op over
        het terugbetalen.</p>
        <p>${
          activeUntil
            ? `Wat al betaald is, blijft van jullie: het tijdslot is nog voor jullie tot en met <strong>${formatDate(activeUntil)}</strong>.`
            : "Het tijdslot is per direct weer vrij voor andere bands."
        }</p>
        <p>Losse dagdelen boeken kan natuurlijk altijd. Vergeet niet de sleutel terug te geven;
        de borg regelen we via <a href="mailto:${config.organizationEmail}">${config.organizationEmail}</a>.</p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}


export async function sendBandMemberAddedEmail(
  bandName: string,
  newEmail: string,
  addedBy: string,
  bandEmails: string[]
) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL!;
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: Array.from(new Set([newEmail, ...bandEmails])),
    subject: `${newEmail} is toegevoegd aan ${bandName}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Nieuw bandlid</h2>
        <p><strong>${newEmail}</strong> is door ${addedBy} toegevoegd aan <strong>${bandName}</strong>.
        Voortaan kan dit adres ook boeken en krijgt het de mails over jullie boekingen en vaste
        reservering.</p>
        <p>Je boekingen bekijken of beheren? Ga naar <a href="${appUrl}/mijn-boekingen">Mijn boekingen</a>.</p>
        <p>Klopt dit niet? Mail dan naar <a href="mailto:${config.organizationEmail}">${config.organizationEmail}</a>.</p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

export async function sendTariffChangeEmail(
  adminEmails: string[],
  changedBy: string,
  changes: { label: string; oldCents: number; newCents: number }[],
  appliedToExisting: boolean,
  updatedSubscriptions: number
) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL!;
  const rows = changes
    .map(
      (c) => `<tr>
            <td style="padding: 8px; border: 1px solid #ddd;">${c.label}</td>
            <td style="padding: 8px; border: 1px solid #ddd;">${formatPrice(c.oldCents)}</td>
            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">${formatPrice(c.newCents)}</td>
          </tr>`
    )
    .join("");
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: adminEmails,
    subject: `Tarieven oefenruimte gewijzigd door ${changedBy}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Tarieven gewijzigd</h2>
        <p><strong>${changedBy}</strong> heeft de tarieven in het beheerpaneel aangepast:</p>
        <table style="border-collapse: collapse; width: 100%; margin: 20px 0;">
          <tr>
            <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">Tarief</th>
            <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">Was</th>
            <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">Wordt</th>
          </tr>
          ${rows}
        </table>
        <p>${
          appliedToExisting
            ? `Ook doorgevoerd bij ${updatedSubscriptions} lopende vaste reservering(en), vanaf hun volgende betaalverzoek.`
            : "Lopende vaste reserveringen houden hun huidige prijs; de nieuwe tarieven gelden voor nieuwe boekingen en aanvragen."
        }</p>
        <p>Klopt dit niet? Pas het terug aan via <a href="${appUrl}/admin">het beheerpaneel</a> (tab Instellingen).</p>
      </div>
    `,
  });
}

// Automatisch bericht aan De Borgh: deze tijden is er niemand in de oefenruimte. Zonder
// bandnamen (De Borgh hoeft alleen te weten dat de ruimte vrijkomt). Aanhef, afsluiting en
// onderwerp zijn instelbaar (beheer > Zalenplanner). Antwoorden gaan naar het
// verenigingsadres; de meldingsontvangers krijgen een kopie (bcc).
export async function sendBorghFreedEmail(
  to: string,
  lines: string[],
  text: { subject: string; intro: string; closing: string }
) {
  const para = (t: string) =>
    t
      .split(/\n{2,}/)
      .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
      .join("");
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to,
    bcc: await getOrgRecipients(),
    replyTo: config.organizationEmail,
    subject: text.subject,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        ${para(text.intro)}
        <ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>
        ${para(text.closing)}
        <p style="color: #888; font-size: 12px;">Dit bericht is automatisch verstuurd door het
        boekingssysteem van de oefenruimte. Vragen? Beantwoord deze mail gewoon.</p>
      </div>
    `,
  });
}

function escapeHtml(t: string): string {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function sendSwapUndoneEmail(
  subscription: Subscription,
  originalDate: string,
  newDate: string | null,
  extraRecipients: string[] = []
) {
  const recipients = Array.from(new Set([subscription.contact_email, ...extraRecipients]));
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to: recipients,
    subject: `Verplaatsing teruggedraaid: ${subscription.band_name}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Verplaatsing teruggedraaid</h2>
        <p>Hoi ${subscription.contact_name},</p>
        <p>Het bestuur heeft de verplaatsing van jullie repetitie teruggedraaid. Jullie repetitie is
        weer gewoon op <strong>${formatDate(originalDate)}</strong> (${formatWeekdayDagdeel(subscription)})${
          newDate ? `, en niet meer op ${formatDate(newDate)}` : ""
        }. Deze verplaatsing telt niet meer mee voor het maximum.</p>
        <p>Vragen? Mail naar <a href="mailto:${config.organizationEmail}">${config.organizationEmail}</a>.</p>
        <p>Met vriendelijke groet,<br>${config.organizationName}</p>
      </div>
    `,
  });
}

// Mail aan de sleutelbeheerder(s) bij een bevestigde losse boeking (src/lib/keyLoans.ts).
export async function sendKeyLoanEmail(
  to: string[],
  booking: Booking,
  key:
    | { kind: "eigen"; numbers: string[] }
    | { kind: "toegewezen"; number: string; alarmTag: string | null }
    | { kind: "geen-vrij" }
) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL!;
  const when = `${formatDate(booking.slot_date)}, ${formatTime(booking.slot_start_time)} - ${formatTime(booking.slot_end_time)}`;
  const subject =
    key.kind === "toegewezen"
      ? `Sleutel ${key.number} uitgeven: ${booking.band_name} - ${formatDate(booking.slot_date)}`
      : key.kind === "geen-vrij"
        ? `Geen sleutel vrij: ${booking.band_name} - ${formatDate(booking.slot_date)}`
        : `Losse boeking: ${booking.band_name} - ${formatDate(booking.slot_date)} (heeft een sleutel)`;
  const keyText =
    key.kind === "toegewezen"
      ? `<p><strong>${escapeHtml(booking.band_name)} heeft nog geen sleutel.</strong> Het systeem heeft
         <strong>sleutel ${escapeHtml(key.number)}</strong>${key.alarmTag ? ` (alarmtag ${escapeHtml(key.alarmTag)})` : ""}
         voor deze boeking op hun naam gezet. Wil je die aan hen uitgeven?</p>
         <p>Is de sleutel terug, zet hem dan in het beheer (tab Sleutels) op "Terug". Boekt de band
         intussen nog een keer, dan houden ze dezelfde sleutel.</p>`
      : key.kind === "geen-vrij"
        ? `<p><strong>${escapeHtml(booking.band_name)} heeft nog geen sleutel, en er is geen sleutel vrij</strong>
           in het overzicht. Wil je de sleuteloverdracht zelf regelen? Zet de sleutel daarna in het beheer
           (tab Sleutels) op hun naam.</p>`
        : `<p>${escapeHtml(booking.band_name)} heeft al een sleutel (${key.numbers.map(escapeHtml).join(", ")}).
           Er hoeft niets te gebeuren.</p>`;
  const cell = "padding: 8px; border: 1px solid #ddd;";
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to,
    subject,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Losse boeking oefenruimte</h2>
        ${keyText}
        <table style="border-collapse: collapse; width: 100%; margin: 16px 0;">
          <tr><td style="${cell} font-weight: bold;">Band</td><td style="${cell}">${escapeHtml(booking.band_name)}</td></tr>
          <tr><td style="${cell} font-weight: bold;">Wanneer</td><td style="${cell}">${when}</td></tr>
          <tr><td style="${cell} font-weight: bold;">Contact</td><td style="${cell}">${escapeHtml(booking.contact_name)} (${escapeHtml(booking.contact_email)})</td></tr>
          <tr><td style="${cell} font-weight: bold;">Telefoon</td><td style="${cell}">${escapeHtml(booking.contact_phone || "-")}</td></tr>
        </table>
        <p><a href="${appUrl}/admin">Naar het beheer</a></p>
        <p style="color: #888; font-size: 12px;">Je krijgt deze mail omdat je in het beheer bij
        Instellingen staat als ontvanger voor sleuteloverdracht.</p>
      </div>
    `,
  });
}

// Mail aan de sleutelbeheerder(s) als een losse boeking geannuleerd wordt.
export async function sendKeyLoanCancelledEmail(
  to: string[],
  booking: Booking,
  // movedTo: de band heeft nog een boeking, de sleutel blijft dan bij hen voor die datum.
  loanedKey: { number: string; movedTo: string | null } | null
) {
  await send({
    from: `${config.organizationName} <${config.senderEmail}>`,
    to,
    subject: `Geannuleerd: ${booking.band_name} - ${formatDate(booking.slot_date)}${loanedKey ? ` (sleutel ${loanedKey.number})` : ""}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Losse boeking geannuleerd</h2>
        <p>De boeking van <strong>${escapeHtml(booking.band_name)}</strong> op
        ${formatDate(booking.slot_date)} (${formatTime(booking.slot_start_time)} - ${formatTime(booking.slot_end_time)})
        is geannuleerd.</p>
        ${
          !loanedKey
            ? ""
            : loanedKey.movedTo
              ? `<p>Voor deze boeking was <strong>sleutel ${escapeHtml(loanedKey.number)}</strong> uitgeleend.
                 De band heeft nog een boeking op ${formatDate(loanedKey.movedTo)}; de sleutel staat nu voor
                 die boeking op hun naam.</p>`
              : `<p>Voor deze boeking was <strong>sleutel ${escapeHtml(loanedKey.number)}</strong> uitgeleend.
                 Nog niet uitgegeven, of heb je hem terug? Zet hem dan in het beheer (tab Sleutels) op "Terug".</p>`
        }
      </div>
    `,
  });
}
