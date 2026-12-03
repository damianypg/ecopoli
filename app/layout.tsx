import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import BottomNav from "@/components/BottomNav";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import AppShell from "@/components/shell/AppShell";
import InstallPrompt from "@/components/shell/InstallPrompt";
import { DISPLAY_MODE_SCRIPT } from "@/components/shell/display-mode";
import { withBase } from "@/lib/base-path";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "EcoPoli · Riobamba",
    template: "%s · EcoPoli",
  },
  description:
    "App ciudadana ambiental: calidad del aire, radiación UV, clasificación de residuos y mapa de tachos del campus ESPOCH.",
  applicationName: "EcoPoli",
  icons: {
    icon: [
      { url: withBase("/icons/icon.svg"), type: "image/svg+xml" },
      { url: withBase("/icons/icon-192.png"), sizes: "192x192", type: "image/png" },
    ],
    apple: withBase("/icons/apple-touch-icon.png"),
  },
  appleWebApp: {
    capable: true,
    title: "EcoPoli",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#1F5E43",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Se puede ampliar con dos dedos (accesibilidad); el zoom accidental se evita con
  // touch-action y letra de 16 px en los campos (globals.css).
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: el script de <head> agrega la clase de modo (escritorio/iframe) antes de React.
    <html lang="es" className={jakarta.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: DISPLAY_MODE_SCRIPT }} />
      </head>
      <body className="bg-page font-sans text-ink antialiased">
        <AppShell>
          <div id="app-root" className="mx-auto min-h-dvh w-full max-w-md pb-32">
            {children}
          </div>
          <BottomNav />
          <InstallPrompt />
        </AppShell>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
