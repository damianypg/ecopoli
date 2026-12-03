/**
 * Genera public/qr.svg con el código QR de la URL publicada (sin servicios externos).
 * Uso: node scripts/gen-qr.mjs   (o PAGES_URL=https://… node scripts/gen-qr.mjs)
 * El valor por defecto debe coincidir con config/site.ts.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";

const url = process.env.PAGES_URL || "https://damianypg.github.io/ecopoli/";
const out = fileURLToPath(new URL("../public/qr.svg", import.meta.url));

const svg = await QRCode.toString(url, {
  type: "svg",
  errorCorrectionLevel: "M",
  margin: 1,
  color: { dark: "#16181D", light: "#FFFFFF" },
});
writeFileSync(out, svg);
console.log(`QR de ${url} → public/qr.svg`);
