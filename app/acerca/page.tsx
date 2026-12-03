import type { Metadata } from "next";
import Link from "next/link";
import SimulatedBanner from "@/components/SimulatedBanner";
import { ChevronLeftIcon } from "@/components/icons";
import { TACHOS, TACHOS_NOTA, WASTE_CATEGORIES } from "@/config/tachos";
import { withBase } from "@/lib/base-path";

export const metadata: Metadata = { title: "Acerca de" };

const ODS = [
  { n: 3, name: "Salud y bienestar", why: "Avisa cuándo el aire o el sol pueden dañar tu salud." },
  { n: 11, name: "Ciudades y comunidades sostenibles", why: "Calidad del aire urbana y gestión de residuos del campus." },
  { n: 12, name: "Producción y consumo responsables", why: "Separar bien los residuos para que se puedan reciclar." },
  { n: 13, name: "Acción por el clima", why: "Datos ambientales abiertos para decidir con información." },
];

const SOURCES = [
  {
    name: "Open-Meteo · Air Quality API",
    detail: "Calidad del aire y radiación UV. Datos modelados (celdas de ~45 km), no un sensor en tu calle.",
    license: "CC-BY 4.0",
    url: "https://open-meteo.com/",
  },
  {
    name: "Copernicus Atmosphere Monitoring Service (CAMS)",
    detail: "Modelo europeo detrás de los datos de aire y UV de Open-Meteo.",
    license: "CC-BY 4.0 (vía Open-Meteo)",
    url: "https://atmosphere.copernicus.eu/",
  },
  {
    name: "TrashNet (G. Thung y M. Yang, Stanford)",
    detail: "Fotos de plástico, vidrio, metal, papel, cartón y basura para entrenar el clasificador.",
    license: "MIT",
    url: "https://github.com/garythung/trashnet",
  },
  {
    name: "Garbage Classification (12 classes) · Kaggle",
    detail: "Fotos de pilas y residuos orgánicos para el clasificador (se usó una copia publicada en Hugging Face).",
    license: "Licencia por confirmar",
    url: "https://www.kaggle.com/datasets/mostafaabla/garbage-classification",
  },
  {
    name: "OpenStreetMap",
    detail: "Fondo del mapa y contorno del campus ESPOCH.",
    license: "© colaboradores de OpenStreetMap, ODbL",
    url: "https://www.openstreetmap.org/copyright",
  },
];

export default function Page() {
  return (
    <main className="flex flex-col gap-6 px-5 pt-7">
      <header className="flex items-center gap-3">
        <Link
          href="/"
          aria-label="Volver al inicio"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface"
        >
          <ChevronLeftIcon aria-hidden />
        </Link>
        <h1 className="text-[24px] font-extrabold">Acerca de EcoPoli</h1>
      </header>

      {/* Logo oficial (kit de marca), tal cual. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático de public/ */}
      <img
        src={withBase("/icons/ecopoli-logo-horizontal.svg")}
        alt="EcoPoli"
        width={163}
        height={64}
        className="h-16 w-auto self-start"
      />

      <section className="flex flex-col gap-2" aria-labelledby="proposito">
        <h2 id="proposito" className="text-[17px] font-bold">
          Para qué sirve
        </h2>
        <p className="text-[14px] leading-relaxed">
          EcoPoli es una app ciudadana para Riobamba: te dice cómo está el aire y la radiación UV donde estás, te
          ayuda a saber a qué tacho va cada residuo y recoge reportes de basura acumulada en el campus de la ESPOCH
          para calcular cuántos tachos hacen falta y dónde.
        </p>
        <p className="text-[13px] text-muted">
          Proyecto de la materia Sostenibilidad Ambiental · Escuela Superior Politécnica de Chimborazo.
        </p>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="ods">
        <h2 id="ods" className="text-[17px] font-bold">
          Objetivos de Desarrollo Sostenible
        </h2>
        <ul className="flex flex-col gap-2">
          {ODS.map((o) => (
            <li key={o.n} className="flex gap-3 rounded-2xl border border-line bg-surface p-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-[15px] font-extrabold text-white">
                {o.n}
              </span>
              <span className="flex flex-col">
                <span className="text-[14px] font-bold">{o.name}</span>
                <span className="text-[13px] text-muted">{o.why}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="demo">
        <h2 id="demo" className="text-[17px] font-bold">
          Datos simulados
        </h2>
        <SimulatedBanner className="self-start" />
        <p className="text-[13px] text-muted">
          Los tachos y reportes del campus que ves en el mapa son un escenario de prueba mientras el equipo hace el
          recorrido real. El aire y el UV sí son datos reales de Open-Meteo.
        </p>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="tachos">
        <h2 id="tachos" className="text-[17px] font-bold">
          Colores de los tachos
        </h2>
        <ul className="flex flex-col gap-1.5">
          {WASTE_CATEGORIES.map((c) => (
            <li key={c} className="flex items-center gap-2.5 text-[13px]">
              <span className="h-4 w-4 shrink-0 rounded border border-black/10" style={{ background: TACHOS[c].hex }} />
              <strong>{TACHOS[c].colorLabel}</strong> · {TACHOS[c].label}: {TACHOS[c].examples.join(", ")}
            </li>
          ))}
        </ul>
        <p className="text-[12px] text-muted">{TACHOS_NOTA}</p>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="privacidad">
        <h2 id="privacidad" className="text-[17px] font-bold">
          Tu privacidad
        </h2>
        <ul className="list-disc pl-5 text-[13px] leading-relaxed">
          <li>Los reportes son anónimos: no guardamos tu nombre, correo ni cuenta.</li>
          <li>A las fotos les quitamos los datos ocultos (incluida la ubicación GPS) antes de guardarlas.</li>
          <li>La foto de Clasificar no se guarda, salvo que toques «Corregir».</li>
          <li>Tu ubicación solo se usa para pedir el aire y el UV (redondeada a ~1 km) o para marcar un reporte.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="equipo">
        <h2 id="equipo" className="text-[17px] font-bold">
          Equipo
        </h2>
        <p className="text-[14px]">[NOMBRES DEL EQUIPO]</p>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="fuentes">
        <h2 id="fuentes" className="text-[17px] font-bold">
          Fuentes de datos y atribuciones
        </h2>
        <ul className="flex flex-col gap-2">
          {SOURCES.map((s) => (
            <li key={s.name} className="rounded-2xl border border-line bg-surface p-3 text-[13px]">
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-bold text-primary underline">
                {s.name}
              </a>
              <p className="text-muted">{s.detail}</p>
              <p className="text-[12px] font-semibold">{s.license}</p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
