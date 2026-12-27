"use client";

import { useState, useEffect } from "react";
import { config } from "@/config";
import { isoWeek, toLocalDateStr } from "@/lib/date";
import AdminSettings from "./AdminSettings";
import ZalenplannerTab from "./ZalenplannerTab";
import PaymentsTab from "./PaymentsTab";
import MembersImportExport from "./MembersImportExport";
import KeysTab from "./KeysTab";
import type { AccessKey } from "@/lib/keys";
import AdminRepetitionActions from "./AdminRepetitionActions";
import { formatRhythm, occursOn } from "@/lib/schedule";
import { whatsappLink } from "@/lib/whatsapp";
import {
  defaultWhatsappTemplates,
  fillTemplate,
  type WhatsappTemplates,
} from "@/lib/whatsappTemplates";

function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

type Booking = {
  id: string;
  band_name: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string | null;
  slot_date: string;
  slot_start_time: string;
  slot_end_time: string;
  price_cents: number;
  status: string;
  mollie_payment_id: string | null;
  created_at: string;
};

type Member = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  active: boolean;
};

type SubscriptionPeriod = {
  id: string;
  period_start: string;
  period_end: string;
  amount_cents: number;
  due_date: string;
  grace_until: string;
  status: "unpaid" | "paid" | "waived";
  paid_by: string | null;
  sessions_held: number | null;
};

type Subscription = {
  id: string;
  band_name: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string | null;
  weekday: number;
  dagdeel_id: string;
  frequency: "weekly" | "biweekly";
  start_date: string;
  storage_unit: string | null;
  price_cents: number;
  // Korting op de repetities in procent (migratie 023), al verwerkt in price_cents.
  discount_percent?: number;
  discount_note?: string | null;
  status: "pending_first_payment" | "active" | "lapsed" | "cancelled";
  active_until: string | null;
  currentPeriod: SubscriptionPeriod | null;
};

function formatShortDate(dateStr: string): string {
  return new Date(dateStr + "T00:00:00").toLocaleDateString("nl-NL", {
    day: "numeric",
    month: "long",
  });
}

type SubscriptionSwap = {
  id: string;
  subscription_id: string;
  original_date: string;
  new_date: string | null; // null: deze keer vrijgegeven (beheer) of geannuleerd (band)
  new_dagdeel_id: string;
  by_admin?: boolean;
};

type MembershipRequest = {
  id: string;
  band_name: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
};

const DAY_NAMES_NL = [
  "Zondag",
  "Maandag",
  "Dinsdag",
  "Woensdag",
  "Donderdag",
  "Vrijdag",
  "Zaterdag",
];

function formatRhythmLabel(subscription: Subscription): string {
  const text = formatRhythm(subscription);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatPrice(cents: number): string {
  return `€${(cents / 100).toFixed(2).replace(".", ",")}`;
}

// Opgezegd én uitgelopen (of vervallen): mag weg uit het overzicht. Een opgezegde
// reservering waarvan de betaalde periode nog loopt, houdt het slot nog vast.
function isInactiveSubscription(s: Subscription): boolean {
  if (s.status === "lapsed") return true;
  if (s.status !== "cancelled") return false;
  return !s.active_until || s.active_until < toLocalDateStr(new Date());
}

export default function AdminPage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [view, setView] = useState<"bookings" | "members" | "subscriptions" | "keys" | "payments" | "requests" | "planner" | "settings">(
    "bookings"
  );
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState<string | null>(null);

  const [members, setMembers] = useState<Member[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [memberError, setMemberError] = useState("");
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [newMemberPhone, setNewMemberPhone] = useState("");
  const [newPhoneByBand, setNewPhoneByBand] = useState<Record<string, string>>({});
  const [editingMember, setEditingMember] = useState<{ id: string; email: string; phone: string } | null>(
    null
  );
  const [savingMember, setSavingMember] = useState(false);
  const [addingMember, setAddingMember] = useState(false);
  const [togglingMember, setTogglingMember] = useState<string | null>(null);
  const [deletingMember, setDeletingMember] = useState<string | null>(null);
  const [newEmailByBand, setNewEmailByBand] = useState<Record<string, string>>({});
  const [addingEmailFor, setAddingEmailFor] = useState<string | null>(null);

  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [subscriptionsLoading, setSubscriptionsLoading] = useState(false);
  const [cancellingSubscription, setCancellingSubscription] = useState<string | null>(null);
  const [editingDiscount, setEditingDiscount] = useState<{
    id: string;
    on: boolean;
    percent: string;
    note: string;
    applyToOpen: boolean;
  } | null>(null);
  const [savingDiscount, setSavingDiscount] = useState(false);
  const [showInactiveSubscriptions, setShowInactiveSubscriptions] = useState(false);
  const [deletingSubscriptions, setDeletingSubscriptions] = useState(false);
  const [swaps, setSwaps] = useState<SubscriptionSwap[]>([]);
  // Sleutels, om bij elke band te tonen welke sleutel ze hebben (tab Sleutels beheert ze).
  const [accessKeys, setAccessKeys] = useState<AccessKey[]>([]);

  const [requests, setRequests] = useState<MembershipRequest[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [handlingRequest, setHandlingRequest] = useState<string | null>(null);

  const [calWeekStart, setCalWeekStart] = useState<Date>(() => getWeekStart(new Date()));
  const [waTemplates, setWaTemplates] = useState<WhatsappTemplates>(defaultWhatsappTemplates);
  // Detailvenster bij een tik op een bezet blok in de kalender (ook op telefoon bruikbaar,
  // in tegenstelling tot de hover-tooltip).
  const [calDetail, setCalDetail] = useState<{
    kind: "booking" | "subscription" | "swap";
    date: string;
    time: string;
    dagdeelLabel: string;
    bandName: string;
    contactName: string;
    contactEmail: string;
    contactPhone: string | null;
    subtitle?: string;
    booking?: Booking;
    swapId?: string;
    released?: boolean; // vaste repetitie die deze keer is vrijgegeven
    subscriptionId?: string; // gewone repetitie van een vaste reservering
  } | null>(null);

  async function handleUndoSwap(swapId: string, description: string) {
    if (
      !confirm(
        `Verplaatsing terugdraaien?\n\n${description}\n\nDe repetitie gaat terug naar het oorspronkelijke moment en de band krijgt een mail.`
      )
    ) {
      return false;
    }
    const res = await fetch(`/api/admin/subscription-swaps/${swapId}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Terugdraaien is niet gelukt");
      return false;
    }
    await fetchSwaps();
    return true;
  }

  useEffect(() => {
    if (!loggedIn) return;
    fetch("/api/admin/whatsapp-templates")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data && setWaTemplates(data))
      .catch(() => {});
  }, [loggedIn, view]);

  // Sleutels bij elke tabwissel verversen (klein lijstje), zodat de banden in Leden en
  // Abonnementen tonen welke sleutel ze hebben. Vóór migratie 020 blijft dit gewoon leeg.
  useEffect(() => {
    if (!loggedIn) return;
    fetch("/api/admin/keys")
      .then((res) => (res.ok ? res.json() : []))
      .then((data: AccessKey[]) => setAccessKeys(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [loggedIn, view]);

  async function fetchKeys() {
    const res = await fetch("/api/admin/keys");
    if (res.ok) setAccessKeys(await res.json());
  }

  // " · 🔑 10, 14" voor de uitgegeven sleutels van deze band (of leeg).
  function keysLabel(bandName: string): string {
    const numbers = accessKeys
      .filter((k) => k.status === "uitgegeven" && k.holder?.toLowerCase() === bandName.toLowerCase())
      .map((k) => k.key_number);
    return numbers.length > 0 ? ` · 🔑 ${numbers.join(", ")}` : "";
  }

  function openCalDetail(detail: NonNullable<typeof calDetail>) {
    setCalDetail(detail);
    if (members.length === 0) fetchMembers();
  }

  const [showAddBooking, setShowAddBooking] = useState(false);
  const [addBookingForm, setAddBookingForm] = useState({
    bandName: "",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    slotDate: "",
    storageUnit: "",
    dagdeelId: config.dagdelen[0].id,
    recurrence: "once" as "once" | "weekly" | "biweekly",
    // Alleen bij eenmalig: moet de band nog betalen (betaallink per mail)?
    payment: "request" as "request" | "none",
  });
  const [addingBooking, setAddingBooking] = useState(false);
  const [addBookingError, setAddBookingError] = useState("");

  const [showAddSubscription, setShowAddSubscription] = useState(false);
  const [addSubscriptionForm, setAddSubscriptionForm] = useState({
    bandName: "",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    startDate: "",
    storageUnit: "",
    frequency: "weekly" as "weekly" | "biweekly",
    dagdeelId: config.dagdelen[0].id,
  });
  const [addingSubscription, setAddingSubscription] = useState(false);
  const [addSubscriptionError, setAddSubscriptionError] = useState("");

  async function fetchBookings() {
    setLoading(true);
    setError("");
    const res = await fetch("/api/admin/bookings");
    if (!res.ok) {
      if (res.status === 401) {
        window.location.href = "/admin/login";
        return false;
      }
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Er ging iets mis bij het laden van de boekingen");
      setLoading(false);
      return false;
    }
    const data = await res.json();
    setBookings(data);
    setLoading(false);
    return true;
  }

  async function fetchMembers() {
    setMembersLoading(true);
    setMemberError("");
    const res = await fetch("/api/admin/members");
    if (res.ok) {
      setMembers(await res.json());
    }
    setMembersLoading(false);
  }

  async function fetchSubscriptions() {
    setSubscriptionsLoading(true);
    const res = await fetch("/api/admin/subscriptions");
    if (res.ok) {
      setSubscriptions(await res.json());
    }
    setSubscriptionsLoading(false);
  }

  async function fetchSwaps() {
    const res = await fetch("/api/admin/subscription-swaps");
    if (res.ok) {
      setSwaps(await res.json());
    }
  }

  async function fetchRequests() {
    setRequestsLoading(true);
    const res = await fetch("/api/admin/membership-requests");
    if (res.ok) {
      setRequests(await res.json());
    }
    setRequestsLoading(false);
  }

  async function handleApproveRequest(request: MembershipRequest) {
    const checklistOk = confirm(
      `Voordat je "${request.band_name}" toevoegt als lid:\n\n☐ Contract getekend?\n☐ Borg ontvangen?\n\nKlik OK als beide zijn afgehandeld.`
    );
    if (!checklistOk) return;

    setHandlingRequest(request.id);
    const res = await fetch(`/api/admin/membership-requests/${request.id}/approve`, {
      method: "POST",
    });
    if (!res.ok) {
      const data = await res.json();
      alert(data.error || "Er ging iets mis bij het goedkeuren");
      setHandlingRequest(null);
      return;
    }
    await fetchRequests();
    setHandlingRequest(null);
  }

  async function handleRejectRequest(request: MembershipRequest) {
    if (!confirm(`Verzoek van "${request.band_name}" afwijzen?`)) return;
    setHandlingRequest(request.id);
    await fetch(`/api/admin/membership-requests/${request.id}/reject`, {
      method: "POST",
    });
    await fetchRequests();
    setHandlingRequest(null);
  }

  async function handleCancelSubscription(subscription: Subscription) {
    if (
      !confirm(
        `Weet je zeker dat je de vaste reservering van "${subscription.band_name}" wilt opzeggen? Er worden geen betaalverzoeken meer verstuurd.`
      )
    ) {
      return;
    }

    setCancellingSubscription(subscription.id);
    const res = await fetch(`/api/admin/subscriptions/${subscription.id}/cancel`, {
      method: "POST",
    });

    if (!res.ok) {
      const data = await res.json();
      alert(data.error || "Er ging iets mis bij het opzeggen");
      setCancellingSubscription(null);
      return;
    }

    await fetchSubscriptions();
    setCancellingSubscription(null);
  }

  const storageUnitsInUse = subscriptions
    .filter(
      (s) =>
        s.storage_unit &&
        (s.status === "active" ||
          s.status === "pending_first_payment" ||
          (s.status === "cancelled" &&
            !!s.active_until &&
            s.active_until >= toLocalDateStr(new Date())))
    )
    .map((s) => s.storage_unit as string);

  async function handleStorageChange(subscription: Subscription, storageUnit: string) {
    const label = storageUnit ? `opslagruimte ${storageUnit}` : "geen opslagruimte";
    if (
      !confirm(
        `${subscription.band_name}: ${label}? Het bedrag per ${config.periodWeeks} weken past zich aan vanaf het volgende betaalverzoek.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/admin/subscriptions/${subscription.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storageUnit }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Opslaan is niet gelukt");
    }
    await fetchSubscriptions();
  }

  async function handleSaveDiscount(subscription: Subscription) {
    if (!editingDiscount) return;
    const percent = editingDiscount.on ? Number(editingDiscount.percent) : 0;
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
      alert("Kies een korting van 0 tot 100%");
      return;
    }
    setSavingDiscount(true);
    const res = await fetch(`/api/admin/subscriptions/${subscription.id}/discount`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        percent,
        note: editingDiscount.note,
        applyToOpen: editingDiscount.applyToOpen,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSavingDiscount(false);
    if (!res.ok) {
      alert(data.error || "Opslaan is niet gelukt");
      return;
    }
    const lines = [
      `${subscription.band_name}: voortaan ${formatPrice(data.priceCents)} per ${config.periodWeeks} weken.`,
      ...(data.adjusted ?? []).map((l: string) => `Rekening aangepast: ${l}`),
      ...(data.skipped ?? []).map((l: string) => `Niet aangepast: ${l}`),
    ];
    alert(lines.join("\n"));
    setEditingDiscount(null);
    await fetchSubscriptions();
  }

  async function handleDeleteSubscriptions(targets: Subscription[]) {
    if (targets.length === 0) return;
    const label =
      targets.length === 1
        ? `de vaste reservering van "${targets[0].band_name}"`
        : `${targets.length} opgezegde/vervallen vaste reserveringen`;
    if (
      !confirm(
        `Weet je zeker dat je ${label} definitief wilt verwijderen? De betaalgeschiedenis ervan verdwijnt ook.`
      )
    ) {
      return;
    }

    setDeletingSubscriptions(true);
    const failed: string[] = [];
    for (const s of targets) {
      const res = await fetch(`/api/admin/subscriptions/${s.id}`, { method: "DELETE" });
      if (!res.ok) failed.push(s.band_name);
    }
    if (failed.length > 0) {
      alert(`Kon niet verwijderen: ${failed.join(", ")}`);
    }
    await fetchSubscriptions();
    setDeletingSubscriptions(false);
  }

  async function handleWaivePeriod(periodId: string) {
    if (
      !confirm(
        "Deze periode kwijtschelden? De band hoeft dan niet te betalen en het tijdslot blijft gewoon staan."
      )
    ) {
      return;
    }
    setCancellingSubscription(periodId);
    const res = await fetch(`/api/admin/subscription-payments/${periodId}/waive`, {
      method: "POST",
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Kwijtschelden is niet gelukt");
    }
    await fetchSubscriptions();
    setCancellingSubscription(null);
  }

  async function handleExtendGrace(periodId: string) {
    setCancellingSubscription(periodId);
    const res = await fetch(`/api/admin/subscription-payments/${periodId}/extend-grace`, {
      method: "POST",
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Coulance verlengen is niet gelukt");
    }
    await fetchSubscriptions();
    setCancellingSubscription(null);
  }

  useEffect(() => {
    fetch("/api/admin/session")
      .then((res) => {
        if (res.ok) {
          setLoggedIn(true);
          fetchBookings();
          fetchRequests();
          fetchSubscriptions();
          fetchSwaps();
        } else {
          window.location.href = "/admin/login";
        }
      })
      .finally(() => setAuthChecked(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleLogout() {
    setLoggingOut(true);
    await fetch("/api/admin/logout", { method: "POST" });
    window.location.href = "/admin/login";
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    setAddingMember(true);
    setMemberError("");
    const res = await fetch("/api/admin/members", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: newMemberName, email: newMemberEmail, phone: newMemberPhone }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMemberError(data.error || "Kon lid niet toevoegen");
      setAddingMember(false);
      return;
    }
    setNewMemberName("");
    setNewMemberEmail("");
    setNewMemberPhone("");
    setAddingMember(false);
    await fetchMembers();
  }

  async function handleToggleMember(member: Member) {
    setTogglingMember(member.id);
    await fetch(`/api/admin/members/${member.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ active: !member.active }),
    });
    await fetchMembers();
    setTogglingMember(null);
  }

  // Alleen wat echt veranderd is opsturen: zo blokkeert een lid zonder telefoonnummer het
  // aanpassen van alleen het e-mailadres niet.
  async function handleSaveMember(member: Member, email: string, phone: string) {
    const change: { email?: string; phone?: string } = {};
    if (email.trim().toLowerCase() !== member.email.toLowerCase()) change.email = email;
    if (phone.trim() !== (member.phone ?? "")) change.phone = phone;
    if (Object.keys(change).length === 0) {
      setEditingMember(null);
      return;
    }
    if (
      change.email &&
      !confirm(
        `E-mailadres wijzigen van ${member.email} naar ${change.email.trim().toLowerCase()}?\n\n` +
          "Dit lid logt voortaan in met het nieuwe adres, en rekeningen en bevestigingen gaan daarheen."
      )
    ) {
      return;
    }
    setMemberError("");
    setSavingMember(true);
    const res = await fetch(`/api/admin/members/${member.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(change),
    });
    setSavingMember(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setMemberError(data.error || "Kon de wijziging niet opslaan");
      return;
    }
    setEditingMember(null);
    await fetchMembers();
  }

  async function handleDeleteMember(member: Member) {
    if (
      !confirm(`Weet je zeker dat je ${member.email} wilt verwijderen uit "${member.name}"?`)
    ) {
      return;
    }
    setDeletingMember(member.id);
    setMemberError("");
    const res = await fetch(`/api/admin/members/${member.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setMemberError(data.error || "Kon lid niet verwijderen");
    }
    await fetchMembers();
    setDeletingMember(null);
  }

  async function handleAddEmailToBand(bandName: string) {
    const email = (newEmailByBand[bandName] || "").trim();
    if (!email) return;
    setAddingEmailFor(bandName);
    setMemberError("");
    const res = await fetch("/api/admin/members", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: bandName, email, phone: newPhoneByBand[bandName] || "" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMemberError(data.error || "Kon e-mailadres niet toevoegen");
      setAddingEmailFor(null);
      return;
    }
    setNewEmailByBand((prev) => ({ ...prev, [bandName]: "" }));
    setNewPhoneByBand((prev) => ({ ...prev, [bandName]: "" }));
    setAddingEmailFor(null);
    await fetchMembers();
  }

  async function handleCancel(booking: Booking) {
    const paidOnline = !!booking.mollie_payment_id;
    if (
      !confirm(
        `Weet je zeker dat je de boeking van "${booking.band_name}" wilt annuleren?` +
          (paidOnline
            ? " Het bedrag wordt via Mollie teruggestort."
            : " Deze boeking is niet online betaald, er wordt niets teruggestort.")
      )
    ) {
      return;
    }

    setCancelling(booking.id);
    const cancel = (skipRefund: boolean) =>
      fetch(`/api/admin/bookings/${booking.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skipRefund }),
      });

    let res = await cancel(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      if (
        data.refundFailed &&
        confirm(
          `${data.error}

Toch annuleren zonder automatisch terugstorten? (Stort dan zelf terug via het Mollie-dashboard.)`
        )
      ) {
        res = await cancel(true);
      } else {
        if (!data.refundFailed) alert(data.error || "Er ging iets mis bij het annuleren");
        setCancelling(null);
        return;
      }
    }

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Er ging iets mis bij het annuleren");
      setCancelling(null);
      return;
    }

    await fetchBookings();
    setCancelling(null);
  }

  async function handleAddBooking(e: React.FormEvent) {
    e.preventDefault();
    setAddingBooking(true);
    setAddBookingError("");

    const isRecurring = addBookingForm.recurrence !== "once";
    const { bandName, contactName, contactEmail, contactPhone } = addBookingForm;

    const res = await fetch(isRecurring ? "/api/admin/subscriptions" : "/api/admin/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bandName,
        contactName,
        contactEmail,
        contactPhone,
        dagdeelId: addBookingForm.dagdeelId,
        ...(isRecurring
          ? {
              startDate: addBookingForm.slotDate,
              frequency: addBookingForm.recurrence,
              storageUnit: addBookingForm.storageUnit,
            }
          : { slotDate: addBookingForm.slotDate, payment: addBookingForm.payment }),
      }),
    });
    const data = await res.json();

    if (!res.ok) {
      setAddBookingError(data.error || "Kon boeking niet aanmaken");
      setAddingBooking(false);
      return;
    }

    setAddBookingForm({
      bandName: "",
      contactName: "",
      contactEmail: "",
      contactPhone: "",
      slotDate: "",
      storageUnit: "",
      dagdeelId: config.dagdelen[0].id,
      recurrence: "once",
      payment: "request",
    });
    setShowAddBooking(false);
    setAddingBooking(false);
    if (isRecurring) {
      await fetchSubscriptions();
    } else {
      await fetchBookings();
    }
  }

  async function handleAddSubscription(e: React.FormEvent) {
    e.preventDefault();
    setAddingSubscription(true);
    setAddSubscriptionError("");

    const res = await fetch("/api/admin/subscriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...addSubscriptionForm,
        frequency: addSubscriptionForm.frequency,
      }),
    });
    const data = await res.json();

    if (!res.ok) {
      setAddSubscriptionError(data.error || "Kon vaste reservering niet aanmaken");
      setAddingSubscription(false);
      return;
    }

    setAddSubscriptionForm({
      bandName: "",
      contactName: "",
      contactEmail: "",
      contactPhone: "",
      startDate: "",
      storageUnit: "",
      frequency: "weekly",
      dagdeelId: config.dagdelen[0].id,
    });
    setShowAddSubscription(false);
    setAddingSubscription(false);
    await fetchSubscriptions();
  }

  if (!authChecked) {
    return (
      <div className="max-w-sm mx-auto px-4 py-16 text-center text-gray-500">
        Laden...
      </div>
    );
  }

  if (!loggedIn) {
    // useEffect stuurt door naar /admin/login
    return null;
  }

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-4 py-4 sm:py-8">
      <div className="flex items-center justify-end gap-4 mb-2">
        <a href="/admin/handleiding" className="text-sm text-blue-700 hover:underline">
          Handleiding
        </a>
        <button
          onClick={handleLogout}
          disabled={loggingOut}
          className="text-sm text-gray-500 hover:text-gray-700 disabled:opacity-50"
        >
          {loggingOut ? "Bezig..." : "Uitloggen"}
        </button>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm mb-4">
          {error}
        </div>
      )}

      <div className="flex items-center gap-2 mb-6 border-b border-gray-200 overflow-x-auto">
        <button
          onClick={() => setView("bookings")}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap ${
            view === "bookings"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          Boekingen
        </button>
        <button
          onClick={() => {
            setView("members");
            if (members.length === 0) fetchMembers();
            if (subscriptions.length === 0) fetchSubscriptions();
          }}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap ${
            view === "members"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          Leden
        </button>
        <button
          onClick={() => {
            setView("subscriptions");
            if (subscriptions.length === 0) fetchSubscriptions();
          }}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap ${
            view === "subscriptions"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          Abonnementen
        </button>
        <button
          onClick={() => {
            setView("keys");
            if (members.length === 0) fetchMembers();
          }}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap ${
            view === "keys"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          Sleutels
        </button>
        <button
          onClick={() => setView("payments")}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap ${
            view === "payments"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          Betalingen
        </button>
        <button
          onClick={() => {
            setView("requests");
            fetchRequests();
          }}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap flex items-center gap-1.5 ${
            view === "requests"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          Aanvragen
          {requests.filter((r) => r.status === "pending").length > 0 && (
            <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold">
              {requests.filter((r) => r.status === "pending").length}
            </span>
          )}
        </button>
        <button
          onClick={() => setView("planner")}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap ${
            view === "planner"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          Zalenplanner
        </button>
        <button
          onClick={() => setView("settings")}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap ${
            view === "settings"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          Instellingen
        </button>
      </div>

      {view === "settings" ? (
        <AdminSettings />
      ) : view === "planner" ? (
        <ZalenplannerTab />
      ) : view === "keys" ? (
        <KeysTab onChanged={fetchKeys} />
      ) : view === "payments" ? (
        <PaymentsTab />
      ) : view === "requests" ? (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold">Lidmaatschapsverzoeken</h2>
            <button
              onClick={() => fetchRequests()}
              disabled={requestsLoading}
              className="px-4 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 text-sm disabled:opacity-50"
            >
              {requestsLoading ? "Laden..." : "Vernieuwen"}
            </button>
          </div>

          {requests.length === 0 ? (
            <div className="text-center py-12 text-gray-500 bg-white rounded-lg border border-gray-200">
              Geen aanvragen gevonden.
            </div>
          ) : (
            <div className="space-y-3">
              {requests.map((r) => (
                <div
                  key={r.id}
                  className="bg-white rounded-lg border border-gray-200 p-4 sm:p-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="font-semibold text-lg truncate">{r.band_name}</h3>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${
                            r.status === "pending"
                              ? "bg-yellow-100 text-yellow-800"
                              : r.status === "approved"
                                ? "bg-green-100 text-green-800"
                                : "bg-gray-100 text-gray-500"
                          }`}
                        >
                          {r.status === "pending"
                            ? "Nieuw"
                            : r.status === "approved"
                              ? "Toegevoegd"
                              : "Afgewezen"}
                        </span>
                      </div>
                      <p className="text-sm text-gray-500">
                        {r.contact_name} · {r.contact_email}
                        {r.contact_phone ? ` · ${r.contact_phone}` : ""}
                      </p>
                      {r.status === "pending" && (
                        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-2 inline-block">
                          Eerst: contract getekend + borg ontvangen, voordat je toevoegt
                        </p>
                      )}
                    </div>

                    {r.status === "pending" && (
                      <div className="flex gap-2 shrink-0">
                        <button
                          onClick={() => handleRejectRequest(r)}
                          disabled={handlingRequest === r.id}
                          className="px-4 py-2.5 bg-gray-100 text-gray-700 border border-gray-200 rounded-lg hover:bg-gray-200 disabled:opacity-50 text-sm font-medium min-h-[44px]"
                        >
                          Afwijzen
                        </button>
                        <button
                          onClick={() => handleApproveRequest(r)}
                          disabled={handlingRequest === r.id}
                          className="px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 text-sm font-medium min-h-[44px]"
                        >
                          {handlingRequest === r.id ? "Bezig..." : "Toevoegen als lid"}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : view === "subscriptions" ? (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold">Vaste reserveringen</h2>
            <div className="flex gap-2">
              <button
                onClick={() => setShowAddSubscription((v) => !v)}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium"
              >
                {showAddSubscription ? "Annuleren" : "+ Toevoegen"}
              </button>
              <button
                onClick={() => fetchSubscriptions()}
                disabled={subscriptionsLoading}
                className="px-4 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 text-sm disabled:opacity-50"
              >
                {subscriptionsLoading ? "Laden..." : "Vernieuwen"}
              </button>
            </div>
          </div>

          {showAddSubscription && (
            <form
              onSubmit={handleAddSubscription}
              className="bg-white rounded-lg border border-gray-200 p-4 mb-4 space-y-3"
            >
              <p className="text-xs text-gray-500">
                Voor het overzetten van een bestaande afspraak: geen betaling nodig. De eerste 4
                weken vanaf de startdatum worden kwijtgescholden; daarna krijgt de band gewoon
                betaalverzoeken.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Bandnaam"
                  value={addSubscriptionForm.bandName}
                  onChange={(e) =>
                    setAddSubscriptionForm((f) => ({ ...f, bandName: e.target.value }))
                  }
                  className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
                />
                <input
                  type="text"
                  required
                  placeholder="Contactpersoon"
                  value={addSubscriptionForm.contactName}
                  onChange={(e) =>
                    setAddSubscriptionForm((f) => ({ ...f, contactName: e.target.value }))
                  }
                  className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
                />
                <input
                  type="email"
                  required
                  placeholder="E-mailadres"
                  value={addSubscriptionForm.contactEmail}
                  onChange={(e) =>
                    setAddSubscriptionForm((f) => ({ ...f, contactEmail: e.target.value }))
                  }
                  className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
                />
                <input
                  type="tel"
                  placeholder="Telefoon (optioneel)"
                  value={addSubscriptionForm.contactPhone}
                  onChange={(e) =>
                    setAddSubscriptionForm((f) => ({ ...f, contactPhone: e.target.value }))
                  }
                  className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
                />
                <select
                  value={addSubscriptionForm.frequency}
                  onChange={(e) =>
                    setAddSubscriptionForm((f) => ({
                      ...f,
                      frequency: e.target.value as "weekly" | "biweekly",
                    }))
                  }
                  className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
                >
                  <option value="weekly">Elke week</option>
                  <option value="biweekly">Om de week</option>
                </select>
                <input
                  type="date"
                  required
                  title="Eerste keer"
                  value={addSubscriptionForm.startDate}
                  onChange={(e) =>
                    setAddSubscriptionForm((f) => ({ ...f, startDate: e.target.value }))
                  }
                  className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
                />
                <select
                  value={addSubscriptionForm.dagdeelId}
                  onChange={(e) =>
                    setAddSubscriptionForm((f) => ({ ...f, dagdeelId: e.target.value }))
                  }
                  className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
                >
                  {config.dagdelen.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
                <select
                  value={addSubscriptionForm.storageUnit}
                  onChange={(e) => setAddSubscriptionForm((f) => ({ ...f, storageUnit: e.target.value }))}
                  className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
                >
                  <option value="">Geen opslagruimte</option>
                  {config.storage.units.map((u) => (
                    <option key={u} value={u} disabled={storageUnitsInUse.includes(u)}>
                      Opslagruimte {u}
                      {storageUnitsInUse.includes(u) ? " (bezet)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              {addSubscriptionError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                  {addSubscriptionError}
                </div>
              )}
              <button
                type="submit"
                disabled={addingSubscription}
                className="px-4 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 text-sm"
              >
                {addingSubscription ? "Toevoegen..." : "Vaste reservering toevoegen"}
              </button>
            </form>
          )}

          {(() => {
            const inactive = subscriptions.filter(isInactiveSubscription);
            if (inactive.length === 0) return null;
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-sm">
                <button
                  onClick={() => setShowInactiveSubscriptions((v) => !v)}
                  className="text-blue-600 hover:text-blue-700"
                >
                  {showInactiveSubscriptions
                    ? "Verberg opgezegde/vervallen"
                    : `Toon opgezegde/vervallen (${inactive.length})`}
                </button>
                {showInactiveSubscriptions && (
                  <button
                    onClick={() => handleDeleteSubscriptions(inactive)}
                    disabled={deletingSubscriptions}
                    className="px-3 py-1.5 bg-red-50 text-red-700 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 font-medium"
                  >
                    {deletingSubscriptions ? "Bezig..." : `Alle ${inactive.length} verwijderen`}
                  </button>
                )}
              </div>
            );
          })()}

          {subscriptions.filter((s) => showInactiveSubscriptions || !isInactiveSubscription(s)).length === 0 ? (
            <div className="text-center py-12 text-gray-500 bg-white rounded-lg border border-gray-200">
              Geen vaste reserveringen gevonden.
            </div>
          ) : (
            <div className="space-y-3">
              {subscriptions
                .filter((s) => showInactiveSubscriptions || !isInactiveSubscription(s))
                .map((subscription) => (
                <details
                  key={subscription.id}
                  className="group bg-white rounded-lg border border-gray-200"
                >
                  <summary className="flex items-start gap-2 p-4 sm:px-5 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                    <span className="mt-1 text-gray-400 transition-transform group-open:rotate-90" aria-hidden>
                      ▸
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="font-semibold text-lg truncate min-w-0">
                          {subscription.band_name}
                        </h3>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${
                            subscription.status === "active"
                              ? "bg-green-100 text-green-800"
                              : subscription.status === "pending_first_payment"
                                ? "bg-yellow-100 text-yellow-800"
                                : subscription.status === "lapsed"
                                  ? "bg-red-100 text-red-700"
                                  : "bg-gray-100 text-gray-500"
                          }`}
                        >
                          {subscription.status === "active"
                            ? "Actief"
                            : subscription.status === "pending_first_payment"
                              ? "Wacht op eerste betaling"
                              : subscription.status === "lapsed"
                                ? "Vervallen (niet betaald)"
                                : subscription.active_until && subscription.active_until >= toLocalDateStr(new Date())
                                  ? `Opgezegd · slot nog tot ${formatShortDate(subscription.active_until)}`
                                  : "Opgezegd"}
                        </span>
                        {subscription.status === "active" &&
                          subscription.currentPeriod?.status === "unpaid" && (
                            <span className="inline-block px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 shrink-0">
                              Rekening open
                            </span>
                          )}
                      </div>
                      <p className="text-sm text-gray-600 truncate">
                        {formatRhythmLabel(subscription)}
                        {subscription.storage_unit ? ` · opslag ${subscription.storage_unit}` : ""}
                        {subscription.discount_percent ? ` · ${subscription.discount_percent}% korting` : ""}
                        {keysLabel(subscription.band_name)}
                      </p>
                    </div>
                  </summary>
                  <div className="px-4 pb-4 sm:px-5 pt-3 border-t border-gray-100">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-gray-700">
                        {formatRhythmLabel(subscription)} · sinds{" "}
                        {formatShortDate(subscription.start_date)} ·{" "}
                        {formatPrice(subscription.price_cents)} per {config.periodWeeks} weken
                        {subscription.storage_unit ? " (incl. opslag)" : ""}, vooraf
                      </p>
                      {(subscription.status === "active" ||
                        subscription.status === "pending_first_payment") && (
                        <label className="flex items-center gap-2 text-sm text-gray-600 mt-1">
                          📦 Opslagruimte:
                          <select
                            value={subscription.storage_unit ?? ""}
                            onChange={(e) => handleStorageChange(subscription, e.target.value)}
                            className="px-2 py-1 border border-gray-300 rounded text-sm"
                          >
                            <option value="">geen</option>
                            {config.storage.units.map((u) => (
                              <option
                                key={u}
                                value={u}
                                disabled={
                                  u !== subscription.storage_unit && storageUnitsInUse.includes(u)
                                }
                              >
                                ruimte {u}
                                {u !== subscription.storage_unit && storageUnitsInUse.includes(u)
                                  ? " (bezet)"
                                  : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {(subscription.status === "active" ||
                        subscription.status === "pending_first_payment") &&
                        (editingDiscount?.id === subscription.id ? (
                          <form
                            className="mt-2 p-3 bg-gray-50 border border-gray-200 rounded text-sm space-y-2"
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleSaveDiscount(subscription);
                            }}
                          >
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={editingDiscount.on}
                                onChange={(e) =>
                                  setEditingDiscount({ ...editingDiscount, on: e.target.checked })
                                }
                              />
                              Korting op de repetities
                            </label>
                            {editingDiscount.on && (
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="number"
                                  min={1}
                                  max={100}
                                  step={1}
                                  required
                                  aria-label="Korting in procent"
                                  value={editingDiscount.percent}
                                  onChange={(e) =>
                                    setEditingDiscount({ ...editingDiscount, percent: e.target.value })
                                  }
                                  className="w-20 px-2 py-1 border border-gray-300 rounded"
                                />
                                %
                                <input
                                  type="text"
                                  maxLength={120}
                                  aria-label="Reden"
                                  value={editingDiscount.note}
                                  onChange={(e) =>
                                    setEditingDiscount({ ...editingDiscount, note: e.target.value })
                                  }
                                  placeholder="Reden, bijv. korte repetitie (1,5 uur)"
                                  className="flex-1 min-w-48 px-2 py-1 border border-gray-300 rounded"
                                />
                              </div>
                            )}
                            <p className="text-xs text-gray-500">
                              Geldt voor de repetities, niet voor de opslag, vanaf de volgende
                              rekening. De reden staat in de mail aan de band.
                            </p>
                            {subscription.currentPeriod?.status === "unpaid" && (
                              <label className="flex items-start gap-2">
                                <input
                                  type="checkbox"
                                  className="mt-0.5"
                                  checked={editingDiscount.applyToOpen}
                                  onChange={(e) =>
                                    setEditingDiscount({ ...editingDiscount, applyToOpen: e.target.checked })
                                  }
                                />
                                <span>
                                  Ook de openstaande rekening aanpassen (de band krijgt een
                                  aangepaste rekening; de betaallink blijft dezelfde)
                                </span>
                              </label>
                            )}
                            <div className="flex gap-2">
                              <button
                                type="submit"
                                disabled={savingDiscount}
                                className="px-3 py-1 bg-blue-600 text-white rounded text-xs disabled:opacity-50"
                              >
                                {savingDiscount ? "Opslaan..." : "Opslaan"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDiscount(null)}
                                className="px-3 py-1 text-gray-500 text-xs"
                              >
                                Annuleer
                              </button>
                            </div>
                          </form>
                        ) : (
                          <p className="flex items-center gap-2 text-sm text-gray-600 mt-1">
                            🏷️ Korting:{" "}
                            {subscription.discount_percent
                              ? `${subscription.discount_percent}%${subscription.discount_note ? ` (${subscription.discount_note})` : ""}`
                              : "geen"}
                            <button
                              type="button"
                              onClick={() =>
                                setEditingDiscount({
                                  id: subscription.id,
                                  on: !!subscription.discount_percent,
                                  percent: String(subscription.discount_percent || 50),
                                  note: subscription.discount_note ?? "",
                                  applyToOpen: true,
                                })
                              }
                              className="text-blue-600 hover:underline text-xs"
                            >
                              wijzig
                            </button>
                          </p>
                        ))}
                      {(() => {
                        const today = toLocalDateStr(new Date());
                        const upcoming = swaps
                          .filter(
                            (sw) =>
                              sw.subscription_id === subscription.id &&
                              (sw.original_date >= today || (sw.new_date ?? "") >= today)
                          )
                          .sort((a, b) => a.original_date.localeCompare(b.original_date));
                        if (upcoming.length === 0) return null;
                        return (
                          <div className="mt-2 text-sm">
                            <p className="text-gray-600">Verplaatste repetities:</p>
                            <ul className="space-y-1 mt-1">
                              {upcoming.map((sw) => {
                                const description = `${formatShortDate(sw.original_date)} → ${
                                  sw.new_date
                                    ? formatShortDate(sw.new_date)
                                    : sw.by_admin
                                      ? "vrijgegeven door beheer"
                                      : "geannuleerd door de band"
                                }${
                                  sw.new_dagdeel_id
                                    ? ` (${config.dagdelen.find((d) => d.id === sw.new_dagdeel_id)?.label ?? sw.new_dagdeel_id})`
                                    : ""
                                }`;
                                return (
                                  <li key={sw.id} className="flex items-center gap-2">
                                    <span className="text-gray-700">{description}</span>
                                    <button
                                      onClick={() =>
                                        handleUndoSwap(sw.id, `${subscription.band_name}: ${description}`)
                                      }
                                      className="text-xs text-amber-700 hover:text-amber-800 underline"
                                    >
                                      terugdraaien
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        );
                      })()}
                      <p className="text-sm text-gray-500 mt-1">
                        {subscription.contact_name} · {subscription.contact_email}
                        {subscription.contact_phone ? ` · ${subscription.contact_phone}` : ""}
                        {whatsappLink(subscription.contact_phone, "") && (
                          <a
                            href={
                              whatsappLink(
                                subscription.contact_phone,
                                fillTemplate(waTemplates.general, {
                                  naam: subscription.contact_name,
                                  band: subscription.band_name,
                                })
                              )!
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-2 text-xs text-green-700 hover:underline"
                          >
                            WhatsApp
                          </a>
                        )}
                      </p>
                      {subscription.status === "active" && subscription.currentPeriod && (
                        <p className="text-sm mt-2">
                          {subscription.currentPeriod.status === "paid" ? (
                            <span className="text-green-700">
                              Periode {formatShortDate(subscription.currentPeriod.period_start)} t/m{" "}
                              {formatShortDate(subscription.currentPeriod.period_end)}: betaald
                              {subscription.currentPeriod.paid_by
                                ? ` door ${subscription.currentPeriod.paid_by}`
                                : ""}
                            </span>
                          ) : subscription.currentPeriod.status === "waived" ? (
                            <span className="text-blue-700">
                              Periode {formatShortDate(subscription.currentPeriod.period_start)} t/m{" "}
                              {formatShortDate(subscription.currentPeriod.period_end)}: kwijtgescholden
                            </span>
                          ) : (
                            <span className="text-amber-700">
                              Periode {formatShortDate(subscription.currentPeriod.period_start)} t/m{" "}
                              {formatShortDate(subscription.currentPeriod.period_end)}
                              {typeof subscription.currentPeriod.sessions_held === "number"
                                ? ` (${subscription.currentPeriod.sessions_held}×)`
                                : ""}
                              : {formatPrice(subscription.currentPeriod.amount_cents)} nog niet
                              betaald · coulance tot {formatShortDate(subscription.currentPeriod.grace_until)}
                            </span>
                          )}
                        </p>
                      )}
                    </div>

                    <div className="flex gap-2 shrink-0">
                      {subscription.status === "active" &&
                        subscription.currentPeriod?.status === "unpaid" && (
                          <>
                            <button
                              onClick={() => handleExtendGrace(subscription.currentPeriod!.id)}
                              disabled={cancellingSubscription === subscription.currentPeriod!.id}
                              className="px-3 py-2.5 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 text-sm font-medium min-h-[44px]"
                            >
                              Coulance +14d
                            </button>
                            <button
                              onClick={() => handleWaivePeriod(subscription.currentPeriod!.id)}
                              disabled={cancellingSubscription === subscription.currentPeriod!.id}
                              className="px-3 py-2.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 text-sm font-medium min-h-[44px]"
                            >
                              Kwijtschelden
                            </button>
                          </>
                        )}
                      {(subscription.status === "active" || subscription.status === "lapsed") && (
                        <button
                          onClick={() => handleCancelSubscription(subscription)}
                          disabled={cancellingSubscription === subscription.id}
                          className="px-4 py-2.5 bg-red-50 text-red-700 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 text-sm font-medium min-h-[44px] transition-colors"
                        >
                          {cancellingSubscription === subscription.id
                            ? "Opzeggen..."
                            : "Zeg op"}
                        </button>
                      )}
                      {(subscription.status === "cancelled" ||
                        subscription.status === "lapsed") && (
                        <button
                          onClick={() => handleDeleteSubscriptions([subscription])}
                          disabled={deletingSubscriptions}
                          className="px-4 py-2.5 bg-white text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 text-sm font-medium min-h-[44px]"
                        >
                          Verwijderen
                        </button>
                      )}
                    </div>
                  </div>
                  </div>
                </details>
              ))}
            </div>
          )}
        </div>
      ) : view === "members" ? (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-xl font-bold">Ledenlijst</h2>
            <div className="flex flex-wrap justify-end gap-2">
              <MembersImportExport members={members} onImported={fetchMembers} />
              <button
                onClick={() => fetchMembers()}
                disabled={membersLoading}
                className="px-4 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 text-sm disabled:opacity-50"
              >
                {membersLoading ? "Laden..." : "Vernieuwen"}
              </button>
            </div>
          </div>

          <form
            onSubmit={handleAddMember}
            className="bg-white rounded-lg border border-gray-200 p-4 mb-4 flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              required
              value={newMemberName}
              onChange={(e) => setNewMemberName(e.target.value)}
              placeholder="Bandnaam"
              className="flex-1 px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-base"
            />
            <input
              type="email"
              required
              value={newMemberEmail}
              onChange={(e) => setNewMemberEmail(e.target.value)}
              placeholder="E-mailadres"
              className="flex-1 px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-base"
            />
            <input
              type="tel"
              required
              value={newMemberPhone}
              onChange={(e) => setNewMemberPhone(e.target.value)}
              placeholder="Telefoonnummer"
              className="flex-1 px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-base"
            />
            <button
              type="submit"
              disabled={addingMember}
              className="px-4 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 text-sm shrink-0"
            >
              {addingMember ? "Toevoegen..." : "Band toevoegen"}
            </button>
          </form>
          <p className="text-xs text-gray-500 mb-4 -mt-2">
            Dit is de lijst van wie de oefenruimte mag boeken (niet de hele ledenadministratie).
            Bestaat de band al? Vul dezelfde bandnaam in met een ander e-mailadres om een extra
            bandlid toe te voegen - iedereen in de band krijgt dan de mails. Speelt iemand niet in
            een band (solo, duo, les)? Gebruik dan de eigen naam als bandnaam. Telefoonnummer is
            verplicht. Met Exporteren/Importeren werk je de lijst bij via Excel (CSV).
          </p>

          {memberError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm mb-4">
              {memberError}
            </div>
          )}

          {members.length === 0 ? (
            <div className="text-center py-12 text-gray-500 bg-white rounded-lg border border-gray-200">
              Nog geen leden toegevoegd.
            </div>
          ) : (
            <div className="space-y-3">
              {Object.entries(
                members.reduce<Record<string, Member[]>>((acc, m) => {
                  (acc[m.name] ??= []).push(m);
                  return acc;
                }, {})
              )
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([bandName, bandMembers]) => (
                  <details
                    key={bandName}
                    className="group bg-white rounded-lg border border-gray-200"
                  >
                    <summary className="flex items-start gap-2 p-3 sm:p-4 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                      <span className="mt-0.5 text-gray-400 transition-transform group-open:rotate-90" aria-hidden>
                        ▸
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">
                          {bandName}
                          {!bandMembers.some((m) => m.active) && (
                            <span className="ml-2 inline-block px-2 py-0.5 rounded-full text-xs font-normal bg-gray-100 text-gray-500">
                              inactief
                            </span>
                          )}
                          {!bandMembers.some((m) => m.phone) && (
                            <span className="ml-2 text-xs font-normal text-amber-700">
                              ⚠ nog geen telefoonnummer
                            </span>
                          )}
                        </p>
                        <p className="text-sm text-gray-500 truncate">
                          {bandMembers.length === 1 ? "1 adres" : `${bandMembers.length} adressen`}
                          {subscriptions.some(
                            (sub) =>
                              sub.status === "active" &&
                              sub.band_name.toLowerCase() === bandName.toLowerCase()
                          )
                            ? " · vaste plek"
                            : ""}
                          {keysLabel(bandName)}
                        </p>
                      </div>
                    </summary>
                    <div className="px-3 pb-3 sm:px-4 sm:pb-4 pt-3 border-t border-gray-100">
                    <div className="space-y-2 mb-3">
                      {bandMembers.map((member) => (
                        <div
                          key={member.id}
                          className="flex items-center justify-between gap-2 pl-3 border-l-2 border-gray-100"
                        >
                          <div className="min-w-0">
                            {editingMember?.id === member.id ? (
                              <form
                                className="flex flex-wrap gap-1"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  handleSaveMember(member, editingMember.email, editingMember.phone);
                                }}
                              >
                                <input
                                  type="email"
                                  required
                                  autoFocus
                                  aria-label="E-mailadres"
                                  value={editingMember.email}
                                  onChange={(e) =>
                                    setEditingMember({ ...editingMember, email: e.target.value })
                                  }
                                  placeholder="E-mailadres"
                                  className="w-56 max-w-full px-2 py-1 border border-gray-300 rounded text-sm"
                                />
                                <input
                                  type="tel"
                                  aria-label="Telefoonnummer"
                                  value={editingMember.phone}
                                  onChange={(e) =>
                                    setEditingMember({ ...editingMember, phone: e.target.value })
                                  }
                                  placeholder="Telefoonnummer"
                                  className="w-36 px-2 py-1 border border-gray-300 rounded text-sm"
                                />
                                <button
                                  type="submit"
                                  disabled={savingMember}
                                  className="px-2 py-1 bg-blue-600 text-white rounded text-xs disabled:opacity-50"
                                >
                                  {savingMember ? "Opslaan..." : "Opslaan"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingMember(null)}
                                  className="px-2 py-1 text-gray-500 text-xs"
                                >
                                  Annuleer
                                </button>
                              </form>
                            ) : (
                              <>
                              <p className="text-sm text-gray-600 truncate">{member.email}</p>
                              <p className="text-sm text-gray-500">
                                {member.phone ? (
                                  <>
                                    <a href={`tel:${member.phone}`} className="hover:underline">
                                      📞 {member.phone}
                                    </a>
                                    {whatsappLink(member.phone, "") && (
                                      <a
                                        href={
                                          whatsappLink(
                                            member.phone,
                                            fillTemplate(waTemplates.general, { band: member.name })
                                          )!
                                        }
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="ml-2 text-xs text-green-700 hover:underline"
                                      >
                                        WhatsApp
                                      </a>
                                    )}
                                  </>
                                ) : (
                                  <span className="text-gray-400">geen telefoonnummer</span>
                                )}{" "}
                                <button
                                  onClick={() =>
                                    setEditingMember({
                                      id: member.id,
                                      email: member.email,
                                      phone: member.phone ?? "",
                                    })
                                  }
                                  className="text-xs text-blue-600 hover:text-blue-700"
                                >
                                  wijzig e-mail/telefoon
                                </button>
                              </p>
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              onClick={() => handleToggleMember(member)}
                              disabled={togglingMember === member.id}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium min-h-[36px] disabled:opacity-50 ${
                                member.active
                                  ? "bg-green-50 text-green-800 border border-green-200 hover:bg-green-100"
                                  : "bg-gray-100 text-gray-500 border border-gray-200 hover:bg-gray-200"
                              }`}
                            >
                              {member.active ? "Actief lid" : "Inactief"}
                            </button>
                            <button
                              onClick={() => handleDeleteMember(member)}
                              disabled={deletingMember === member.id}
                              className="px-3 py-1.5 rounded-lg text-xs font-medium min-h-[36px] bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 disabled:opacity-50"
                            >
                              Verwijder
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2 pl-3">
                      <input
                        type="email"
                        value={newEmailByBand[bandName] || ""}
                        onChange={(e) =>
                          setNewEmailByBand((prev) => ({ ...prev, [bandName]: e.target.value }))
                        }
                        placeholder="Extra e-mailadres voor deze band"
                        className="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                      />
                      <input
                        type="tel"
                        value={newPhoneByBand[bandName] || ""}
                        onChange={(e) =>
                          setNewPhoneByBand((prev) => ({ ...prev, [bandName]: e.target.value }))
                        }
                        placeholder="Telefoonnummer"
                        className="w-40 min-w-0 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                      />
                      <button
                        onClick={() => handleAddEmailToBand(bandName)}
                        disabled={addingEmailFor === bandName}
                        className="px-3 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 text-sm disabled:opacity-50 shrink-0"
                      >
                        {addingEmailFor === bandName ? "Toevoegen..." : "Toevoegen"}
                      </button>
                    </div>
                    </div>
                  </details>
                ))}
            </div>
          )}
        </div>
      ) : (
        <>
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-xl font-bold">Boekingen beheren</h2>
        <div className="flex gap-2">
          <button
            onClick={() => setShowAddBooking((v) => !v)}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium"
          >
            {showAddBooking ? "Annuleren" : "+ Toevoegen"}
          </button>
          <button
            onClick={() => {
              fetchBookings();
              fetchSubscriptions();
              fetchSwaps();
            }}
            disabled={loading}
            className="px-4 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 text-sm disabled:opacity-50"
          >
            {loading ? "Laden..." : "Vernieuwen"}
          </button>
        </div>
      </div>

      <p className="text-sm text-gray-600 mb-6">
        De weekplanning van de oefenruimte: losse boekingen en vaste reserveringen. Tik op een
        blok voor de contactgegevens, om te bellen of te WhatsAppen, een vaste repetitie deze ene
        keer te verplaatsen of vrij te geven, een verplaatsing terug te draaien of een losse
        boeking te annuleren (met terugbetaling). Met{" "}
        <strong>+ Toevoegen</strong> zet je er zelf een boeking of vaste reservering in. Bij een
        losse boeking kies je of de band nog moet betalen (betaallink per mail) of niet.
      </p>

      {showAddBooking && (
        <form
          onSubmit={handleAddBooking}
          className="bg-white rounded-lg border border-gray-200 p-4 mb-6 space-y-3"
        >
          <p className="text-xs text-gray-500">
            Staat direct vast (bij een herhaling als actieve vaste reservering, die gewoon de
            rekeningen krijgt). Je kunt ook verder vooruit plannen dan leden zelf mogen.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Bandnaam"
              value={addBookingForm.bandName}
              onChange={(e) => setAddBookingForm((f) => ({ ...f, bandName: e.target.value }))}
              className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
            />
            <input
              type="text"
              required
              placeholder="Contactpersoon"
              value={addBookingForm.contactName}
              onChange={(e) => setAddBookingForm((f) => ({ ...f, contactName: e.target.value }))}
              className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
            />
            <input
              type="email"
              required
              placeholder="E-mailadres"
              value={addBookingForm.contactEmail}
              onChange={(e) =>
                setAddBookingForm((f) => ({ ...f, contactEmail: e.target.value }))
              }
              className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
            />
            <input
              type="tel"
              placeholder="Telefoon (optioneel)"
              value={addBookingForm.contactPhone}
              onChange={(e) =>
                setAddBookingForm((f) => ({ ...f, contactPhone: e.target.value }))
              }
              className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
            />
            <select
              value={addBookingForm.recurrence}
              onChange={(e) =>
                setAddBookingForm((f) => ({
                  ...f,
                  recurrence: e.target.value as "once" | "weekly" | "biweekly",
                }))
              }
              className="px-3 py-2.5 border border-gray-300 rounded-lg text-base sm:col-span-2"
            >
              <option value="once">Eenmalig, op een datum</option>
              <option value="weekly">Vaste reservering, elke week</option>
              <option value="biweekly">Vaste reservering, om de week</option>
            </select>
            <input
              type="date"
              title={addBookingForm.recurrence === "once" ? "Datum" : "Eerste keer"}
              required
              value={addBookingForm.slotDate}
              onChange={(e) => setAddBookingForm((f) => ({ ...f, slotDate: e.target.value }))}
              className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
            />
            <select
              value={addBookingForm.dagdeelId}
              onChange={(e) => setAddBookingForm((f) => ({ ...f, dagdeelId: e.target.value }))}
              className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
            >
              {config.dagdelen.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            {addBookingForm.recurrence === "once" && (
              <fieldset className="sm:col-span-2 text-sm space-y-1">
                <legend className="font-medium text-gray-700 mb-1">Betaling</legend>
                <label className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="payment"
                    checked={addBookingForm.payment === "request"}
                    onChange={() => setAddBookingForm((f) => ({ ...f, payment: "request" }))}
                    className="mt-1"
                  />
                  <span>
                    Band moet nog betalen: de bevestigingsmail krijgt een betaallink. Je ziet hem
                    onder Betalingen tot hij betaald is.
                  </span>
                </label>
                <label className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="payment"
                    checked={addBookingForm.payment === "none"}
                    onChange={() => setAddBookingForm((f) => ({ ...f, payment: "none" }))}
                    className="mt-1"
                  />
                  <span>Al geregeld of niet nodig (bijv. contant betaald of een oude afspraak)</span>
                </label>
              </fieldset>
            )}
            {addBookingForm.recurrence !== "once" && (
                  <select
                    value={addBookingForm.storageUnit}
                    onChange={(e) => setAddBookingForm((f) => ({ ...f, storageUnit: e.target.value }))}
                    className="px-3 py-2.5 border border-gray-300 rounded-lg text-base"
                  >
                    <option value="">Geen opslagruimte</option>
                    {config.storage.units.map((u) => (
                      <option key={u} value={u} disabled={storageUnitsInUse.includes(u)}>
                        Opslagruimte {u}
                        {storageUnitsInUse.includes(u) ? " (bezet)" : ""}
                      </option>
                    ))}
                  </select>
            )}
          </div>
          {addBookingError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
              {addBookingError}
            </div>
          )}
          <button
            type="submit"
            disabled={addingBooking}
            className="px-4 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 text-sm"
          >
            {addingBooking
              ? "Toevoegen..."
              : addBookingForm.recurrence === "once"
                ? "Boeking toevoegen"
                : "Vaste reservering toevoegen"}
          </button>
        </form>
      )}

      {(() => {
        const weekEnd = new Date(calWeekStart);
        weekEnd.setDate(weekEnd.getDate() + 6);
        const weekNumber = isoWeek(calWeekStart);
        const days: Date[] = Array.from({ length: 7 }, (_, i) => {
          const d = new Date(calWeekStart);
          d.setDate(d.getDate() + i);
          return d;
        });

        return (
          <>
            <div className="flex items-center justify-between gap-2 mb-4">
              <button
                onClick={() => {
                  const d = new Date(calWeekStart);
                  d.setDate(d.getDate() - 7);
                  setCalWeekStart(d);
                }}
                className="px-3 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 text-sm"
              >
                &larr; Vorige week
              </button>
              <h3 className="text-sm sm:text-base font-semibold text-center">
                {calWeekStart.toLocaleDateString("nl-NL", { day: "numeric", month: "short" })}
                {" – "}
                {weekEnd.toLocaleDateString("nl-NL", { day: "numeric", month: "short" })}
                <span className="block text-xs font-normal text-gray-500">
                  Week {weekNumber} ({weekNumber % 2 === 0 ? "even" : "oneven"})
                </span>
              </h3>
              <button
                onClick={() => {
                  const d = new Date(calWeekStart);
                  d.setDate(d.getDate() + 7);
                  setCalWeekStart(d);
                }}
                className="px-3 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 text-sm"
              >
                Volgende week &rarr;
              </button>
            </div>

            <div className="flex items-center gap-4 mb-4 text-xs text-gray-500">
              <span className="flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded-sm bg-green-100 border border-green-300" />
                Bevestigd
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded-sm bg-yellow-100 border border-yellow-300" />
                In afwachting
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded-sm bg-blue-100 border border-blue-300" />
                Vaste reservering
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2 sm:gap-3">
              {days.map((day) => {
                const dateStr = toLocalDateStr(day);
                const weekday = day.getDay();
                return (
                  <div
                    key={dateStr}
                    className="bg-white rounded-lg border border-gray-200 p-2 sm:p-3"
                  >
                    <div className="text-sm font-semibold text-gray-700 mb-2 text-center">
                      {DAY_NAMES_NL[weekday]}
                      <br />
                      <span className="text-xs text-gray-500">
                        {day.toLocaleDateString("nl-NL", { day: "numeric", month: "short" })}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {config.dagdelen.map((dagdeel) => {
                        const startTime = `${dagdeel.startHour.toString().padStart(2, "0")}:00`;
                        const endHour = dagdeel.startHour + config.slotDurationMinutes / 60;
                        const endTime = `${endHour.toString().padStart(2, "0")}:00`;

                        const booking = bookings.find(
                          (b) =>
                            b.slot_date === dateStr &&
                            b.slot_start_time.slice(0, 5) === startTime
                        );
                        const subscription = subscriptions.find(
                          (s) =>
                            (s.status === "active" ||
                              (s.status === "cancelled" && !!s.active_until)) &&
                            s.weekday === weekday &&
                            s.dagdeel_id === dagdeel.id &&
                            occursOn(s, dateStr)
                        );
                        const swappedAway =
                          subscription &&
                          swaps.some(
                            (sw) => sw.subscription_id === subscription.id && sw.original_date === dateStr
                          );
                        const swappedIn = swaps.find(
                          (sw) => sw.new_date === dateStr && sw.new_dagdeel_id === dagdeel.id
                        );
                        const swappedInSubscription = swappedIn
                          ? subscriptions.find((s) => s.id === swappedIn.subscription_id)
                          : undefined;

                        if (booking) {
                          return (
                            <button
                              key={dagdeel.id}
                              onClick={() =>
                                openCalDetail({
                                  kind: "booking",
                                  date: dateStr,
                                  time: `${startTime} – ${endTime}`,
                                  dagdeelLabel: dagdeel.label,
                                  bandName: booking.band_name,
                                  contactName: booking.contact_name,
                                  contactEmail: booking.contact_email,
                                  contactPhone: booking.contact_phone,
                                  subtitle:
                                    booking.status === "confirmed"
                                      ? "Losse boeking, bevestigd"
                                      : "Losse boeking, wacht op betaling",
                                  booking,
                                })
                              }
                              disabled={cancelling === booking.id}
                              title={`${booking.contact_name} · ${booking.contact_email}${booking.contact_phone ? " · " + booking.contact_phone : ""}`}
                              className={`w-full text-left text-xs sm:text-sm py-2 sm:py-2.5 px-1.5 sm:px-2 rounded border ${
                                booking.status === "confirmed"
                                  ? "bg-green-100 border-green-300 hover:bg-green-200 cursor-pointer"
                                  : "bg-yellow-100 border-yellow-300 hover:bg-yellow-200 cursor-pointer"
                              }`}
                            >
                              <span className="block font-medium">{dagdeel.label}</span>
                              <span className="block text-[10px] sm:text-xs opacity-75">
                                {startTime} – {endTime}
                              </span>
                              <span className="block text-[10px] sm:text-xs truncate font-medium">
                                {booking.band_name}
                              </span>
                            </button>
                          );
                        }

                        if (swappedInSubscription) {
                          return (
                            <button
                              key={dagdeel.id}
                              onClick={() =>
                                openCalDetail({
                                  kind: "swap",
                                  date: dateStr,
                                  time: `${startTime} – ${endTime}`,
                                  dagdeelLabel: dagdeel.label,
                                  bandName: swappedInSubscription.band_name,
                                  contactName: swappedInSubscription.contact_name,
                                  contactEmail: swappedInSubscription.contact_email,
                                  contactPhone: swappedInSubscription.contact_phone,
                                  subtitle: `Vaste reservering (${formatRhythm(swappedInSubscription)}), deze keer hierheen verplaatst van ${formatShortDate(swappedIn!.original_date)}`,
                                  swapId: swappedIn!.id,
                                })
                              }
                              title={`${swappedInSubscription.contact_name} · ${swappedInSubscription.contact_email}${swappedInSubscription.contact_phone ? " · " + swappedInSubscription.contact_phone : ""}`}
                              className="w-full text-left text-xs sm:text-sm py-2 sm:py-2.5 px-1.5 sm:px-2 rounded border bg-blue-100 border-blue-300 hover:bg-blue-200 cursor-pointer"
                            >
                              <span className="block font-medium">{dagdeel.label}</span>
                              <span className="block text-[10px] sm:text-xs opacity-75">
                                {startTime} – {endTime} · Vast (geruild)
                              </span>
                              <span className="block text-[10px] sm:text-xs truncate font-medium">
                                {swappedInSubscription.band_name}
                              </span>
                            </button>
                          );
                        }

                        const released =
                          subscription &&
                          swaps.find(
                            (sw) =>
                              sw.subscription_id === subscription.id &&
                              sw.original_date === dateStr &&
                              !sw.new_date
                          );
                        if (subscription && released) {
                          return (
                            <button
                              key={dagdeel.id}
                              onClick={() =>
                                openCalDetail({
                                  kind: "swap",
                                  date: dateStr,
                                  time: `${startTime} – ${endTime}`,
                                  dagdeelLabel: dagdeel.label,
                                  bandName: subscription.band_name,
                                  contactName: subscription.contact_name,
                                  contactEmail: subscription.contact_email,
                                  contactPhone: subscription.contact_phone,
                                  subtitle: `Vaste reservering (${formatRhythm(subscription)}), deze keer vrijgegeven`,
                                  swapId: released.id,
                                  released: true,
                                })
                              }
                              className="w-full text-left text-xs sm:text-sm py-2 sm:py-2.5 px-1.5 sm:px-2 rounded border border-dashed border-gray-300 bg-white text-gray-500 hover:bg-gray-50 cursor-pointer"
                            >
                              <span className="block font-medium">{dagdeel.label}</span>
                              <span className="block text-[10px] sm:text-xs opacity-75">
                                {startTime} – {endTime} · Vrijgegeven
                              </span>
                              <span className="block text-[10px] sm:text-xs truncate line-through">
                                {subscription.band_name}
                              </span>
                            </button>
                          );
                        }

                        if (subscription && !swappedAway) {
                          return (
                            <button
                              key={dagdeel.id}
                              onClick={() =>
                                openCalDetail({
                                  kind: "subscription",
                                  date: dateStr,
                                  time: `${startTime} – ${endTime}`,
                                  dagdeelLabel: dagdeel.label,
                                  bandName: subscription.band_name,
                                  contactName: subscription.contact_name,
                                  contactEmail: subscription.contact_email,
                                  contactPhone: subscription.contact_phone,
                                  subtitle: `Vaste reservering, ${formatRhythm(subscription)}${subscription.storage_unit ? ` · opslagruimte ${subscription.storage_unit}` : ""}`,
                                  subscriptionId: subscription.id,
                                })
                              }
                              title={`${subscription.contact_name} · ${subscription.contact_email}${subscription.contact_phone ? " · " + subscription.contact_phone : ""}`}
                              className="w-full text-left text-xs sm:text-sm py-2 sm:py-2.5 px-1.5 sm:px-2 rounded border bg-blue-100 border-blue-300 hover:bg-blue-200 cursor-pointer"
                            >
                              <span className="block font-medium">{dagdeel.label}</span>
                              <span className="block text-[10px] sm:text-xs opacity-75">
                                {startTime} – {endTime} · Vast
                              </span>
                              <span className="block text-[10px] sm:text-xs truncate font-medium">
                                {subscription.band_name}
                              </span>
                            </button>
                          );
                        }

                        return (
                          <div
                            key={dagdeel.id}
                            className="w-full text-xs sm:text-sm py-2 sm:py-2.5 px-1.5 sm:px-2 rounded border bg-gray-50 border-gray-200 text-gray-400"
                          >
                            <span className="block font-medium">{dagdeel.label}</span>
                            <span className="block text-[10px] sm:text-xs opacity-75">
                              {startTime} – {endTime}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        );
      })()}
      {calDetail && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setCalDetail(null)}
        >
          <div
            className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-xl p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <h3 className="text-lg font-bold">{calDetail.bandName}</h3>
                <p className="text-sm text-gray-600">
                  {new Date(calDetail.date + "T00:00:00").toLocaleDateString("nl-NL", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}{" "}
                  · {calDetail.dagdeelLabel} {calDetail.time}
                </p>
                {calDetail.subtitle && (
                  <p className="text-xs text-gray-500 mt-0.5">{calDetail.subtitle}</p>
                )}
              </div>
              <button
                onClick={() => setCalDetail(null)}
                className="p-2 -m-2 text-gray-400 hover:text-gray-600"
                aria-label="Sluiten"
              >
                ✕
              </button>
            </div>

            <div className="text-sm space-y-1.5 mb-4">
              <p className="font-medium">{calDetail.contactName}</p>
              <p>
                ✉️{" "}
                <a href={`mailto:${calDetail.contactEmail}`} className="text-blue-600 hover:underline">
                  {calDetail.contactEmail}
                </a>
              </p>
              {calDetail.contactPhone && (
                <p>
                  📞{" "}
                  <a href={`tel:${calDetail.contactPhone}`} className="text-blue-600 hover:underline">
                    {calDetail.contactPhone}
                  </a>
                </p>
              )}
              {(() => {
                const bandPhones = members.filter(
                  (m) =>
                    m.active &&
                    m.phone &&
                    m.name.trim().toLowerCase() === calDetail.bandName.trim().toLowerCase() &&
                    m.phone !== calDetail.contactPhone
                );
                return bandPhones.length > 0 ? (
                  <div className="pt-1">
                    <p className="text-xs text-gray-500">Andere bandleden:</p>
                    {bandPhones.map((m) => (
                      <p key={m.id}>
                        📞{" "}
                        <a href={`tel:${m.phone}`} className="text-blue-600 hover:underline">
                          {m.phone}
                        </a>{" "}
                        <span className="text-gray-500">({m.email})</span>
                      </p>
                    ))}
                  </div>
                ) : null;
              })()}
            </div>

            <div className="flex flex-wrap gap-2">
              {calDetail.contactPhone && (
                <a
                  href={`tel:${calDetail.contactPhone}`}
                  className="flex-1 text-center px-4 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 text-sm"
                >
                  Bellen
                </a>
              )}
              {whatsappLink(calDetail.contactPhone, "") && (
                <a
                  href={
                    whatsappLink(
                      calDetail.contactPhone,
                      fillTemplate(waTemplates.repetition, {
                        naam: calDetail.contactName,
                        band: calDetail.bandName,
                        datum: new Date(calDetail.date + "T00:00:00").toLocaleDateString("nl-NL", {
                          weekday: "long",
                          day: "numeric",
                          month: "long",
                        }),
                        dagdeel: calDetail.dagdeelLabel.toLowerCase(),
                      })
                    )!
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 text-center px-4 py-2.5 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700 text-sm"
                >
                  WhatsApp
                </a>
              )}
              {calDetail.swapId && (
                <button
                  onClick={async () => {
                    const ok = await handleUndoSwap(
                      calDetail.swapId!,
                      `${calDetail.bandName}: ${calDetail.subtitle ?? ""}`
                    );
                    if (ok) setCalDetail(null);
                  }}
                  className="flex-1 px-4 py-2.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-lg font-medium hover:bg-amber-100 text-sm"
                >
                  {calDetail.released ? "Vrijgave terugdraaien" : "Verplaatsing terugdraaien"}
                </button>
              )}
              {calDetail.booking?.status === "confirmed" && (
                <button
                  onClick={async () => {
                    const booking = calDetail.booking!;
                    setCalDetail(null);
                    await handleCancel(booking);
                  }}
                  className="flex-1 px-4 py-2.5 bg-red-50 text-red-700 border border-red-200 rounded-lg font-medium hover:bg-red-100 text-sm"
                >
                  Boeking annuleren
                </button>
              )}
            </div>
            {calDetail.kind === "subscription" && calDetail.subscriptionId && (
              <div className="mt-3">
                <AdminRepetitionActions
                  subscriptionId={calDetail.subscriptionId}
                  date={calDetail.date}
                  bandName={calDetail.bandName}
                  onDone={async () => {
                    setCalDetail(null);
                    await fetchSwaps();
                  }}
                />
              </div>
            )}
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
