"use client";

import { useCallback, useEffect, useState } from "react";
import { loadLatestBinsResult, type BinsResult } from "@/lib/bins-result";
import { getDataStore, type Bin, type LitterReport } from "@/lib/data";

export interface CampusData {
  bins: Bin[] | null;
  reports: LitterReport[] | null;
  result: BinsResult | null;
  /** Error al leer tachos/reportes. */
  dataError: string | null;
  /** Error al leer la recomendación del modelo (el mapa sigue funcionando sin ella). */
  resultError: string | null;
  loading: boolean;
  storeKind: "local" | "supabase";
  reload: () => void;
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : "Error desconocido";
}

/** Tachos, reportes y última recomendación del modelo, para el Mapa y el informe. */
export function useCampusData(opts: { bins?: boolean; reports?: boolean } = {}): CampusData {
  const wantBins = opts.bins ?? true;
  const wantReports = opts.reports ?? true;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<CampusData, "reload" | "storeKind" | "loading"> & { attempt: number }>({
    bins: null,
    reports: null,
    result: null,
    dataError: null,
    resultError: null,
    attempt: -1,
  });

  useEffect(() => {
    let cancelled = false;
    const store = getDataStore();
    const data = Promise.all([
      wantBins ? store.listBins() : Promise.resolve([] as Bin[]),
      wantReports ? store.listLitterReports() : Promise.resolve([] as LitterReport[]),
    ]);
    const result = loadLatestBinsResult(() => store.listEvaluations());
    Promise.allSettled([data, result]).then(([d, r]) => {
      if (cancelled) return;
      setState({
        bins: d.status === "fulfilled" ? d.value[0] : null,
        reports: d.status === "fulfilled" ? d.value[1] : null,
        dataError: d.status === "rejected" ? message(d.reason) : null,
        result: r.status === "fulfilled" ? r.value : null,
        resultError: r.status === "rejected" ? message(r.reason) : null,
        attempt,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [attempt, wantBins, wantReports]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const { attempt: loadedAttempt, ...rest } = state;

  return { ...rest, loading: loadedAttempt !== attempt, storeKind: getDataStore().kind, reload };
}
