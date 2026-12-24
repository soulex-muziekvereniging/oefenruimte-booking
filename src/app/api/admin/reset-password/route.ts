import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { hashPassword, verifyResetToken } from "@/lib/adminSession";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { token, newPassword } = body;

  if (!token || !newPassword) {
    return NextResponse.json(
      { error: "Vul een nieuw wachtwoord in" },
      { status: 400 }
    );
  }

  if (newPassword.length < 8) {
    return NextResponse.json(
      { error: "Wachtwoord moet minstens 8 tekens lang zijn" },
      { status: 400 }
    );
  }

  const reset = verifyResetToken(token);
  if (!reset) {
    return NextResponse.json(
      { error: "Deze link is verlopen of ongeldig. Vraag een nieuwe link aan." },
      { status: 401 }
    );
  }

  let update = supabase
    .from("admin_users")
    .update({ password_hash: hashPassword(newPassword), updated_at: new Date().toISOString() })
    .ilike("email", reset.email);
  // Een uitnodiging blijft dagen geldig, maar mag nooit een bestaand wachtwoord vervangen.
  if (reset.invite) update = update.is("password_hash", null);
  const { data: updated, error } = await update.select("id");

  if (error) {
    return NextResponse.json(
      { error: "Kon wachtwoord niet opslaan, probeer het opnieuw" },
      { status: 500 }
    );
  }

  if (!updated?.length) {
    return NextResponse.json(
      {
        error: reset.invite
          ? 'Deze uitnodiging is al gebruikt of ingetrokken. Heb je al een wachtwoord? Log dan in, of kies "Wachtwoord vergeten".'
          : "Dit beheerdersaccount bestaat niet meer.",
      },
      { status: 409 }
    );
  }

  return NextResponse.json({ success: true });
}
