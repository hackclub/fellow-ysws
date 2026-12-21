import { notFound } from "next/navigation";
import { FbBox } from "@/components/lite/facebook/FacebookFrame";
import { LikeButton } from "@/components/lite/facebook/LikeButton";
import { Journal } from "@/components/lite/Journal";
import { recordVisit } from "@/lib/funnel";
import { requireLite } from "@/lib/lite/config";
import { feedDate, likeView, releasesLabel } from "@/lib/lite/feed";
import { publicProject } from "@/lib/lite/public";
import { liteViewer } from "@/lib/lite/viewer";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  requireLite();
  const project = await publicProject((await params).slug);
  return { title: project ? `${project.name} — Hack Club Fellows Lite` : "Hack Club Fellows Lite" };
}

/**
 * A public project, laid out as a profile. Anyone can open it. It only ever shows approved ships and
 * the journal entries they paid, the maker's first name, and how many people like it.
 */
export default async function PublicProjectPage({ params }: Props) {
  requireLite();
  const viewer = await liteViewer();
  const project = await publicProject((await params).slug, viewer.id);
  if (!project) notFound();
  await recordVisit("lite");
  const latest = project.ships[0];
  const first = project.ships[project.ships.length - 1];
  return (
    <>
      <h1 className="fb-title">
        <span>{project.name}&rsquo;s Profile</span>
        <span className="fb-title-aside">Fellows Lite</span>
      </h1>
      <div className="fb-page fb-profile">
        <div className="fb-profile-side">
          <FbBox title="Picture" id="fb-picture">
            <div className="fb-picture fb-picture-still">
              {project.latestScreenshotUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={project.latestScreenshotUrl} alt={`Screenshot of ${project.name}`} />
              ) : (
                <span className="fb-no-picture">no picture yet</span>
              )}
            </div>
          </FbBox>
          <ul className="fb-links">
            <li>
              <a href={latest.playableUrl} rel="noopener noreferrer nofollow ugc" target="_blank">
                Try {project.name}
              </a>
            </li>
            <li>
              <a href={latest.codeUrl} rel="noopener noreferrer nofollow ugc" target="_blank">
                Read the Code
              </a>
            </li>
          </ul>
          <FbBox title="Likes" id="fb-likes">
            <LikeButton like={likeView(project)} viewer={viewer.kind} back={`/p/${project.slug}`} />
          </FbBox>
        </div>
        <div className="fb-profile-main">
          <FbBox title="Information" id="fb-info">
            <dl className="fb-info">
              <dt>Project:</dt>
              <dd>{project.name}</dd>
              <dt>Maker:</dt>
              <dd data-testid="public-owner">by {project.ownerFirstName}</dd>
              <dt>Member Since:</dt>
              <dd>{feedDate(first.approvedAt)}</dd>
              <dt>Last Update:</dt>
              <dd>{feedDate(latest.approvedAt)}</dd>
              <dt>Releases:</dt>
              <dd data-testid="public-releases">{releasesLabel(project.ships.length)}</dd>
              <dt>About:</dt>
              <dd className="fb-pre">{project.description}</dd>
            </dl>
          </FbBox>
          <FbBox title="The Wall" id="fb-wall">
            {project.ships.map((s) => (
              <section key={s.number} className="fb-post" aria-labelledby={`ship-${s.number}`} data-testid="public-ship">
                <h3 id={`ship-${s.number}`}>
                  Ship #{s.number} <span className="fb-quiet">· {feedDate(s.approvedAt)}</span>
                </h3>
                {s.screenshotUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.screenshotUrl} alt={`Screenshot of ship #${s.number}`} loading="lazy" />
                )}
                <p className="fb-pre">{s.description}</p>
                <p>
                  <a href={s.playableUrl} rel="noopener noreferrer nofollow ugc" target="_blank">
                    Try it
                  </a>{" "}
                  ·{" "}
                  <a href={s.codeUrl} rel="noopener noreferrer nofollow ugc" target="_blank">
                    Code
                  </a>
                </p>
                {s.journal.length > 0 && (
                  <div className="fb-journal">
                    <h4>Journal</h4>
                    {s.journal.map((j, i) => (
                      <div key={`${j.day}-${i}`}>
                        <p className="fb-quiet">
                          {j.day} · {j.kind}
                        </p>
                        <Journal text={j.text} className="fb-journal-text" />
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </FbBox>
        </div>
      </div>
    </>
  );
}
