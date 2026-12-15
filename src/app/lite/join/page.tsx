import { redirect } from "next/navigation";
import { JoinForm } from "@/components/lite/JoinForm";
import { safeNext } from "@/lib/auth/flow-cookie";
import { requireLiteUser } from "@/lib/lite/guards";
import { getParticipant } from "@/lib/lite/participants";

export const metadata = { title: "Join — Hack Club Fellows Lite" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function JoinPage({ searchParams }: Props) {
  const q = await searchParams;
  const next = safeNext(typeof q.next === "string" ? q.next : null, "/dashboard");
  const user = await requireLiteUser(`/join?next=${encodeURIComponent(next)}`);
  if (await getParticipant(user.id)) redirect(next);
  const zones = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((z) => z !== "UTC")];
  return (
    <main className="container page narrow">
      <h1>
        One thing before you <em>start</em>.
      </h1>
      <p className="lede">
        there&apos;s no application. your streak counts days, so we need to know where your day begins and ends.
      </p>
      <JoinForm zones={zones} next={next} />
    </main>
  );
}
