import type { Metadata } from "next";
import Link from "next/link";
import ReportView from "@/components/admin/ReportView";
import { InfoIcon } from "@/components/icons";

export const metadata: Metadata = { title: "Informe de tachos", robots: { index: false } };

/**
 * Versión publicada (GitHub Pages): vista pública de solo lectura con el informe SIMULADO.
 * No hay login ni contraseña en el cliente; en la versión con servidor este panel la exige.
 */
export default function Page() {
  return (
    <main className="flex flex-col gap-5 px-5 pt-7 pb-8">
      <header className="flex flex-col gap-1">
        <p className="text-[12px] font-semibold tracking-[0.8px] text-muted uppercase">Administración</p>
        <h1 className="text-[24px] leading-tight font-extrabold">Informe de tachos del campus</h1>
        <p className="text-[13px] text-muted">Último resultado del modelo: cuántos tachos y dónde.</p>
      </header>
      <p
        role="note"
        className="flex items-start gap-2 rounded-2xl border border-line bg-surface p-3 text-[13px] leading-snug"
      >
        <InfoIcon size={18} aria-hidden className="mt-px shrink-0 text-primary" />
        Vista de demostración. En la versión real este panel requiere contraseña.
      </p>
      <ReportView />
      <Link href="/mapa" className="min-h-11 self-start py-3 text-[14px] font-semibold text-primary underline">
        Ver en el mapa de la app
      </Link>
    </main>
  );
}
