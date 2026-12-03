/**
 * Punto de entrada de la capa de datos.
 *
 * Si NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY están definidas usa
 * Supabase; si no, el modo local (localStorage + semilla de datos SIMULADOS).
 * Ojo: las NEXT_PUBLIC_* se incrustan al hacer `npm run build`; cambiarlas exige reconstruir.
 */
import { IS_STATIC_DEMO } from "@/lib/base-path";
import { LocalStore } from "./local-store";
import { SupabaseStore } from "./supabase-store";
import type { DataStore } from "./types";

export * from "./types";
export { LocalStore, MemoryStorage } from "./local-store";
export { SupabaseStore } from "./supabase-store";

export interface DataEnv {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
}

/** Variables leídas de forma literal para que Next.js pueda incrustarlas en el cliente. */
function currentEnv(): DataEnv {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}

export function createDataStore(env: DataEnv = currentEnv(), staticDemo = IS_STATIC_DEMO): DataStore {
  // GitHub Pages: siempre el modo local con datos simulados, aunque haya claves en el entorno.
  if (staticDemo) return new LocalStore();
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (url && key) return new SupabaseStore(url, key);
  return new LocalStore();
}

let instance: DataStore | null = null;

/** Instancia compartida. En el servidor el modo local usa memoria (no hay localStorage). */
export function getDataStore(): DataStore {
  if (!instance) instance = createDataStore();
  return instance;
}
