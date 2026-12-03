import Link from "next/link";
import { ChevronLeftIcon } from "@/components/icons";

/** Pantalla provisional de fase 0. Cada fase reemplaza la suya con el contenido real. */
export default function PagePlaceholder({
  title,
  description,
  back = true,
}: {
  title: string;
  description: string;
  back?: boolean;
}) {
  return (
    <main className="flex flex-col gap-5 px-5 pt-7">
      {back && (
        <Link
          href="/"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface"
          aria-label="Volver al inicio"
        >
          <ChevronLeftIcon />
        </Link>
      )}
      <h1 className="text-[28px] font-extrabold tracking-tight">{title}</h1>
      <p className="text-sm text-muted">{description}</p>
      <p className="rounded-2xl border border-dashed border-line bg-surface p-4 text-sm text-muted">
        Pantalla en construcción.
      </p>
    </main>
  );
}
