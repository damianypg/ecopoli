import type { Metadata } from "next";
import UVScreen from "@/components/weather/UVScreen";

export const metadata: Metadata = { title: "Radiación UV" };

export default function Page() {
  return <UVScreen />;
}
