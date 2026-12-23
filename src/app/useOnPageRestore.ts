"use client";

import { useEffect, useEffectEvent } from "react";

// Gaat iemand vanaf Mollie met de Terug-knop terug, dan zet de browser de vorige pagina vaak
// precies terug zoals hij was (bfcache): zonder opnieuw te laden, dus met een knop die nog op
// "Even geduld..." staat. Deze hook meldt dat moment, zodat de pagina zich kan herstellen.
export function useOnPageRestore(onRestore: () => void) {
  const restore = useEffectEvent(onRestore);
  useEffect(() => {
    const handle = (e: PageTransitionEvent) => {
      if (e.persisted) restore();
    };
    window.addEventListener("pageshow", handle);
    return () => window.removeEventListener("pageshow", handle);
  }, []);
}
