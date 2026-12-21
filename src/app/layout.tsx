import type { Metadata } from "next";
import { Instrument_Serif, Pinyon_Script } from "next/font/google";
import { headers } from "next/headers";
import { BackgroundOrbs } from "@/components/BackgroundOrbs";
import { HackatimeAccessProvider } from "@/components/HackatimeNotice";
import { LiteShell } from "@/components/lite/LiteShell";
import { SiteShell } from "@/components/SiteShell";
import { getCurrentUser } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { liteUrl } from "@/lib/lite/config";
import { hackatimeSyncOn } from "@/lib/metrics/grants";
import "./globals.css";

const serif = Instrument_Serif({
  variable: "--font-instrument",
  weight: "400",
  style: ["normal", "italic"],
  subsets: ["latin"],
});

const script = Pinyon_Script({
  variable: "--font-script",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Hack Club Fellows Fund™",
  description: "We back teenage hackers like you. Ten weeks, funded: nine online with a mentor and a cohort, then one in San Francisco pitching investors.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  // Set by src/proxy.ts on the Fellows Lite host only; every other request gets the Fund shell.
  const lite = (await headers()).get("x-ff-program") === "lite";
  return (
    <html lang="en" className={`${serif.variable} ${script.variable}`}>
      <body>
        <BackgroundOrbs />
        <HackatimeAccessProvider keeps={hackatimeSyncOn()}>
          {lite ? (
            <LiteShell signedIn={!!user} isAdmin={!!user?.isAdmin} fundUrl={env().APP_URL.replace(/\/$/, "")}>
              {children}
            </LiteShell>
          ) : (
            <SiteShell signedIn={!!user} isAdmin={!!user?.isAdmin} liteUrl={liteUrl()}>
              {children}
            </SiteShell>
          )}
        </HackatimeAccessProvider>
      </body>
    </html>
  );
}
