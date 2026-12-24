import { NextRequest, NextResponse } from "next/server";
import { verifyAdminPassword } from "@/lib/adminAuth";
import { inviteAdmin } from "@/lib/adminInvite";
import { supabase } from "@/lib/supabase";

// Uitnodiging (opnieuw) sturen aan een beheerder die nog geen wachtwoord heeft ingesteld.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await verifyAdminPassword(request);
  if (authError) return authError;
  const { id } = await params;

  const { data: admin } = await supabase
    .from("admin_users")
    .select("email, password_hash")
    .eq("id", id)
    .maybeSingle();
  if (!admin) return NextResponse.json({ error: "Beheerder niet gevonden" }, { status: 404 });
  if (admin.password_hash) {
    return NextResponse.json({ error: "Deze beheerder heeft al een wachtwoord" }, { status: 409 });
  }

  if (!(await inviteAdmin(admin.email))) {
    return NextResponse.json({ error: "De uitnodiging versturen is niet gelukt" }, { status: 502 });
  }
  return NextResponse.json({ inviteSent: true });
}
