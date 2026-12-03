"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import SimulatedBanner from "@/components/SimulatedBanner";
import {
  AddPhotoIcon,
  AlertIcon,
  ChevronLeftIcon,
  CloseIcon,
  LocateIcon,
  SpinnerIcon,
  SuccessIcon,
} from "@/components/icons";
import { isInsideCampus } from "@/config/campus";
import { TACHOS, WASTE_CATEGORIES, type WasteCategory } from "@/config/tachos";
import { photoForUpload } from "@/lib/classifier/image";
import { getDataStore, LABELS, QUANTITIES, type GeoPoint, type Quantity } from "@/lib/data";
import { pointFromParams, toNewReport, validateReport, type ReportErrors } from "@/lib/report-form";

const LocationPicker = dynamic(() => import("./LocationPicker"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-[#E4E2DC]" aria-hidden />,
});

const QUANTITY_HINT: Record<Quantity, string> = {
  poca: "Unos pocos objetos",
  media: "Como una bolsa",
  mucha: "Varias bolsas o un montón",
};

type GpsState = "idle" | "explain" | "locating" | "denied" | "unavailable" | "outside";

export default function ReportScreen() {
  const params = useSearchParams();
  const [point, setPoint] = useState<GeoPoint | null>(() => pointFromParams(params));
  const [wasteType, setWasteType] = useState<WasteCategory | null>(null);
  const [quantity, setQuantity] = useState<Quantity | null>(null);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [gps, setGps] = useState<GpsState>("idle");
  const [errors, setErrors] = useState<ReportErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ local: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [fromMap, setFromMap] = useState(() => point !== null);

  // Libera la vista previa de la foto.
  useEffect(() => () => (photo ? URL.revokeObjectURL(photo.url) : undefined), [photo]);

  const pick = (p: GeoPoint) => {
    setPoint(p);
    setErrors((e) => ({ ...e, point: undefined }));
  };

  const useGps = () => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGps("unavailable");
      return;
    }
    setGps("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        if (!isInsideCampus(p.lat, p.lon)) {
          setGps("outside");
          return;
        }
        setGps("idle");
        pick(p);
      },
      (err) => setGps(err.code === err.PERMISSION_DENIED ? "denied" : "unavailable"),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  };

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const blob = await photoForUpload(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "No pudimos abrir esa foto.");
    } finally {
      setPhotoBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const draft = { point, wasteType, quantity };
    const errs = validateReport(draft);
    setErrors(errs);
    if (Object.keys(errs).length) {
      document.getElementById(`campo-${Object.keys(errs)[0]}`)?.focus();
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const store = getDataStore();
      const photoUrl = photo ? await store.uploadPhoto(photo.blob, "reportes") : null;
      await store.addLitterReport(toNewReport(draft, photoUrl));
      setSaved({ local: store.kind === "local" });
      window.scrollTo({ top: 0 });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error desconocido.";
      setSaveError(
        photo
          ? `${msg} Puedes quitar la foto e intentar de nuevo.`
          : `${msg} Revisa tu conexión e intenta de nuevo.`,
      );
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setPoint(null);
    setWasteType(null);
    setQuantity(null);
    setPhoto(null);
    setErrors({});
    setSaved(null);
    setFromMap(false);
  };

  if (saved) {
    return (
      <main className="flex flex-col items-center gap-4 px-5 pt-16 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-primary-soft text-primary">
          <SuccessIcon size={34} aria-hidden />
        </span>
        <h1 className="text-[24px] font-extrabold" role="status">
          ¡Gracias! Reporte guardado
        </h1>
        <p className="max-w-[300px] text-[14px] text-muted">
          Tu reporte ayuda a decidir dónde hacen falta tachos en el campus. Es anónimo: no guardamos tu nombre ni tu
          cuenta.
        </p>
        {saved.local && (
          <p className="max-w-[320px] rounded-2xl border border-line bg-surface p-3 text-[12px] text-muted">
            Modo demo: el reporte se guardó solo en este dispositivo. Cuando la app tenga servidor, los reportes se
            compartirán con el equipo.
          </p>
        )}
        <div className="mt-2 flex w-full flex-col gap-2.5">
          <Link
            href="/mapa"
            className="flex min-h-[50px] items-center justify-center rounded-[18px] bg-map text-[15px] font-bold text-white"
          >
            Ver en el mapa
          </Link>
          <button
            type="button"
            onClick={reset}
            className="min-h-[50px] rounded-[18px] border border-line bg-surface text-[15px] font-bold"
          >
            Reportar otro lugar
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-5 px-5 pt-7">
      <header className="flex items-center gap-3">
        <Link
          href={fromMap ? "/mapa" : "/"}
          aria-label="Volver"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface"
        >
          <ChevronLeftIcon aria-hidden />
        </Link>
        <div>
          <h1 className="text-[22px] leading-tight font-extrabold">Reportar basura acumulada</h1>
          <p className="text-[13px] text-muted">Campus ESPOCH · reporte anónimo</p>
        </div>
      </header>

      <SimulatedBanner
        className="self-start"
        text="Los reportes que ya ves en el mapa son simulados; el tuyo será real"
      />

      <form onSubmit={submit} noValidate className="flex flex-col gap-6">
        {/* 1. Ubicación */}
        <fieldset className="flex flex-col gap-2.5">
          <legend className="mb-1 text-[16px] font-bold">1. ¿Dónde está?</legend>
          <p className="text-[13px] text-muted" id="ayuda-punto">
            Toca el mapa para marcar el lugar exacto o usa tu ubicación.
          </p>
          <div
            id="campo-point"
            tabIndex={-1}
            aria-describedby="ayuda-punto"
            className={`relative isolate h-[240px] overflow-hidden rounded-2xl border ${
              errors.point ? "border-[#B3261E]" : "border-line"
            }`}
          >
            <LocationPicker point={point} onPick={pick} />
          </div>
          <p className="text-[12px] text-muted" aria-live="polite">
            {point ? "Punto marcado. Puedes tocar otro lugar para moverlo." : "Aún no marcaste un punto."}
          </p>

          {gps === "explain" ? (
            <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3">
              <p className="text-[13px]">
                Usaremos tu ubicación <strong>solo para marcar este reporte</strong>. No se guarda tu recorrido ni se
                asocia a tu nombre.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={useGps}
                  className="min-h-11 flex-1 rounded-xl bg-primary px-3 text-[14px] font-bold text-white"
                >
                  Permitir
                </button>
                <button
                  type="button"
                  onClick={() => setGps("idle")}
                  className="min-h-11 flex-1 rounded-xl border border-line px-3 text-[14px] font-bold"
                >
                  Marcar a mano
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setGps("explain")}
              disabled={gps === "locating"}
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 text-[14px] font-bold text-primary disabled:opacity-60"
            >
              {gps === "locating" ? (
                <SpinnerIcon size={18} className="animate-spin" aria-hidden />
              ) : (
                <LocateIcon size={18} aria-hidden />
              )}
              {gps === "locating" ? "Buscando tu ubicación…" : "Usar mi ubicación"}
            </button>
          )}
          {(gps === "denied" || gps === "unavailable" || gps === "outside") && (
            <p role="status" className="text-[13px] text-[#8A3A12]">
              {gps === "denied"
                ? "No diste permiso de ubicación. No pasa nada: marca el lugar tocando el mapa."
                : gps === "outside"
                  ? "Parece que no estás dentro del campus. Marca el lugar tocando el mapa."
                  : "No pudimos obtener tu ubicación. Marca el lugar tocando el mapa."}
            </p>
          )}
          <FieldError id="error-point" message={errors.point} />
        </fieldset>

        {/* 2. Tipo */}
        <fieldset className="flex flex-col gap-2.5" aria-describedby={errors.wasteType ? "error-wasteType" : undefined}>
          <legend className="mb-1 text-[16px] font-bold">2. ¿Qué tipo de basura es la mayoría?</legend>
          <div className="grid grid-cols-2 gap-2" id="campo-wasteType" tabIndex={-1}>
            {WASTE_CATEGORIES.map((c) => {
              const t = TACHOS[c];
              const on = wasteType === c;
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setWasteType(c);
                    setErrors((e) => ({ ...e, wasteType: undefined }));
                  }}
                  className={`flex min-h-[56px] items-center gap-2.5 rounded-2xl border-2 px-3 py-2 text-left ${
                    on ? "border-primary bg-primary-soft" : "border-line bg-surface"
                  }`}
                >
                  <span
                    className="h-5 w-5 shrink-0 rounded-md border border-black/10"
                    style={{ background: t.hex }}
                    aria-hidden
                  />
                  <span className="flex flex-col">
                    <span className="text-[14px] font-bold">{t.label}</span>
                    <span className="text-[11px] leading-tight text-muted">{t.examples.slice(0, 2).join(", ")}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <FieldError id="error-wasteType" message={errors.wasteType} />
        </fieldset>

        {/* 3. Cantidad */}
        <fieldset className="flex flex-col gap-2.5" aria-describedby={errors.quantity ? "error-quantity" : undefined}>
          <legend className="mb-1 text-[16px] font-bold">3. ¿Cuánta hay?</legend>
          <div className="grid grid-cols-3 gap-2" id="campo-quantity" tabIndex={-1}>
            {QUANTITIES.map((q) => {
              const on = quantity === q;
              return (
                <button
                  key={q}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setQuantity(q);
                    setErrors((e) => ({ ...e, quantity: undefined }));
                  }}
                  className={`flex min-h-[64px] flex-col items-center justify-center gap-0.5 rounded-2xl border-2 px-2 text-center ${
                    on ? "border-primary bg-primary-soft" : "border-line bg-surface"
                  }`}
                >
                  <span className="text-[15px] font-bold">{LABELS.quantity[q]}</span>
                  <span className="text-[11px] leading-tight text-muted">{QUANTITY_HINT[q]}</span>
                </button>
              );
            })}
          </div>
          <FieldError id="error-quantity" message={errors.quantity} />
        </fieldset>

        {/* 4. Foto opcional */}
        <fieldset className="flex flex-col gap-2.5">
          <legend className="mb-1 text-[16px] font-bold">
            4. Foto <span className="font-medium text-muted">(opcional)</span>
          </legend>
          {photo ? (
            <div className="relative self-start">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt="Foto que se adjuntará al reporte" className="h-36 rounded-2xl object-cover" />
              <button
                type="button"
                onClick={() => setPhoto(null)}
                aria-label="Quitar la foto"
                className="absolute -top-2 -right-2 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface shadow"
              >
                <CloseIcon size={18} aria-hidden />
              </button>
            </div>
          ) : (
            <label className="flex min-h-[56px] cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line bg-surface px-3 text-[14px] font-bold text-primary focus-within:outline-3 focus-within:outline-primary">
              {photoBusy ? (
                <SpinnerIcon size={20} className="animate-spin" aria-hidden />
              ) : (
                <AddPhotoIcon size={20} aria-hidden />
              )}
              {photoBusy ? "Preparando la foto…" : "Tomar o elegir una foto"}
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => onPhoto(e.target.files?.[0])}
              />
            </label>
          )}
          <p className="text-[12px] text-muted">
            Antes de guardarla le quitamos los datos ocultos de la foto (incluida la ubicación GPS). Evita que salgan
            personas.
          </p>
          {photoError && (
            <p role="alert" className="text-[13px] text-[#B3261E]">
              {photoError}
            </p>
          )}
        </fieldset>

        {saveError && (
          <div role="alert" className="flex items-start gap-2 rounded-2xl border border-[#F2B8B5] bg-[#FCEEEE] p-3">
            <AlertIcon size={18} className="mt-0.5 shrink-0 text-[#B3261E]" aria-hidden />
            <p className="text-[13px] text-[#601410]">No se pudo guardar el reporte. {saveError}</p>
          </div>
        )}

        <button
          type="submit"
          disabled={saving || photoBusy}
          className="flex min-h-[52px] items-center justify-center gap-2 rounded-[18px] bg-map text-[16px] font-bold text-white disabled:opacity-60"
        >
          {saving && <SpinnerIcon size={20} className="animate-spin" aria-hidden />}
          {saving ? "Guardando…" : "Enviar reporte"}
        </button>
      </form>
    </main>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-[13px] font-semibold text-[#B3261E]">
      {message}
    </p>
  );
}
