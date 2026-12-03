"use client";

import { useEffect, useState } from "react";
import { CloseIcon, ShareIcon } from "@/components/icons";
import { isDesktopShell, isEmbedded } from "./display-mode";

const SEEN_KEY = "ecopoli:install-hint";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Hint = { kind: "android"; event: BeforeInstallPromptEvent } | { kind: "ios" } | null;

function alreadySeen(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) !== null;
  } catch {
    return true; // sin almacenamiento no podemos recordar: mejor no molestar
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, String(Date.now()));
  } catch {
    // nada
  }
}

function isInstalled(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIOS(): boolean {
  const ua = window.navigator.userAgent;
  // iPadOS se presenta como Mac, pero con pantalla táctil.
  return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1);
}

/**
 * Aviso discreto para "Añadir a la pantalla de inicio". Aparece una sola vez
 * (se recuerda en localStorage) y se puede cerrar.
 * - Android/Chrome: usa el evento beforeinstallprompt y el botón "Instalar".
 * - iPhone/iPad: explica Compartir → Añadir a inicio (Safari no tiene evento).
 */
export default function InstallPrompt() {
  const [hint, setHint] = useState<Hint>(null);

  useEffect(() => {
    if (isEmbedded() || isDesktopShell() || isInstalled() || alreadySeen()) return;
    if (!window.matchMedia("(max-width: 768px)").matches) return;

    let timer: number | undefined;
    const show = (next: Hint) => {
      window.clearTimeout(timer);
      // Un momento después de abrir, para no tapar la primera impresión.
      timer = window.setTimeout(() => {
        if (alreadySeen()) return;
        markSeen();
        setHint(next);
      }, 2500);
    };

    const onPrompt = (e: Event) => {
      e.preventDefault();
      show({ kind: "android", event: e as BeforeInstallPromptEvent });
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    if (isIOS()) show({ kind: "ios" });

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.clearTimeout(timer);
    };
  }, []);

  if (!hint) return null;

  const install = async () => {
    if (hint.kind !== "android") return;
    setHint(null);
    await hint.event.prompt().catch(() => {});
  };

  return (
    <div
      role="region"
      aria-label="Instalar EcoPoli"
      className="page-enter fixed inset-x-0 z-[70] mx-auto w-[calc(100%-32px)] max-w-[416px]"
      style={{ bottom: "calc(max(20px, var(--safe-bottom)) + 84px)" }}
    >
      <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 pl-4 shadow-[0_8px_24px_rgba(28,36,51,0.14)]">
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="text-[14px] font-bold">Añádela a tu pantalla de inicio</p>
          {hint.kind === "ios" ? (
            <p className="text-[13px] leading-snug text-muted">
              Toca <ShareIcon size={14} aria-label="Compartir" className="inline align-[-2px]" /> Compartir y luego
              «Añadir a inicio».
            </p>
          ) : (
            <p className="text-[13px] leading-snug text-muted">Ábrela como una app, a pantalla completa.</p>
          )}
        </div>
        {hint.kind === "android" && (
          <button
            type="button"
            onClick={install}
            className="min-h-11 shrink-0 rounded-xl bg-primary px-4 text-[14px] font-bold text-white"
          >
            Instalar
          </button>
        )}
        <button
          type="button"
          onClick={() => setHint(null)}
          aria-label="Cerrar aviso de instalación"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-page"
        >
          <CloseIcon size={18} aria-hidden />
        </button>
      </div>
    </div>
  );
}
