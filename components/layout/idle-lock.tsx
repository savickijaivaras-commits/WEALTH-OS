"use client";

import { useEffect } from "react";
import { ACTIVE_COOKIE, activeCookieOptions } from "@/lib/idle-lock";

const ACTIVITY = ["pointerdown", "pointermove", "keydown", "wheel", "touchmove"] as const;
const CHECK_EVERY = 5_000;

const isActive = () => document.cookie.split("; ").some((c) => c.startsWith(`${ACTIVE_COOKIE}=`));

/** Pratęsia sesiją, kol vartotojas ką nors daro, o nustojus – užrakina. Slapukas bendras visoms kortelėms. */
export function IdleLock() {
  useEffect(() => {
    let lastWrite = 0;
    let locking = false;

    const check = () => {
      if (isActive()) return true;
      if (!locking) {
        locking = true;
        // Pilnas perkrovimas pašalina duomenis iš ekrano ir atminties; sesiją užbaigia proxy.ts.
        window.location.replace("/login?locked=1");
      }
      return false;
    };
    const touch = () => {
      // Pirmiausia tikrinama: pažadinus kompiuterį, pelės judesys neturi atrakinti programos.
      if (Date.now() - lastWrite < CHECK_EVERY || !check()) return;
      lastWrite = Date.now();
      const { path, maxAge, sameSite } = activeCookieOptions;
      document.cookie = `${ACTIVE_COOKIE}=1; path=${path}; max-age=${maxAge}; samesite=${sameSite}`;
    };

    check();
    const timer = setInterval(check, CHECK_EVERY);
    for (const event of ACTIVITY) window.addEventListener(event, touch, { capture: true, passive: true });
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    return () => {
      clearInterval(timer);
      for (const event of ACTIVITY) window.removeEventListener(event, touch, { capture: true });
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
    };
  }, []);
  return null;
}
