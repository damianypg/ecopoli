"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CameraIcon, HomeIcon, MapIcon, SunIcon, WindIcon } from "@/components/icons";

const LEFT = [
  { href: "/", label: "Inicio", Icon: HomeIcon },
  { href: "/aire", label: "Aire", Icon: WindIcon },
] as const;

const RIGHT = [
  { href: "/uv", label: "UV", Icon: SunIcon },
  { href: "/mapa", label: "Mapa", Icon: MapIcon },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function NavItem({ href, label, Icon, active }: { href: string; label: string; Icon: typeof HomeIcon; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-[52px] w-[62px] flex-col items-center justify-center gap-[3px] rounded-2xl text-[11px] transition-colors ${
        active ? "bg-primary-soft font-bold text-primary" : "font-semibold text-muted hover:text-ink"
      }`}
    >
      <Icon />
      {label}
    </Link>
  );
}

export default function BottomNav() {
  const pathname = usePathname() ?? "/";

  // El panel de administración no lleva la barra ciudadana.
  if (pathname.startsWith("/admin")) return null;
  // Clasificar es una vista de cámara a pantalla completa (como el mockup); se sale con la X.
  if (isActive(pathname, "/clasificar")) return null;

  return (
    <div id="bottom-nav" className="pointer-events-none fixed inset-x-0 bottom-0 z-50 pb-[max(20px,var(--safe-bottom))]">
      <nav
        aria-label="Navegación principal"
        className="pointer-events-auto mx-auto flex h-[72px] w-[calc(100%-32px)] max-w-[416px] items-center justify-around rounded-[28px] border border-line bg-page px-1.5 shadow-[0_8px_24px_rgba(28,36,51,0.10)]"
      >
        {LEFT.map((item) => (
          <NavItem key={item.href} {...item} active={isActive(pathname, item.href)} />
        ))}
        <Link
          href="/clasificar"
          aria-label="Clasificar residuo con la cámara"
          aria-current={isActive(pathname, "/clasificar") ? "page" : undefined}
          className="-mt-[30px] flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-full bg-map text-white shadow-[0_8px_18px_rgba(28,36,51,0.30)]"
        >
          <CameraIcon size={26} />
        </Link>
        {RIGHT.map((item) => (
          <NavItem key={item.href} {...item} active={isActive(pathname, item.href)} />
        ))}
      </nav>
    </div>
  );
}
