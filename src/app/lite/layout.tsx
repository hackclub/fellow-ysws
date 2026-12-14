import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireLite } from "@/lib/lite/config";
import "./lite.css";

export const metadata: Metadata = {
  title: "Hack Club Fellows Lite",
  description: "Build something, learn the business side, and get paid in coins when you ship. No application.",
};

export default function LiteLayout({ children }: { children: ReactNode }) {
  requireLite();
  return children;
}
