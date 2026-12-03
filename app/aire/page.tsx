import type { Metadata } from "next";
import AirScreen from "@/components/weather/AirScreen";

export const metadata: Metadata = { title: "Calidad del aire" };

export default function Page() {
  return <AirScreen />;
}
