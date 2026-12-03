"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertIcon,
  BinIcon,
  CameraIcon,
  CheckIcon,
  CloseIcon,
  EditIcon,
  FlashIcon,
  SpinnerIcon,
  UploadIcon,
} from "@/components/icons";
import { TACHOS, TACHOS_NOTA, WASTE_CATEGORIES, type WasteCategory } from "@/config/tachos";
import { classInfo, correctionOptions, type ClassInfo } from "@/lib/classifier/classes";
import { canvasToJpeg, drawSquare, fileToBitmap, type ImageSource } from "@/lib/classifier/image";
import { classifyCanvas, loadClassifier } from "@/lib/classifier/model";
import { formatPercent, interpret, type ModelLabels, type RankedClass, type Verdict } from "@/lib/classifier/predict";
import { readablePair } from "@/lib/color";
import { getDataStore } from "@/lib/data";

type Phase = "intro" | "camera" | "analyzing" | "result";
type ModelState = "loading" | "ready" | "error";
type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; withPhoto: boolean } | { kind: "error"; message: string };

const MODEL_SIZE = 224;
const PHOTO_SIZE = 448;

function cameraAvailable(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;
}

const noSubscribe = () => () => {};

function cameraErrorMessage(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "No diste permiso para usar la cámara. Puedes subir una foto.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No encontramos una cámara en este dispositivo. Puedes subir una foto.";
  if (name === "NotReadableError") return "Otra app está usando la cámara. Ciérrala o sube una foto.";
  return "No pudimos abrir la cámara. Puedes subir una foto.";
}

/* ------------------------------------------------------------------------- */

function Brackets({ className = "" }: { className?: string }) {
  const base = "absolute h-[34px] w-[34px] border-accent";
  return (
    <div aria-hidden className={`pointer-events-none absolute ${className}`}>
      <span className={`${base} left-0 top-0 rounded-tl-[14px] border-l-4 border-t-4`} />
      <span className={`${base} right-0 top-0 rounded-tr-[14px] border-r-4 border-t-4`} />
      <span className={`${base} bottom-0 left-0 rounded-bl-[14px] border-b-4 border-l-4`} />
      <span className={`${base} bottom-0 right-0 rounded-br-[14px] border-b-4 border-r-4`} />
    </div>
  );
}

function CategoryLegend({ active }: { active: WasteCategory | null }) {
  return (
    <ul aria-label="Colores de los tachos" className="grid grid-cols-5 gap-1.5">
      {WASTE_CATEGORIES.map((cat) => {
        const t = TACHOS[cat];
        const on = active === cat;
        return (
          <li
            key={cat}
            aria-current={on ? "true" : undefined}
            className={`flex flex-col items-center gap-1 text-center text-[10px] leading-tight ${
              on ? "font-extrabold text-ink" : active ? "font-semibold text-muted" : "font-semibold text-[#3B3E45]"
            }`}
          >
            <span
              className={`w-full rounded ${on ? "h-3 ring-2 ring-ink ring-offset-1" : "h-2"}`}
              style={{ background: t.hex, opacity: active && !on ? 0.45 : 1 }}
            />
            {t.label}
            <span className="sr-only">: tacho {t.colorLabel.toLowerCase()}</span>
          </li>
        );
      })}
    </ul>
  );
}

function BinCard({ category, caption = "Va en el tacho" }: { category: WasteCategory; caption?: string }) {
  const t = TACHOS[category];
  const { bg, fg } = readablePair(t.hex);
  return (
    <div className="flex items-center gap-3.5 rounded-[20px] p-4" style={{ background: bg, color: fg }}>
      <span
        className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[14px]"
        style={{ background: fg === "#FFFFFF" ? "rgba(255,255,255,0.18)" : "rgba(22,24,29,0.10)" }}
      >
        <BinIcon size={28} aria-hidden />
      </span>
      <div className="flex flex-col gap-0.5">
        <span className="text-[13px] font-medium">{caption}</span>
        <span className="text-[20px] font-extrabold">
          {t.colorLabel} · {t.label}
        </span>
      </div>
    </div>
  );
}

function CorrectionSheet({
  current,
  saving,
  onPick,
  onClose,
}: {
  current: string | null;
  saving: boolean;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="corregir-titulo"
        className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-page px-5 pb-[max(24px,var(--safe-bottom))] pt-3"
        onClick={(e) => e.stopPropagation()}
      >
        <span aria-hidden className="mx-auto mb-3 block h-1 w-10 rounded-full bg-[#D3D1CB]" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="corregir-titulo" className="text-[19px] font-extrabold">
              ¿Qué es en realidad?
            </h2>
            <p className="mt-1 text-[12.5px] leading-snug text-muted">
              Guardaremos esta foto (sin ubicación ni datos tuyos) y la respuesta correcta para mejorar el modelo.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar sin corregir"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line"
          >
            <CloseIcon size={18} aria-hidden />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-4">
          {correctionOptions(WASTE_CATEGORIES).map(({ category, options }) => (
            <fieldset key={category} className="flex flex-col gap-2">
              <legend className="mb-2 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wide text-muted">
                <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: TACHOS[category].hex }} />
                {TACHOS[category].label} · {TACHOS[category].colorLabel}
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {options.map((o) => {
                  const isCurrent = o.id === current;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      disabled={saving || isCurrent}
                      onClick={() => onPick(o.id)}
                      className="min-h-11 rounded-2xl border border-line bg-surface px-3 py-2 text-left text-[13.5px] font-semibold disabled:opacity-50"
                    >
                      {o.label}
                      {isCurrent && <span className="block text-[11px] font-medium text-muted">Lo que dijo el modelo</span>}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------- */

export default function ClassifyScreen() {
  const [phase, setPhase] = useState<Phase>("intro");
  const [modelState, setModelState] = useState<ModelState>("loading");
  const [labels, setLabels] = useState<ModelLabels | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cameraBlocked, setCameraBlocked] = useState(false);
  // En el servidor se asume que sí; en el navegador depende de HTTPS y de la API.
  const canUseCamera = useSyncExternalStore(noSubscribe, cameraAvailable, () => true) && !cameraBlocked;
  const [preview, setPreview] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [chosen, setChosen] = useState<ClassInfo | null>(null);
  const [corrected, setCorrected] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  const [torch, setTorch] = useState<{ supported: boolean; on: boolean }>({ supported: false, on: false });

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<Blob | null>(null);
  const recordRef = useRef<Promise<string | null> | null>(null);
  const usedCameraRef = useRef(false);

  const fetchModel = useCallback(() => {
    loadClassifier()
      .then((m) => {
        setLabels(m.labels);
        setModelState("ready");
      })
      .catch(() => setModelState("error"));
  }, []);

  const retryModel = useCallback(() => {
    setModelState("loading");
    fetchModel();
  }, [fetchModel]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setTorch({ supported: false, on: false });
  }, []);

  useEffect(() => {
    fetchModel();
    return () => stopCamera();
  }, [fetchModel, stopCamera]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  // Conecta el stream al <video> cuando la vista de cámara ya está en pantalla.
  useEffect(() => {
    if (phase === "camera" && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [phase]);

  const reset = useCallback(() => {
    setVerdict(null);
    setChosen(null);
    setCorrected(false);
    setSave({ kind: "idle" });
    setPreview(null);
    photoRef.current = null;
    recordRef.current = null;
  }, []);

  const openCamera = useCallback(async () => {
    setNotice(null);
    if (!cameraAvailable()) {
      setCameraBlocked(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      usedCameraRef.current = true;
      const track = stream.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
      setTorch({ supported: !!caps.torch, on: false });
      reset();
      setPhase("camera");
    } catch (err) {
      setNotice(cameraErrorMessage(err));
      setPhase("intro");
    }
  }, [reset]);

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torch.on;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch((t) => ({ ...t, on: next }));
    } catch {
      setTorch({ supported: false, on: false });
    }
  }, [torch.on]);

  const analyze = useCallback(
    async (src: ImageSource) => {
      setNotice(null);
      let modelCanvas: HTMLCanvasElement;
      let photo: Blob;
      try {
        modelCanvas = drawSquare(src, MODEL_SIZE);
        photo = await canvasToJpeg(drawSquare(src, PHOTO_SIZE));
      } catch (err) {
        setNotice(err instanceof Error ? err.message : "No se pudo leer la foto.");
        return;
      }
      stopCamera();
      reset();
      photoRef.current = photo;
      setPreview(URL.createObjectURL(photo));
      setPhase("analyzing");
      try {
        const { ranked } = await classifyCanvas(modelCanvas);
        const v = interpret(ranked);
        setVerdict(v);
        setChosen(v.kind === "confident" ? classInfo(v.top.id) : null);
        setPhase("result");
        // Registro anónimo de la predicción (sin foto ni ubicación). Si falla, la app sigue igual.
        recordRef.current = getDataStore()
          .addClassification({ predictedClass: v.top.id, confidence: v.top.probability, location: null })
          .then((r) => r.id)
          .catch(() => null);
      } catch {
        setModelState("error");
        setNotice("No se pudo analizar la foto. Revisa la conexión y vuelve a intentarlo.");
        setPhase("intro");
      }
    },
    [reset, stopCamera],
  );

  const capture = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    void analyze(video);
  }, [analyze]);

  const onFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      try {
        const bitmap = await fileToBitmap(file);
        await analyze(bitmap);
        bitmap.close();
      } catch (err) {
        setNotice(err instanceof Error ? err.message : "No pudimos abrir esa imagen.");
      }
    },
    [analyze],
  );

  const classifyAnother = useCallback(() => {
    reset();
    setPhase("intro");
    if (usedCameraRef.current && cameraAvailable()) void openCamera();
  }, [openCamera, reset]);

  const saveCorrection = useCallback(
    async (classId: string) => {
      if (!verdict) return;
      setSave({ kind: "saving" });
      const store = getDataStore();
      try {
        let id = recordRef.current ? await recordRef.current : null;
        if (!id) {
          id = (await store.addClassification({ predictedClass: verdict.top.id, confidence: verdict.top.probability, location: null })).id;
        }
        let photoUrl: string | null = null;
        if (photoRef.current) {
          try {
            photoUrl = await store.uploadPhoto(photoRef.current, "clasificaciones");
          } catch {
            photoUrl = null; // se guarda al menos la etiqueta
          }
        }
        const ok = await store.correctClassification(id, classId, photoUrl);
        if (!ok) throw new Error("Esta clasificación ya fue corregida.");
        setChosen(classInfo(classId));
        setCorrected(true);
        setCorrecting(false);
        setSave({ kind: "saved", withPhoto: !!photoUrl });
      } catch (err) {
        setSave({ kind: "error", message: err instanceof Error ? err.message : "No se pudo guardar la corrección." });
      }
    },
    [verdict],
  );

  /* ----------------------------- vista ----------------------------- */

  const top = verdict?.top;
  const topInfo = top ? classInfo(top.id) : null;
  const imageChip =
    phase === "result" && verdict
      ? corrected && chosen
        ? `${chosen.label} · corregido`
        : verdict.kind === "confident" && topInfo
          ? `${topInfo.label} · ${formatPercent(verdict.top.probability)}`
          : "No estoy seguro"
      : phase === "analyzing"
        ? "Analizando…"
        : null;

  return (
    <div data-fullbleed className="relative flex min-h-dvh flex-col bg-[#11151C]">
      {/* Zona oscura: cámara o foto */}
      <div className="relative h-[clamp(340px,54dvh,480px)] shrink-0 overflow-hidden bg-[#1A2029]">
        {phase === "camera" && (
          <video ref={videoRef} playsInline muted autoPlay aria-label="Vista de la cámara" className="absolute inset-0 h-full w-full object-cover" />
        )}
        {(phase === "analyzing" || phase === "result") && preview && (
          // eslint-disable-next-line @next/next/no-img-element -- blob local, next/image no aplica
          <img src={preview} alt="Foto del residuo" className="absolute inset-0 h-full w-full object-cover opacity-90" />
        )}

        <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-5 pt-[max(24px,var(--safe-top))]">
          <Link href="/" aria-label="Cerrar y volver a Inicio" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm">
            <CloseIcon size={20} aria-hidden />
          </Link>
          <span className="text-[16px] font-bold text-white">Clasificar residuo</span>
          {phase === "camera" && torch.supported ? (
            <button
              type="button"
              onClick={toggleTorch}
              aria-label={torch.on ? "Apagar flash" : "Activar flash"}
              aria-pressed={torch.on}
              className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-sm ${torch.on ? "bg-accent text-[#11151C]" : "bg-white/15 text-white"}`}
            >
              <FlashIcon size={20} aria-hidden />
            </button>
          ) : (
            <span aria-hidden className="h-11 w-11" />
          )}
        </div>

        {/* Visor: cuadrado porque el modelo analiza el centro de la foto */}
        <div className="absolute left-1/2 top-[52%] h-[min(230px,60%)] w-[min(230px,60%)] -translate-x-1/2 -translate-y-1/2">
          <Brackets className="inset-0" />
          {phase === "intro" && (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-white/80">
              <CameraIcon size={34} aria-hidden />
              <span className="text-[13px] font-semibold">Pon el residuo dentro del recuadro</span>
            </div>
          )}
          {imageChip && (
            <span
              aria-hidden
              className="absolute -top-[38px] left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-[14px] bg-accent px-3 py-1.5 text-[13px] font-bold text-[#11151C]"
            >
              {phase === "analyzing" && <SpinnerIcon size={14} className="animate-spin" aria-hidden />}
              {imageChip}
            </span>
          )}
        </div>

        {phase === "camera" && (
          <div className="absolute inset-x-0 bottom-12 z-10 flex items-center justify-center gap-8">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              aria-label="Subir una foto de la galería"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm"
            >
              <UploadIcon size={22} aria-hidden />
            </button>
            <button
              type="button"
              onClick={capture}
              disabled={modelState === "error"}
              aria-label="Tomar foto y clasificar"
              className="h-[72px] w-[72px] rounded-full border-[5px] border-white bg-white/30 transition active:scale-95 disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setPhase("intro");
              }}
              aria-label="Apagar la cámara"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm"
            >
              <CloseIcon size={22} aria-hidden />
            </button>
          </div>
        )}
      </div>

      <input ref={fileRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={onFile} />

      {/* Hoja inferior */}
      <section
        aria-live="polite"
        className="relative z-10 -mt-9 flex flex-1 flex-col gap-3.5 rounded-t-[28px] bg-page px-5 pb-6 pt-3"
      >
        <span aria-hidden className="h-1 w-10 self-center rounded-full bg-[#D3D1CB]" />

        {(phase === "intro" || phase === "camera") && (
          <>
            <div className="flex flex-col gap-1">
              <h1 className="text-[21px] font-extrabold">¿A qué tacho va?</h1>
              <p className="text-[14px] leading-snug text-[#3B3E45]">
                Toma una foto de <strong>un solo residuo</strong>, de cerca y con buena luz.
              </p>
            </div>

            {notice && (
              <p role="alert" className="flex items-start gap-2 rounded-2xl bg-[#FBEDE6] p-3 text-[13px] font-medium text-[#8A3A12]">
                <AlertIcon size={18} className="mt-px shrink-0" aria-hidden />
                {notice}
              </p>
            )}
            {!canUseCamera && (
              <p className="rounded-2xl border border-line bg-surface p-3 text-[13px] leading-snug text-muted">
                La cámara solo funciona si la app se abre con HTTPS (o en este mismo equipo). Mientras tanto, sube una foto desde la galería.
              </p>
            )}
            {modelState === "loading" && (
              <p className="flex items-center gap-2 text-[13px] text-muted">
                <SpinnerIcon size={16} className="animate-spin" aria-hidden /> Preparando el modelo (≈5 MB, solo la primera vez)…
              </p>
            )}
            {modelState === "error" && (
              <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
                <p className="flex-1 text-[13px] text-muted">No se pudo cargar el modelo de clasificación.</p>
                <button type="button" onClick={retryModel} className="min-h-11 rounded-xl bg-primary px-3 text-[13px] font-bold text-white">
                  Reintentar
                </button>
              </div>
            )}

            {phase === "intro" && (
              <div className="flex gap-2.5">
                {canUseCamera && (
                  <button
                    type="button"
                    onClick={openCamera}
                    className="flex h-[52px] flex-[1.4] items-center justify-center gap-2 rounded-[18px] bg-map text-[15px] font-bold text-white"
                  >
                    <CameraIcon size={18} aria-hidden /> Abrir cámara
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className={`flex h-[52px] flex-1 items-center justify-center gap-2 rounded-[18px] text-[15px] font-bold ${
                    canUseCamera ? "border border-[#D3D1CB] bg-page text-ink" : "bg-map text-white"
                  }`}
                >
                  <UploadIcon size={18} aria-hidden /> Subir foto
                </button>
              </div>
            )}

            <p className="text-[12px] leading-snug text-muted">
              Usamos la cámara solo para ver el residuo. La foto se analiza en tu teléfono y no se guarda; solo si tocas
              «Corregir» guardamos la foto (sin ubicación) para mejorar el modelo. Modelo entrenado con TrashNet (MIT) y
              Garbage Classification (12 clases).
            </p>
            <div className="mt-auto">
              <CategoryLegend active={null} />
            </div>
          </>
        )}

        {phase === "analyzing" && (
          <div className="flex flex-col gap-3" aria-busy="true">
            <span className="text-[13px] text-muted">Analizando la foto…</span>
            <span className="h-6 w-3/4 animate-pulse rounded-lg bg-line" />
            <span className="h-[84px] animate-pulse rounded-[20px] bg-line" />
            <span className="h-10 animate-pulse rounded-lg bg-line" />
          </div>
        )}

        {phase === "result" && verdict && (
          <>
            <div className="flex flex-col gap-0.5">
              <span className="text-[13px] text-muted">{corrected ? "Tu corrección" : "Resultado"}</span>
              {verdict.kind === "confident" || corrected || chosen ? (
                <>
                  <h1 className="text-[21px] font-extrabold">{chosen?.label ?? topInfo?.label ?? verdict.top.id}</h1>
                  {!corrected && verdict.kind === "confident" && (
                    <span className="text-[12.5px] text-muted">Confianza del modelo: {formatPercent(verdict.top.probability)}</span>
                  )}
                  {!corrected && verdict.kind === "unsure" && chosen && (
                    <span className="text-[12.5px] text-muted">Elegiste esta opción</span>
                  )}
                </>
              ) : (
                <>
                  <h1 className="text-[21px] font-extrabold">No estoy seguro</h1>
                  <span className="text-[13px] text-[#3B3E45]">¿Es alguna de estas?</span>
                </>
              )}
            </div>

            {verdict.kind === "unsure" && !chosen && (
              <div className="grid grid-cols-2 gap-2">
                {verdict.options.map((o: RankedClass) => {
                  const info = classInfo(o.id);
                  const t = TACHOS[o.category];
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setChosen(info)}
                      className="flex min-h-[64px] flex-col items-start gap-1 rounded-2xl border border-line bg-surface p-3 text-left"
                    >
                      <span className="text-[14px] font-bold leading-tight">{info?.label ?? o.id}</span>
                      <span className="flex items-center gap-1.5 text-[12px] text-muted">
                        <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: t.hex }} />
                        {t.colorLabel} · {formatPercent(o.probability)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {chosen ? (
              <>
                <BinCard category={chosen.category} />
                <p className="text-[14px] leading-[1.45] text-[#3B3E45]">{chosen.tip}</p>
              </>
            ) : (
              verdict.kind === "unsure" &&
              verdict.sharedCategory && <BinCard category={verdict.sharedCategory} caption="Las dos opciones van en el tacho" />
            )}

            <CategoryLegend active={chosen?.category ?? (verdict.kind === "unsure" ? verdict.sharedCategory : null)} />

            {save.kind === "saved" && (
              <p className="flex items-start gap-2 rounded-2xl bg-primary-soft p-3 text-[13px] font-medium text-primary-dark">
                <CheckIcon size={18} className="mt-px shrink-0" aria-hidden />
                {save.withPhoto
                  ? "Gracias. Guardamos la foto y la respuesta correcta para reentrenar el modelo."
                  : "Gracias. Guardamos la respuesta correcta (la foto no se pudo guardar)."}
              </p>
            )}
            {save.kind === "error" && (
              <p role="alert" className="rounded-2xl bg-[#FBEDE6] p-3 text-[13px] font-medium text-[#8A3A12]">
                {save.message}
              </p>
            )}

            <p className="text-[11.5px] leading-snug text-muted">
              El modelo puede equivocarse
              {labels?.reduced ? " (es una versión de prueba con entrenamiento reducido)" : ""}. {TACHOS_NOTA}
            </p>

            <div className="mt-auto flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setCorrecting(true)}
                disabled={corrected || save.kind === "saving"}
                className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-[18px] border border-[#D3D1CB] bg-page text-[15px] font-bold text-ink disabled:opacity-50"
              >
                {corrected ? <CheckIcon size={18} aria-hidden /> : <EditIcon size={18} aria-hidden />}
                {corrected ? "Corregido" : "Corregir"}
              </button>
              <button
                type="button"
                onClick={classifyAnother}
                className="flex h-[52px] flex-[1.4] items-center justify-center gap-2 rounded-[18px] bg-map text-[15px] font-bold text-white"
              >
                <CameraIcon size={18} aria-hidden /> Clasificar otro
              </button>
            </div>
          </>
        )}
      </section>

      {correcting && verdict && (
        <CorrectionSheet
          current={verdict.top.id}
          saving={save.kind === "saving"}
          onPick={saveCorrection}
          onClose={() => setCorrecting(false)}
        />
      )}
    </div>
  );
}
