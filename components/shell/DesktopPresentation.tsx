"use client";

import { useState, useSyncExternalStore } from "react";
import { CameraIcon, MapIcon, SunIcon, WindIcon } from "@/components/icons";
import { SITE_URL } from "@/config/site";
import { withBase } from "@/lib/base-path";

/** Pantalla del teléfono (iPhone de 6,1") y grosor del marco. */
const SCREEN_W = 390;
const SCREEN_H = 844;
const BEZEL = 14;
/** Alto de la franja superior con la isla (fuera del iframe). */
const ISLAND_STRIP = 52;
const PHONE_W = SCREEN_W + BEZEL * 2;
const PHONE_H = SCREEN_H + BEZEL * 2;
const MARGIN_Y = 48;

function subscribeResize(callback: () => void) {
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}

/** Escala del teléfono para que entre en pantallas bajas (nunca lo agranda). */
function useScale(): number {
  return useSyncExternalStore(
    subscribeResize,
    () => Math.min(1, Math.max(0.5, (window.innerHeight - MARGIN_Y) / PHONE_H)),
    () => 1,
  );
}

const TRY = [
  { Icon: WindIcon, title: "Aire", text: "AQI y contaminantes reales de Open-Meteo." },
  { Icon: SunIcon, title: "UV", text: "Índice actual, pico del día y consejos." },
  { Icon: CameraIcon, title: "Clasificar", text: "Sube una foto y el modelo te dice a qué tacho va." },
  { Icon: MapIcon, title: "Mapa", text: "Tachos y reportes del campus (datos simulados)." },
] as const;

/**
 * Presentación para computadora: texto, código QR y la app real funcionando
 * dentro de la silueta de un teléfono (un <iframe> a la misma URL).
 */
export default function DesktopPresentation() {
  const scale = useScale();
  // Solo se monta en el navegador: abre en el teléfono la misma pantalla que se pidió.
  const [src] = useState(() => window.location.href);
  const displayUrl = SITE_URL.replace(/^https?:\/\//, "").replace(/\/$/, "");

  return (
    <div className="fixed inset-0 overflow-auto bg-[#143D2C] text-white">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(60%_55%_at_70%_40%,rgba(159,211,180,0.22),transparent_70%),radial-gradient(50%_60%_at_10%_90%,rgba(31,94,67,0.9),transparent_70%)]"
      />
      <div className="relative mx-auto grid min-h-full max-w-[1240px] grid-cols-1 items-center gap-x-14 px-10 py-6 min-[900px]:grid-cols-[minmax(260px,1fr)_auto] xl:grid-cols-[1fr_auto_1fr]">
        <section className="hidden max-w-[400px] flex-col gap-6 justify-self-end min-[900px]:flex">
          {/* Logo oficial, variante del kit para fondos oscuros (la normal tiene "Eco" en
              casi negro y no se leería sobre este verde). */}
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático de public/ */}
          <img
            src={withBase("/icons/ecopoli-logo-horizontal-oscuro.svg")}
            alt="EcoPoli"
            width={143}
            height={56}
            className="h-14 w-auto self-start"
          />
          <div className="flex flex-col gap-3">
            <h1 className="text-[40px] leading-[1.08] font-extrabold tracking-tight text-balance">
              EcoPoli está pensada para el celular
            </h1>
            <p className="text-[17px] leading-relaxed text-[#CFE6D8]">
              Calidad del aire y radiación UV donde estás, un clasificador de residuos con la cámara y el mapa de tachos
              del campus ESPOCH, en Riobamba.
            </p>
          </div>
          <div className="flex items-center gap-4 rounded-3xl bg-white/8 p-4 ring-1 ring-white/15">
            {/* eslint-disable-next-line @next/next/no-img-element -- QR generado en el build (scripts/gen-qr.mjs) */}
            <img
              src={withBase("/qr.svg")}
              alt={`Código QR para abrir ${displayUrl}`}
              width={124}
              height={124}
              className="shrink-0 rounded-xl bg-white p-1.5"
            />
            <div className="flex flex-col gap-1.5">
              <p className="text-[15px] font-bold">Ábrela en tu teléfono</p>
              <p className="text-[13px] leading-snug text-[#CFE6D8]">
                Escanea el código con la cámara y añádela a la pantalla de inicio.
              </p>
              <a href={SITE_URL} className="text-[13px] font-semibold break-all text-[#9FD3B4] underline">
                {displayUrl}
              </a>
            </div>
          </div>
          <p className="text-[13px] text-[#CFE6D8]">
            O pruébala aquí mismo con el mouse →
          </p>
        </section>

        <div
          className="relative justify-self-center"
          style={{ width: PHONE_W * scale, height: PHONE_H * scale }}
        >
          <div
            className="absolute top-0 left-0 origin-top-left"
            style={{ width: PHONE_W, height: PHONE_H, transform: `scale(${scale})` }}
          >
            {/* Botones laterales */}
            <span aria-hidden className="absolute top-[170px] -left-[3px] h-[34px] w-[4px] rounded-l bg-[#2A313D]" />
            <span aria-hidden className="absolute top-[226px] -left-[3px] h-[64px] w-[4px] rounded-l bg-[#2A313D]" />
            <span aria-hidden className="absolute top-[302px] -left-[3px] h-[64px] w-[4px] rounded-l bg-[#2A313D]" />
            <span aria-hidden className="absolute top-[250px] -right-[3px] h-[100px] w-[4px] rounded-r bg-[#2A313D]" />
            {/* Marco */}
            <div
              className="relative h-full w-full rounded-[62px] bg-[#0E1116] shadow-[0_0_0_2px_#3A4250,0_50px_100px_rgba(0,0,0,0.45),inset_0_0_0_2px_#1C2129]"
              style={{ padding: BEZEL }}
            >
              <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[48px] bg-page">
                {/* Franja de la isla: es parte del marco, no del contenido, así que nada
                    del iframe pasa por debajo al hacer scroll. */}
                <div aria-hidden className="relative shrink-0" style={{ height: ISLAND_STRIP }}>
                  <span className="absolute top-[11px] left-1/2 h-[34px] w-[122px] -translate-x-1/2 rounded-full bg-black" />
                </div>
                <iframe
                  src={src}
                  title="EcoPoli funcionando dentro de un teléfono"
                  allow="camera; geolocation"
                  className="block w-full flex-1 border-0"
                />
                {/* Indicador de inicio */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute bottom-[7px] left-1/2 h-[5px] w-[134px] -translate-x-1/2 rounded-full bg-[#16181D]/80"
                />
              </div>
            </div>
          </div>
        </div>

        <aside className="hidden max-w-[300px] flex-col gap-4 xl:flex" aria-label="Qué puedes probar">
          <p className="text-[13px] font-semibold tracking-[0.8px] text-[#9FD3B4] uppercase">Qué puedes probar</p>
          <ul className="flex flex-col gap-4">
            {TRY.map(({ Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#9FD3B4]">
                  <Icon size={20} aria-hidden />
                </span>
                <span className="flex flex-col">
                  <span className="text-[15px] font-bold">{title}</span>
                  <span className="text-[13px] leading-snug text-[#CFE6D8]">{text}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-[12px] leading-snug text-[#CFE6D8]">
            Proyecto de Sostenibilidad Ambiental · ESPOCH. Los tachos y reportes del campus son simulados.
          </p>
        </aside>
      </div>
    </div>
  );
}
