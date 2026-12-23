import { supabase } from "./supabase";
import { getOrgRecipients } from "./notifications";

// Testband (beheer > Instellingen, settings key "test_band"): één band uit de ledenlijst om de
// site live mee te testen. Alles over die band gaat naar één testadres in plaats van naar het
// bestuur, de sleutelbeheerder of De Borgh, en de band komt niet in de Zalenplanner.
// De band zelf krijgt zijn mails gewoon op de adressen uit de ledenlijst (zet daar dus ook het
// testadres neer). Leeg = geen testband.

export type TestBand = { band: string; email: string };

const KEY = "test_band";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function getTestBand(): Promise<TestBand | null> {
  const { data } = await supabase.from("settings").select("value").eq("key", KEY).maybeSingle();
  return parseTestBand(data?.value);
}

export function parseTestBand(value: unknown): TestBand | null {
  const v = (value ?? {}) as Partial<TestBand>;
  const band = typeof v.band === "string" ? v.band.trim() : "";
  const email = typeof v.email === "string" ? v.email.trim().toLowerCase() : "";
  return band && EMAIL_RE.test(email) ? { band, email } : null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Het testadres als dit de testband is, anders null.
export async function testEmailFor(bandName: string): Promise<string | null> {
  const test = await getTestBand();
  return test && same(test.band, bandName) ? test.email : null;
}

// Boekt de testband op de site een los dagdeel, dan is dat gratis: de betaling wordt
// overgeslagen en de boeking staat meteen vast. Naam én e-mailadres moeten kloppen: het
// boekingsformulier vraagt geen login, dus alleen de naam intypen mag nooit gratis zijn.
export async function isFreeTestBooking(bandName: string, contactEmail: string): Promise<boolean> {
  const testEmail = await testEmailFor(bandName);
  return !!testEmail && same(testEmail, contactEmail);
}

// Wie de melding over deze band krijgt: het testadres bij de testband, anders het bestuur.
export async function orgRecipientsFor(bandName: string): Promise<string[]> {
  const testEmail = await testEmailFor(bandName);
  return testEmail ? [testEmail] : getOrgRecipients();
}

// Regel onder een melding over de testband, zodat duidelijk is wat er níet gebeurd is.
export async function testBandNote(bandName: string): Promise<string> {
  return (await testEmailFor(bandName))
    ? `<p style="color:#b45309;"><em>Testband: deze melding gaat alleen naar het testadres. De Borgh en het bestuur krijgen hier niets over.</em></p>`
    : "";
}
