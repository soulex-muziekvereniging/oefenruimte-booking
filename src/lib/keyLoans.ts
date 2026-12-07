import { supabase, type Booking } from "./supabase";
import type { AccessKey } from "./keys";
import { todayStr } from "./date";
import { sendKeyLoanCancelledEmail, sendKeyLoanEmail } from "./email";
import { testEmailFor } from "./testBand";

// Sleuteloverdracht bij losse boekingen (migratie 024). Bij elke bevestigde losse boeking
// krijgt de sleutelbeheerder een mail. Heeft de band nog geen sleutel, dan wijst het
// systeem een niet uitgegeven sleutel toe (laagste nummer) en staat in de mail welke hij
// moet uitgeven. Terugnemen doet het beheer in de tab Sleutels ("Terug").
// Staat er niemand in de lijst (settings "key_recipients"), dan doet dit helemaal niets.

const RECIPIENTS_KEY = "key_recipients";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Bij de testband (src/lib/testBand.ts) alleen het testadres, ook als er nog geen
// sleutelbeheerder is ingesteld: zo is de sleuteloverdracht te testen.
async function keyRecipientsFor(bandName: string): Promise<string[]> {
  const testEmail = await testEmailFor(bandName);
  return testEmail ? [testEmail] : getKeyRecipients();
}

export async function getKeyRecipients(): Promise<string[]> {
  const { data } = await supabase
    .from("settings")
    .select("value")
    .eq("key", RECIPIENTS_KEY)
    .maybeSingle();
  const list = Array.isArray(data?.value) ? (data!.value as unknown[]) : [];
  return list.filter((e): e is string => typeof e === "string" && EMAIL_RE.test(e));
}

export type KeyLoanResult =
  | { kind: "eigen"; keys: AccessKey[] } // de band heeft al een sleutel (ook een eerder uitgeleende)
  | { kind: "toegewezen"; key: AccessKey } // nu toegewezen: uitgeven aan de band
  | { kind: "geen-vrij" }; // geen sleutel vrij: de beheerder moet het zelf regelen

// "Soulex (Kimberly)" telt ook als sleutel van "Soulex".
const sameName = (holder: string | null, band: string) => {
  const h = (holder ?? "").trim().toLowerCase();
  const b = band.trim().toLowerCase();
  return !!h && (h === b || h.startsWith(`${b} (`));
};

// Voor een net bevestigde losse boeking: eigen sleutel zoeken, anders er een toewijzen.
export async function assignKeyForBooking(booking: Booking): Promise<KeyLoanResult> {
  const { data, error } = await supabase.from("keys").select("*");
  if (error) throw new Error(`Sleutels ophalen mislukt: ${error.message}`);
  const keys = (data ?? []) as (AccessKey & { loan_booking_id?: string | null })[];

  const own = keys.filter((k) => k.status === "uitgegeven" && sameName(k.holder, booking.band_name));
  if (own.length > 0) return { kind: "eigen", keys: own };

  const free = keys
    .filter((k) => k.status === "beschikbaar")
    .sort((a, b) => a.key_number.localeCompare(b.key_number, "nl", { numeric: true }));
  for (const key of free) {
    // Alleen als hij nog vrij is: twee boekingen tegelijk krijgen nooit dezelfde sleutel.
    const { data: taken, error: takeError } = await supabase
      .from("keys")
      .update({
        status: "uitgegeven",
        holder: booking.band_name,
        note: `Uitgeleend voor losse boeking op ${booking.slot_date}`,
        loan_booking_id: booking.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", key.id)
      .eq("status", "beschikbaar")
      .select()
      .maybeSingle();
    // Bv. migratie 024 nog niet uitgevoerd: niet doen alsof er geen sleutel vrij is.
    if (takeError) throw new Error(`Sleutel toewijzen mislukt: ${takeError.message}`);
    if (taken) return { kind: "toegewezen", key: taken as AccessKey };
  }
  return { kind: "geen-vrij" };
}

// De sleutel die voor deze boeking is uitgeleend en nog niet terug is (of null).
export async function loanedKeyFor(bookingId: string): Promise<AccessKey | null> {
  const { data } = await supabase
    .from("keys")
    .select("*")
    .eq("loan_booking_id", bookingId)
    .eq("status", "uitgegeven")
    .maybeSingle();
  return (data as AccessKey | null) ?? null;
}

// Na het bevestigen van een losse boeking (online betaald of door het beheer ingepland).
// Geeft true terug als de band geen eigen sleutel had (dan zegt de bevestiging aan de band
// dat de sleutelbeheerder contact opneemt). Mag de boeking zelf nooit laten mislukken.
export async function handleKeyForBooking(booking: Booking): Promise<boolean> {
  try {
    const to = await keyRecipientsFor(booking.band_name);
    if (to.length === 0) return false;
    const result = await assignKeyForBooking(booking);
    await sendKeyLoanEmail(
      to,
      booking,
      result.kind === "eigen"
        ? { kind: "eigen", numbers: result.keys.map((k) => k.key_number) }
        : result.kind === "toegewezen"
          ? { kind: "toegewezen", number: result.key.key_number, alarmTag: result.key.alarm_tag }
          : { kind: "geen-vrij" }
    );
    return result.kind !== "eigen";
  } catch (err) {
    console.error(`[sleutels] boeking ${booking.id}:`, err);
    return false;
  }
}

// Na het annuleren van een losse boeking. Was er een sleutel voor uitgeleend en heeft de
// band nog een boeking, dan gaat de uitlening over naar die boeking.
export async function handleKeyForCancelledBooking(booking: Booking): Promise<void> {
  try {
    const to = await keyRecipientsFor(booking.band_name);
    const key = await loanedKeyFor(booking.id);
    let movedTo: string | null = null;
    if (key) {
      const { data: next } = await supabase
        .from("bookings")
        .select("id, slot_date")
        .eq("band_name", booking.band_name)
        .eq("status", "confirmed")
        .neq("id", booking.id)
        .gte("slot_date", todayStr())
        .order("slot_date")
        .limit(1)
        .maybeSingle();
      if (next) {
        await supabase
          .from("keys")
          .update({
            loan_booking_id: next.id,
            note: `Uitgeleend voor losse boeking op ${next.slot_date}`,
            updated_at: new Date().toISOString(),
          })
          .eq("id", key.id);
        movedTo = next.slot_date;
      }
    }
    if (to.length === 0) return;
    await sendKeyLoanCancelledEmail(to, booking, key ? { number: key.key_number, movedTo } : null);
  } catch (err) {
    console.error(`[sleutels] annulering ${booking.id}:`, err);
  }
}
