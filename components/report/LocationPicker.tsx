"use client";

/**
 * Mapa pequeño para marcar dónde está la basura (solo cliente, se carga sin SSR).
 * Tocar el mapa mueve el punto. Si las teselas de OSM no cargan, el polígono del
 * campus se sigue viendo y se puede marcar igual.
 */
import "leaflet/dist/leaflet.css";
import { useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Polygon, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { CAMPUS_BOUNDS, CAMPUS_POLYGON } from "@/config/campus";
import type { GeoPoint } from "@/lib/data/types";

function ClickToPick({ onPick }: { onPick: (p: GeoPoint) => void }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lon: e.latlng.lng }) });
  return null;
}

function Follow({ point }: { point: GeoPoint | null }) {
  const map = useMap();
  useEffect(() => {
    if (point && !map.getBounds().pad(-0.15).contains([point.lat, point.lon])) {
      map.setView([point.lat, point.lon], Math.max(map.getZoom(), 17));
    }
  }, [map, point]);
  return null;
}

export default function LocationPicker({ point, onPick }: { point: GeoPoint | null; onPick: (p: GeoPoint) => void }) {
  const ring = useMemo(() => CAMPUS_POLYGON.map(([lon, lat]) => [lat, lon] as [number, number]), []);
  return (
    <MapContainer
      bounds={CAMPUS_BOUNDS}
      boundsOptions={{ padding: [8, 8] }}
      center={point ? [point.lat, point.lon] : undefined}
      zoom={point ? 18 : undefined}
      minZoom={14}
      maxZoom={19}
      className="h-full w-full"
      style={{ background: "#E4E2DC", cursor: "crosshair" }}
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        maxZoom={19}
      />
      <Polygon
        positions={ring}
        pathOptions={{ color: "#1F5E43", weight: 2, dashArray: "6 6", fillOpacity: 0.04 }}
        interactive={false}
      />
      <ClickToPick onPick={onPick} />
      <Follow point={point} />
      {point && (
        <>
          <CircleMarker
            center={[point.lat, point.lon]}
            radius={16}
            pathOptions={{ color: "#D9622B", weight: 0, fillOpacity: 0.25 }}
            interactive={false}
          />
          <CircleMarker
            center={[point.lat, point.lon]}
            radius={8}
            pathOptions={{ color: "#FFFFFF", weight: 3, fillColor: "#D9622B", fillOpacity: 1 }}
            interactive={false}
          />
        </>
      )}
    </MapContainer>
  );
}
