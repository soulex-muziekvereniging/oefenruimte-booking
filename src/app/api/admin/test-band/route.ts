import { NextRequest, NextResponse } from "next/server";
import { getAdminId, verifyAdminPassword } from "@/lib/adminAuth";
import { supabase } from "@/lib/supabase";
import { getTestBand, parseTestBand } from "@/lib/testBand";

// Testband instellen of uitzetten (zie src/lib/testBand.ts). Body: { band, email } of
// { off: true }.
const KEY = "test_band";

export async function GET(request: NextRequest) {
  const authError = await verifyAdminPassword(request);
  if (authError) return authError;
  return NextResponse.json({ testBand: await getTestBand() });
}

export async function POST(request: NextRequest) {
  const authError = await verifyAdminPassword(request);
  if (authError) return authError;

  const body = await request.json().catch(() => ({}));
  let next = null;
  if (body.off !== true) {
    next = parseTestBand(body);
    if (!next) {
      return NextResponse.json({ error: "Kies een band en vul een geldig e-mailadres in" }, { status: 400 });
    }
    const { data: member } = await supabase
      .from("members")
      .select("name")
      .ilike("name", next.band)
      .limit(1)
      .maybeSingle();
    if (!member) {
      return NextResponse.json({ error: "Die band staat niet in de ledenlijst" }, { status: 400 });
    }
    next.band = member.name;
  }

  const adminId = getAdminId(request);
  const { data: admin } = adminId
    ? await supabase.from("admin_users").select("email").eq("id", adminId).maybeSingle()
    : { data: null };
  const by = admin?.email ?? "onbekend";
  const old = await getTestBand();

  const { error } = await supabase.from("settings").upsert({
    key: KEY,
    value: next ?? {},
    updated_at: new Date().toISOString(),
    updated_by: by,
  });
  if (error) return NextResponse.json({ error: "Opslaan is niet gelukt" }, { status: 500 });
  await supabase.from("settings_history").insert({
    key: KEY,
    old_value: old,
    new_value: next,
    changed_by: by,
  });
  return NextResponse.json({ testBand: next });
}
