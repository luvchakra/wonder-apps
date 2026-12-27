import { ogCard, ogSize } from "@/lib/og-card";

export const alt = "WonderApps — Ideas for a brighter tomorrow";
export const size = ogSize;
export const contentType = "image/png";

export default function OG() {
  return ogCard({ headline: "Real products. Real markets.", line: "WonderHome · WonderWorks · Wonder Creator · WonderArk · WonderID · The Ways of the Wise" });
}
