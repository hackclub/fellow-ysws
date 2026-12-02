import { screenshotUrl } from "@/lib/screenshots/store";

export function ProjectScreenshot({ storageKey }: { storageKey?: string }) {
  const url = screenshotUrl(storageKey);
  if (!url) return <p className="small muted">no screenshot submitted</p>;

  return (
    <a href={url} target="_blank" rel="noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="Project screenshot" width={240} loading="lazy" style={{ height: "auto", maxWidth: "100%" }} />
    </a>
  );
}
