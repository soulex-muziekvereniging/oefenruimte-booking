import type { Booking } from "./supabase";
import { sendBookingNotificationToOrg, sendConfirmationEmail, sendSafely } from "./email";
import { getActiveMemberEmails } from "./members";
import { handleKeyForBooking } from "./keyLoans";

// Alles wat er gebeurt zodra een zelf gemaakte losse boeking vaststaat: sleutel regelen, de
// band een bevestiging sturen en het bestuur inlichten. Voor de Mollie-webhook (betaald) en
// voor de testband (slaat de betaling over, zie src/lib/testBand.ts).
export async function notifyBookingConfirmed(booking: Booking, paidBy: string | null) {
  const bandEmails = await getActiveMemberEmails(booking.band_name, booking.contact_email);
  const noKey = await handleKeyForBooking(booking);
  await sendSafely("bevestiging boeking", () =>
    sendConfirmationEmail(booking, bandEmails, paidBy, noKey)
  );
  await sendSafely("boekingsmelding bestuur", () => sendBookingNotificationToOrg(booking));
}
