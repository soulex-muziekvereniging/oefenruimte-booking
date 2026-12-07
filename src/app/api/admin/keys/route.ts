import { NextRequest, NextResponse } from "next/server";
import { verifyAdminPassword } from "@/lib/adminAuth";
import { supabase } from "@/lib/supabase";
import { parseKeyInput, type AccessKey } from "@/lib/keys";
import { todayStr } from "@/lib/date";

// Sleuteloverzicht: alle sleutels, op nummer.
export async function GET(request: NextRequest) {
  const authError = await verifyAdminPassword(request);
  if (authError) return authError;

  const { data, error } = await supabase.from("keys").select("*");
  if (error) {
    return NextResponse.json(
      { error: "Kon de sleutels niet ophalen (is migratie 020 al uitgevoerd?)" },
      { status: 500 }
    );
  }
  // Numeriek sorteren waar het kan ("9" voor "10"), anders op tekst.
  const sorted = (data as AccessKey[]).sort((a, b) =>
    a.key_number.localeCompare(b.key_number, "nl", { numeric: true })
  );

  // Uitgeleende sleutels: wanneer heeft de band weer een losse boeking? Zolang er nog een
  // gepland staat, kan de sleutel bij de band blijven.
  const loaned = sorted.filter((k) => k.loan_booking_id && k.status === "uitgegeven" && k.holder);
  if (loaned.length > 0) {
    const today = todayStr();
    const { data: bookings } = await supabase
      .from("bookings")
      .select("band_name, slot_date")
      .eq("status", "confirmed")
      .in("band_name", Array.from(new Set(loaned.map((k) => k.holder as string))));
    for (const k of loaned) {
      const dates = (bookings ?? [])
        .filter((b) => b.band_name === k.holder)
        .map((b) => b.slot_date as string)
        .sort();
      k.loan_next_date = dates.find((d) => d >= today) ?? null;
      k.loan_last_date = dates.filter((d) => d < today).pop() ?? null;
    }
  }
  return NextResponse.json(sorted);
}

export async function POST(request: NextRequest) {
  const authError = await verifyAdminPassword(request);
  if (authError) return authError;

  const parsed = parseKeyInput(await request.json().catch(() => ({})));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const { data, error } = await supabase.from("keys").insert(parsed.value).select().single();
  if (error) {
    return NextResponse.json(
      {
        error:
          error.code === "23505"
            ? `Sleutel ${parsed.value.key_number} staat al in het overzicht`
            : "Opslaan is niet gelukt",
      },
      { status: error.code === "23505" ? 409 : 500 }
    );
  }
  return NextResponse.json(data);
}
