import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireLite } from "@/lib/lite/config";
import "./lite.css";

export const metadata: Metadata = {
  title: "Hack Club Fellows Lite™",
  description: "We back every teenage hacker. Start a real project, put it online, and have every release reviewed by a real person. No application, no fee.",
};

export default function LiteLayout({ children }: { children: ReactNode }) {
  requireLite();
  return children;
}
