"use client";

import { useEffect, useState } from "react";

type TestBand = { band: string; email: string };

// Beheer > Instellingen > Testband: één band om de live site mee te testen. Meldingen over
// die band gaan naar één testadres; De Borgh, het bestuur en de sleutelbeheerder krijgen
// er niets over (src/lib/testBand.ts).
export default function TestBandSettings() {
  const [current, setCurrent] = useState<TestBand | null>(null);
  const [bands, setBands] = useState<string[]>([]);
  const [band, setBand] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetch("/api/admin/test-band"), fetch("/api/admin/members")]).then(
      async ([t, m]) => {
        if (cancelled) return;
        const tData = t.ok ? await t.json().catch(() => ({})) : {};
        const mData: { name: string }[] = m.ok ? await m.json().catch(() => []) : [];
        setCurrent(tData.testBand ?? null);
        setBand(tData.testBand?.band ?? "");
        setEmail(tData.testBand?.email ?? "");
        setBands(Array.from(new Set(mData.map((x) => x.name))).sort((a, b) => a.localeCompare(b)));
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  async function save(body: object) {
    setBusy(true);
    setMessage("");
    const res = await fetch("/api/admin/test-band", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setMessage(data.error || "Opslaan is niet gelukt");
      return;
    }
    setCurrent(data.testBand ?? null);
    if (!data.testBand) {
      setBand("");
      setEmail("");
    }
    setMessage("Opgeslagen");
  }

  const inputClass =
    "w-full px-3 py-2.5 border border-gray-300 rounded-lg text-base sm:text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500";

  return (
    <section className="bg-white rounded-lg border border-gray-200 p-4 sm:p-5">
      <h2 className="text-lg font-bold mb-1">Testband</h2>
      <p className="text-sm text-gray-600 mb-4">
        Eén band om de site mee te testen. Meldingen over deze band (boekingen, annuleringen,
        sleuteloverdracht) gaan alleen naar het testadres; het bestuur, de sleutelbeheerder en
        De Borgh krijgen er niets over, en de band komt niet in de Zalenplanner. Zet bij de band
        in de ledenlijst ook het testadres, dan komen de mails aan de band daar ook binnen.
        Boekt de testband op de site een los dagdeel met precies dit testadres, dan is dat gratis:
        de betaling wordt overgeslagen. Let op: testboekingen bezetten wel echt een dagdeel, dus
        annuleer ze na afloop.
      </p>
      <p className="text-sm mb-3">
        {current ? (
          <>
            Nu: <strong>{current.band}</strong> → {current.email}
          </>
        ) : (
          <span className="text-gray-500 italic">Geen testband ingesteld.</span>
        )}
      </p>
      <form
        className="grid sm:grid-cols-[1fr_1fr_auto] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save({ band, email });
        }}
      >
        <select
          id="test-band-name"
          required
          value={band}
          onChange={(e) => setBand(e.target.value)}
          className={inputClass}
          aria-label="Testband"
        >
          <option value="">Kies een band uit de ledenlijst</option>
          {bands.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        <input
          id="test-band-email"
          type="email"
          required
          placeholder="testadres@voorbeeld.nl"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClass}
          aria-label="Testadres"
        />
        <button
          type="submit"
          disabled={busy}
          className="px-4 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 text-sm"
        >
          Opslaan
        </button>
      </form>
      <div className="flex items-center gap-3 mt-2">
        {current && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (confirm(`${current.band} is dan weer een gewone band. Doorgaan?`)) save({ off: true });
            }}
            className="text-xs text-red-600 hover:text-red-700 disabled:opacity-50"
          >
            Testband uitzetten
          </button>
        )}
        {message && <span className="text-xs text-gray-600">{message}</span>}
      </div>
    </section>
  );
}
