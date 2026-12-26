import { ogCard, ogSize } from "@/lib/og-card";

export const alt = "WonderApps: free tools for the small jobs, apps for the big ones";
export const size = ogSize;
export const contentType = "image/png";

export default function OG() {
  return ogCard({ headline: "Free tools for small jobs. Apps for the big ones.", line: "PDF and image tools that run in your browser. Nothing is uploaded." });
}
