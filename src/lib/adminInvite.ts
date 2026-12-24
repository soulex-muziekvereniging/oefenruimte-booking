import { createResetToken } from "./adminSession";
import { sendAdminInviteEmail } from "./email";

// Mail aan een nieuwe beheerder met een link om zelf een wachtwoord te kiezen. Geeft false
// terug als de mail niet verstuurd kon worden; het account zelf blijft dan gewoon bestaan.
export async function inviteAdmin(email: string): Promise<boolean> {
  const token = createResetToken(email, { invite: true });
  const link = `${process.env.NEXT_PUBLIC_APP_URL!}/admin/wachtwoord-resetten?token=${token}`;
  try {
    await sendAdminInviteEmail(email, link);
    return true;
  } catch (err) {
    console.error("[e-mail] uitnodiging beheerder mislukt:", err);
    return false;
  }
}
