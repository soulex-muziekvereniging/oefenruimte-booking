"use client";

import { useEffect, useState } from "react";
import TariffSettings from "./TariffSettings";
import InvoicingSettings from "./InvoicingSettings";
import PaymentTermsSettings from "./PaymentTermsSettings";
import FiscalYearSettings from "./FiscalYearSettings";
import BookingHorizonSettings from "./BookingHorizonSettings";
import WhatsappSettings from "./WhatsappSettings";
import TestBandSettings from "./TestBandSettings";

type Recipient = { id: string; email: string };
type AdminUser = { id: string; email: string; hasPassword: boolean; isMe: boolean };

// Tab "Instellingen": tarieven, wie de meldingen krijgt en wie er beheerder is. Allemaal
// zonder code-aanpassing of deploy te wijzigen.
export default function AdminSettings() {
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [loadError, setLoadError] = useState("");
  const [newRecipient, setNewRecipient] = useState("");
  const [joinRecipients, setJoinRecipients] = useState<string[]>([]);
  const [newJoinRecipient, setNewJoinRecipient] = useState("");
  const [keyRecipients, setKeyRecipients] = useState<string[]>([]);
  const [newKeyRecipient, setNewKeyRecipient] = useState("");
  const [newAdmin, setNewAdmin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");

  async function load() {
    const [r, a, j, k] = await Promise.all([
      fetch("/api/admin/notification-recipients"),
      fetch("/api/admin/admin-users"),
      fetch("/api/admin/join-request-recipients"),
      fetch("/api/admin/key-recipients"),
    ]);
    if (r.status === 401 || a.status === 401) {
      window.location.href = "/admin/login";
      return;
    }
    const rData = await r.json().catch(() => ({}));
    const aData = await a.json().catch(() => ({}));
    setLoadError(!r.ok ? rData.error || "Kon meldingen niet laden" : !a.ok ? aData.error || "Kon beheerders niet laden" : "");
    if (r.ok) setRecipients(rData);
    if (a.ok) setAdmins(aData);
    if (j.ok) setJoinRecipients((await j.json().catch(() => ({}))).emails ?? []);
    if (k.ok) setKeyRecipients((await k.json().catch(() => ({}))).emails ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  async function call(url: string, method: "POST" | "DELETE", body?: object) {
    setBusy(true);
    setError("");
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json().catch(() => null)) ?? {};
    if (!res.ok) {
      setError(data.error || "Er ging iets mis");
      setBusy(false);
      return false;
    }
    await load();
    setBusy(false);
    return data;
  }

  const inputClass =
    "flex-1 min-w-0 px-3 py-2.5 border border-gray-300 rounded-lg text-base focus:ring-2 focus:ring-blue-500 focus:border-blue-500";
  const addButton =
    "px-4 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 text-sm shrink-0";
  const removeButton =
    "text-xs text-red-600 hover:text-red-700 disabled:opacity-50 shrink-0";

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
          {loadError}
        </div>
      )}
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
          {error}
        </div>
      )}

      <InvoicingSettings />

      <TariffSettings />

      <PaymentTermsSettings />

      <BookingHorizonSettings />

      <FiscalYearSettings />

      <WhatsappSettings />

      <section className="bg-white rounded-lg border border-gray-200 p-4 sm:p-5">
        <h2 className="text-lg font-bold mb-1">Meldingen</h2>
        <p className="text-sm text-gray-600 mb-4">
          Deze adressen krijgen een mail bij elke nieuwe boeking of vaste reservering,
          bij opzeggingen en verplaatsingen en als er actie nodig is. Bands krijgen hun eigen
          bevestigingen los hiervan.
        </p>
        <ul className="divide-y divide-gray-100 mb-4">
          {recipients.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="truncate">{r.email}</span>
              <button
                disabled={busy || recipients.length <= 1}
                title={recipients.length <= 1 ? "Er moet minstens één adres overblijven" : undefined}
                onClick={() => {
                  if (confirm(`${r.email} krijgt dan geen meldingen meer. Doorgaan?`)) {
                    call(`/api/admin/notification-recipients/${r.id}`, "DELETE");
                  }
                }}
                className={removeButton}
              >
                Verwijderen
              </button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await call("/api/admin/notification-recipients", "POST", { email: newRecipient })) {
              setNewRecipient("");
            }
          }}
        >
          <input
            type="email"
            required
            placeholder="naam@voorbeeld.nl"
            value={newRecipient}
            onChange={(e) => setNewRecipient(e.target.value)}
            className={inputClass}
          />
          <button type="submit" disabled={busy} className={addButton}>
            Toevoegen
          </button>
        </form>
      </section>

      <section className="bg-white rounded-lg border border-gray-200 p-4 sm:p-5">
        <h2 className="text-lg font-bold mb-1">Aanvragen lidmaatschap</h2>
        <p className="text-sm text-gray-600 mb-4">
          Deze adressen krijgen een mail als iemand via &ldquo;Lid worden&rdquo; een aanvraag
          doet. Staat hier niets, dan gaan de aanvragen naar de adressen bij Meldingen.
        </p>
        {joinRecipients.length === 0 ? (
          <p className="text-sm text-gray-500 italic mb-4">
            Nog geen eigen adressen: aanvragen gaan naar de lijst bij Meldingen.
          </p>
        ) : (
          <ul className="divide-y divide-gray-100 mb-4">
            {joinRecipients.map((email) => (
              <li key={email} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="truncate">{email}</span>
                <button
                  disabled={busy}
                  onClick={() => {
                    const rest =
                      joinRecipients.length <= 1
                        ? " Aanvragen gaan dan naar de adressen bij Meldingen."
                        : "";
                    if (confirm(`${email} krijgt dan geen aanvragen meer.${rest} Doorgaan?`)) {
                      call("/api/admin/join-request-recipients", "POST", { email, action: "remove" });
                    }
                  }}
                  className={removeButton}
                >
                  Verwijderen
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await call("/api/admin/join-request-recipients", "POST", {
                email: newJoinRecipient,
                action: "add",
              })
            ) {
              setNewJoinRecipient("");
            }
          }}
        >
          <input
            type="email"
            required
            placeholder="naam@voorbeeld.nl"
            value={newJoinRecipient}
            onChange={(e) => setNewJoinRecipient(e.target.value)}
            className={inputClass}
          />
          <button type="submit" disabled={busy} className={addButton}>
            Toevoegen
          </button>
        </form>
      </section>

      <section className="bg-white rounded-lg border border-gray-200 p-4 sm:p-5">
        <h2 className="text-lg font-bold mb-1">Sleuteloverdracht</h2>
        <p className="text-sm text-gray-600 mb-4">
          Deze adressen (de sleutelbeheerder) krijgen een mail bij elke losse boeking en bij een
          annulering. Heeft de band nog geen sleutel, dan zet het systeem een niet uitgegeven
          sleutel op hun naam en staat in de mail welke uitgegeven moet worden. Is hij terug,
          dan zet je hem in de tab Sleutels op &ldquo;Terug&rdquo;. Staat hier niemand, dan
          staat dit uit.
        </p>
        {keyRecipients.length === 0 ? (
          <p className="text-sm text-gray-500 italic mb-4">Staat uit: nog geen adres.</p>
        ) : (
          <ul className="divide-y divide-gray-100 mb-4">
            {keyRecipients.map((email) => (
              <li key={email} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="truncate">{email}</span>
                <button
                  disabled={busy}
                  onClick={() => {
                    const rest =
                      keyRecipients.length <= 1
                        ? " Er worden dan ook geen sleutels meer toegewezen."
                        : "";
                    if (confirm(`${email} krijgt dan geen mails over sleutels meer.${rest} Doorgaan?`)) {
                      call("/api/admin/key-recipients", "POST", { email, action: "remove" });
                    }
                  }}
                  className={removeButton}
                >
                  Verwijderen
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await call("/api/admin/key-recipients", "POST", {
                email: newKeyRecipient,
                action: "add",
              })
            ) {
              setNewKeyRecipient("");
            }
          }}
        >
          <input
            type="email"
            required
            placeholder="naam@voorbeeld.nl"
            value={newKeyRecipient}
            onChange={(e) => setNewKeyRecipient(e.target.value)}
            className={inputClass}
          />
          <button type="submit" disabled={busy} className={addButton}>
            Toevoegen
          </button>
        </form>
      </section>

      <TestBandSettings />

      <section className="bg-white rounded-lg border border-gray-200 p-4 sm:p-5">
        <h2 className="text-lg font-bold mb-1">Beheerders</h2>
        <p className="text-sm text-gray-600 mb-4">
          Wie kan inloggen op dit beheerpaneel; elke beheerder kan overal bij. Een nieuwe
          beheerder krijgt meteen een uitnodiging per mail, met een link om zelf een wachtwoord
          te kiezen (7 dagen geldig).
        </p>
        <ul className="divide-y divide-gray-100 mb-4">
          {admins.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate">
                  {a.email}
                  {a.isMe && <span className="text-gray-400"> (jij)</span>}
                </span>
                {!a.hasPassword && (
                  <span className="block text-xs text-amber-700">
                    Nog geen wachtwoord ingesteld
                  </span>
                )}
              </span>
              {!a.hasPassword && (
                <button
                  disabled={busy}
                  onClick={async () => {
                    setInviteMessage("");
                    if (await call(`/api/admin/admin-users/${a.id}/invite`, "POST")) {
                      setInviteMessage(`Uitnodiging verstuurd naar ${a.email}.`);
                    }
                  }}
                  className="ml-auto text-xs text-blue-600 hover:text-blue-700 disabled:opacity-50 shrink-0"
                >
                  Uitnodiging sturen
                </button>
              )}
              {!a.isMe && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`${a.email} kan dan niet meer inloggen op het beheerpaneel. Doorgaan?`)) {
                      call(`/api/admin/admin-users/${a.id}`, "DELETE");
                    }
                  }}
                  className={removeButton}
                >
                  Verwijderen
                </button>
              )}
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setInviteMessage("");
            const added = await call("/api/admin/admin-users", "POST", { email: newAdmin });
            if (added) {
              setNewAdmin("");
              setInviteMessage(
                added.inviteSent
                  ? `Uitnodiging verstuurd naar ${added.email}.`
                  : `${added.email} is toegevoegd, maar de uitnodiging versturen lukte niet. Probeer het met "Uitnodiging sturen".`
              );
            }
          }}
        >
          <input
            type="email"
            required
            placeholder="naam@soulex.nl"
            value={newAdmin}
            onChange={(e) => setNewAdmin(e.target.value)}
            className={inputClass}
          />
          <button type="submit" disabled={busy} className={addButton}>
            Uitnodigen
          </button>
        </form>
        {inviteMessage && <p className="text-sm text-gray-700 mt-2">{inviteMessage}</p>}
      </section>
    </div>
  );
}
