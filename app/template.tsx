/**
 * Se vuelve a montar en cada navegación: da la transición suave entre pantallas
 * (clase .page-enter en globals.css; desactivada con prefers-reduced-motion).
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
