import type { Metadata } from "next";
import MapScreen from "@/components/map/MapScreen";

export const metadata: Metadata = { title: "Mapa del campus" };

export default function Page() {
  return <MapScreen />;
}
