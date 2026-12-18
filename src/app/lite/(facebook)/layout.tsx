import type { ReactNode } from "react";
import { FacebookFrame } from "@/components/lite/facebook/FacebookFrame";
import { liteFooterLinks } from "@/components/lite/LiteShell";
import { env } from "@/lib/env";
import { requireLite } from "@/lib/lite/config";
import { liteViewer } from "@/lib/lite/viewer";
import "./facebook.css";

/**
 * The public project pages (/projects and /p/<slug>) share one frame. The folder's name is in
 * brackets so it isn't part of any address. Nothing is guarded here: these pages are open to anyone,
 * and who is looking only decides which links the frame shows. Each page still calls requireLite() itself.
 */
export default async function FacebookLayout({ children }: { children: ReactNode }) {
  requireLite();
  const viewer = await liteViewer();
  // The feed puts the site's footer away, so the frame's last row carries its links to the program and to the terms.
  const footer = [
    ...liteFooterLinks(env().APP_URL.replace(/\/$/, "")).filter((l) => l.href !== "/projects"),
    { href: "https://hackclub.com/privacy-and-terms", label: "Privacy and terms" },
  ];
  return (
    <FacebookFrame viewer={viewer.kind} footer={footer}>
      {children}
    </FacebookFrame>
  );
}
