import type { Metadata } from "next";
import { Suspense } from "react";
import ReportScreen from "@/components/report/ReportScreen";

export const metadata: Metadata = { title: "Reportar basura" };

export default function Page() {
  return (
    <Suspense fallback={<main className="px-5 pt-7 text-[14px] text-muted">Cargando…</main>}>
      <ReportScreen />
    </Suspense>
  );
}
