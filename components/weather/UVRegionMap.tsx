"use client";

/**
 * Mapa de Ecuador con el pico de UV del día en cada ciudad (círculo con el color de
 * la escala y el valor dentro) y el lugar que usa toda la pantalla UV (anillo + "Tú").
 * Sin zoom con la rueda del mouse; en pantallas táctiles no se arrastra con un dedo
 * para no atrapar el scroll de la página (se puede ampliar con dos dedos).
 */
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useMemo } from "react";
import { MapContainer, Marker, TileLayer, Tooltip } from "react-leaflet";
import { roundUv, uvLevel } from "@/lib/uv";

export interface UVMapCity {
  id: string;
  name: string;
  lat: number;
  lon: number;
  peak: number | null;
}

export interface UVMapPlace {
  lat: number;
  lon: number;
  /** "Tú" o "ESPOCH". */
  label: string;
  peak: number | null;
}

function cityIcon(peak: number | null) {
  const level = peak === null ? null : uvLevel(peak);
  const bg = level?.badgeBg ?? "#E2E0DB";
  const fg = level?.badgeFg ?? "#16181D";
  const text = peak === null ? "–" : String(roundUv(peak));
  return L.divIcon({
    className: "",
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    html: `<span style="display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:16px;background:${bg};color:${fg};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);font:800 13px/1 var(--font-jakarta),system-ui,sans-serif">${text}</span>`,
  });
}

/** Anillo oscuro con etiqueta: distinto de los círculos y sin tapar el número de una ciudad debajo. */
function placeIcon(label: string, peak: number | null, showDot: boolean) {
  const value = peak === null ? "" : ` · ${roundUv(peak)}`;
  return L.divIcon({
    className: "",
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: `<span style="position:relative;display:block;width:44px;height:44px">
      <span style="position:absolute;inset:0;border-radius:22px;border:3px solid #1C2433;box-shadow:0 0 0 2px #fff,0 2px 6px rgba(0,0,0,.35)"></span>
      ${showDot ? '<span style="position:absolute;left:16px;top:16px;width:12px;height:12px;border-radius:6px;background:#1C2433;border:2px solid #fff"></span>' : ""}
      <span style="position:absolute;bottom:46px;left:50%;transform:translateX(-50%);white-space:nowrap;padding:3px 8px;border-radius:10px;background:#1C2433;color:#fff;font:800 12px/1.2 var(--font-jakarta),system-ui,sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.3)">${label}${value}</span>
    </span>`,
  });
}

function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number) {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLon = (bLon - aLon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export default function UVRegionMap({ cities, place }: { cities: UVMapCity[]; place: UVMapPlace }) {
  const bounds = useMemo(
    () => L.latLngBounds([...cities.map((c) => [c.lat, c.lon] as [number, number]), [place.lat, place.lon]]),
    [cities, place.lat, place.lon],
  );
  // Si el lugar cae sobre una ciudad, el anillo la rodea sin punto central (se sigue leyendo el número).
  const overlapsCity = cities.some((c) => distanceKm(c.lat, c.lon, place.lat, place.lon) < 15);
  const touch = typeof window !== "undefined" && L.Browser.mobile;

  return (
    <MapContainer
      bounds={bounds}
      boundsOptions={{ paddingTopLeft: [26, 52], paddingBottomRight: [26, 22] }}
      scrollWheelZoom={false}
      dragging={!touch}
      touchZoom
      doubleClickZoom
      zoomControl={false}
      className="h-[220px] w-full rounded-2xl"
      style={{ background: "#E4E2DC" }}
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        maxZoom={12}
      />
      {cities.map((c) => (
        <Marker key={c.id} position={[c.lat, c.lon]} icon={cityIcon(c.peak)} keyboard={false}>
          <Tooltip direction="top" offset={[0, -16]}>
            {c.name}: pico {c.peak === null ? "sin dato" : `${roundUv(c.peak)} (${uvLevel(c.peak).label.toLowerCase()})`}
          </Tooltip>
        </Marker>
      ))}
      <Marker
        position={[place.lat, place.lon]}
        icon={placeIcon(place.label, place.peak, !overlapsCity)}
        zIndexOffset={1000}
        keyboard={false}
      />
    </MapContainer>
  );
}
