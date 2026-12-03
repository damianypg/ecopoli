import type { Metadata } from "next";
import ClassifyScreen from "@/components/classify/ClassifyScreen";

export const metadata: Metadata = { title: "Clasificar residuo" };

export default function Page() {
  return <ClassifyScreen />;
}
