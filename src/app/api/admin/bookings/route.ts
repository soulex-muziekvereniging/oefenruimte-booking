import { NextRequest, NextResponse } from "next/server";
import { getTariffs } from "@/lib/tariffs";
import { verifyAdminPassword } from "@/lib/adminAuth";
import { supabase } from "@/lib/supabase";
import { config } from "@/config";
import { todayStr } from "@/lib/date";
import { getSlotsForRange } from "@/lib/slots";
import { sendConfirmationEmail, sendSafely } from "@/lib/email";
import { getActiveMemberEmails } from "@/lib/members";
import { handleKeyForBooking } from "@/lib/keyLoans";
import { expireStalePendingBookings } from "@/lib/expire";

export async function GET(request: NextRequest) {
  const authError = await verifyAdminPassword(request);
  if (authError) return authError;

  // Niet betaalde pogingen van langer geleden niet meer als "in afwachting" tonen.
  await expireStalePendingBookings();

  const { data, error } = await supabase
    .from("bookings")
    .select("*")
    .in("status", ["confirmed", "pending"])
    .gte("slot_date", todayStr())
    .order("slot_date", { ascending: true })
    .order("slot_start_time", { ascending: true });

  if (error) {
    return NextResponse.json({ error: "Kon boekingen niet ophalen" }, { status: 500 });
  }

  return NextResponse.json(data);
}

// Handmatig een losse boeking toevoegen. Komt direct als "confirmed" binnen, ook verder
// vooruit dan leden zelf mogen boeken. { payment: "request" }: de band moet nog betalen en
// krijgt een betaallink in de bevestigingsmail (payment_status "open", migratie 022).
// Anders is de betaling al geregeld of niet nodig (bv. een afspraak van vóór dit systeem).
export async function POST(request: NextRequest) {
  const authError = await verifyAdminPassword(request);
  if (authError) return authError;

  const body = await request.json();
  const { bandName, contactName, contactEmail, contactPhone, slotDate, dagdeelId } = body;
  const requestPayment = body.payment === "request";

  if (!bandName || !contactName || !contactEmail || !slotDate || !dagdeelId) {
    return NextResponse.json({ error: "Vul alle verplichte velden in" }, { status: 400 });
  }

  const dagdeel = config.dagdelen.find((d) => d.id === dagdeelId);
  if (!dagdeel) {
    return NextResponse.json({ error: "Ongeldig dagdeel" }, { status: 400 });
  }

  const startTime = `${dagdeel.startHour.toString().padStart(2, "0")}:00`;
  const endHour = dagdeel.startHour + config.slotDurationMinutes / 60;
  const endTime = `${endHour.toString().padStart(2, "0")}:00`;

  const days = await getSlotsForRange(slotDate, slotDate);
  const slot = days[0]?.slots.find((s) => s.dagdeelId === dagdeelId);
  if (!slot || !slot.available) {
    return NextResponse.json({ error: "Dit tijdslot is al bezet" }, { status: 409 });
  }

  const { data: booking, error } = await supabase
    .from("bookings")
    .insert({
      band_name: bandName,
      contact_name: contactName,
      contact_email: contactEmail,
      contact_phone: contactPhone || null,
      slot_date: slotDate,
      slot_start_time: startTime,
      slot_end_time: endTime,
      price_cents: (await getTariffs()).singleCents,
      status: "confirmed",
      ...(requestPayment ? { payment_status: "open" } : {}),
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: "Dit tijdslot is al bezet" }, { status: 409 });
    }
    return NextResponse.json(
      { error: "Er ging iets mis bij het aanmaken van de boeking" },
      { status: 500 }
    );
  }

  const bandEmails = await getActiveMemberEmails(booking.band_name, booking.contact_email);
  const noKey = await handleKeyForBooking(booking);
  await sendSafely("bevestiging boeking (handmatig)", () =>
    sendConfirmationEmail(booking, bandEmails, null, noKey)
  );

  return NextResponse.json(booking);
}
