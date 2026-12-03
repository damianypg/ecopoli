import { SimulatedIcon } from "@/components/icons";

/**
 * Franja discreta del modo demo: los tachos y reportes del campus son SIMULADOS
 * hasta que se haga el recorrido real (CLAUDE.md: nunca presentar datos inventados como reales).
 */
export default function SimulatedBanner({ className = "", text }: { className?: string; text?: string }) {
  return (
    <p
      role="note"
      className={`flex items-center gap-1.5 rounded-full border border-[#E8C33A] bg-[#FBF5DD] px-3 py-1.5 text-[12px] font-semibold text-[#3F3305] ${className}`}
    >
      <SimulatedIcon size={14} aria-hidden className="shrink-0" />
      {text ?? "Datos de tachos y reportes simulados"}
    </p>
  );
}
