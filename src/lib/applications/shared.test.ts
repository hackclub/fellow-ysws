import { describe, expect, it } from "vitest";
import {
  APPLICANT_LABEL,
  missingItems,
  normalizeGithubRepo,
  normalizeYouTubeUrl,
  validateApplication,
  validatePartnerProject,
  type ApplicationInput,
  type PartnerProjectInput,
} from "./shared";

const project: ApplicationInput = {
  kind: "project",
  hackatimeProject: "big-project",
  codeUrl: "https://github.com/orpheus/big-project",
  playableUrl: "https://big-project.example.com",
  description: "a thing that does stuff",
  videoUrl: "https://youtu.be/dQw4w9WgXcQ",
  heardFrom: "slack",
};

const aid: ApplicationInput = {
  kind: "aid",
  videoUrl: "https://youtu.be/dQw4w9WgXcQ",
  aidReason: "new to hack club, big idea",
  heardFrom: "a friend",
  ackNewToHackClub: true,
  ackOnceOnly: true,
  ackVideoContents: true,
};

describe("validateApplication — project path", () => {
  it("accepts a complete application and normalises the repo url", () => {
    const r = validateApplication({ ...project, codeUrl: "http://www.github.com/orpheus/big-project.git/" });
    expect(r).toEqual({
      ok: true,
      value: {
        kind: "project",
        content: { ...project, codeUrl: "https://github.com/orpheus/big-project", videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", kind: undefined },
      },
    });
  });

  it.each([
    ["https://gitlab.com/orpheus/x.git", "https://gitlab.com/orpheus/x"],
    ["https://gitlab.com/group/sub-group/x/-/tree/main/src", "https://gitlab.com/group/sub-group/x"],
    ["https://www.gitlab.com/orpheus/x/", "https://gitlab.com/orpheus/x"],
    ["https://codeberg.org/orpheus/x.git", "https://codeberg.org/orpheus/x"],
    ["http://Codeberg.org/orpheus/x/src/branch/main/README.md", "https://codeberg.org/orpheus/x"],
  ])("accepts %s from another approved git host", (codeUrl, canonical) => {
    const r = validateApplication({ ...project, codeUrl });
    expect(r.ok && r.value.kind === "project" && r.value.content.codeUrl).toBe(canonical);
  });

  it.each([
    ["https://bitbucket.org/orpheus/x"],
    ["https://github.com/orpheus"],
    ["github.com/orpheus/x"],
    ["https://github.com.evil.com/a/b"],
    ["https://gitlab.com/orpheus"],
    ["https://gitlab.com/orpheus/-/snippets"],
    ["https://gitlab.com.evil.com/a/b"],
    ["https://gitlab.example.com/a/b"],
    ["https://codeberg.org/orpheus"],
    ["https://codeberg.org.evil.com/a/b"],
    ["https://evil.com/codeberg.org/a/b"],
    ["ftp://codeberg.org/a/b"],
  ])("rejects code url %s, which is no repository on an approved git host", (codeUrl) => {
    const r = validateApplication({ ...project, codeUrl });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors.codeUrl).toMatch(/must be a github, gitlab or codeberg repository/);
  });

  it("rejects a non-http playable url", () => {
    const r = validateApplication({ ...project, playableUrl: "javascript:alert(1)" });
    expect(!r.ok && r.errors.playableUrl).toMatch(/http/);
  });

  it.each(["hackatimeProject", "codeUrl", "playableUrl", "description", "videoUrl", "heardFrom"] as const)(
    "points out a missing %s",
    (field) => {
      const r = validateApplication({ ...project, [field]: "  " });
      expect(r.ok).toBe(false);
      expect(!r.ok && r.errors[field]).toBeTruthy();
    },
  );
});

describe("validateApplication — several Hackatime projects", () => {
  const picked = (names: string[]): ApplicationInput => ({ ...project, hackatimeProject: undefined, hackatimeProjects: names });

  it("keeps every project ticked, in order, with the first as the project", () => {
    const r = validateApplication(picked(["app", " api ", "app", ""]));
    expect(r.ok && r.value.content).toMatchObject({
      hackatimeProject: "app",
      hackatimeProjects: [{ name: "app", seconds: 0 }, { name: "api", seconds: 0 }],
    });
  });

  it("stores one ticked project exactly like a single pick", () => {
    const one = validateApplication(picked(["big-project"]));
    expect(one).toEqual(validateApplication(project));
    expect(one.ok && one.value.content).not.toHaveProperty("hackatimeProjects");
  });

  it("asks for a project when none is ticked, and stops at 10", () => {
    const none = validateApplication(picked([]));
    expect(!none.ok && none.errors.hackatimeProject).toBe("pick a hackatime project");
    expect(missingItems(picked([]))).toContain("a hackatime project");
    expect(missingItems(picked(["app"]))).not.toContain("a hackatime project");
    const many = validateApplication(picked(Array.from({ length: 11 }, (_, i) => `p${i}`)));
    expect(!many.ok && many.errors.hackatimeProject).toBe("pick up to 10 hackatime projects");
  });

  it("does the same for a partner's project", () => {
    const partner: PartnerProjectInput = { codeUrl: project.codeUrl, playableUrl: project.playableUrl, description: "d", heardFrom: "x", hackatimeProjects: ["a", "b"] };
    const r = validatePartnerProject(partner);
    expect(r.ok && r.value).toMatchObject({ hackatimeProject: "a", hackatimeProjects: [{ name: "a", seconds: 0 }, { name: "b", seconds: 0 }] });
    const none = validatePartnerProject({ ...partner, hackatimeProjects: [] });
    expect(!none.ok && none.errors.hackatimeProject).toBe("pick a hackatime project");
  });
});

describe("validateApplication — aid path", () => {
  it("accepts a complete aid application with no project fields", () => {
    const r = validateApplication(aid);
    expect(r.ok && r.value).toEqual({
      kind: "aid",
      content: {
        videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        aidReason: aid.aidReason,
        heardFrom: aid.heardFrom,
        acknowledgements: { newToHackClub: true, onceOnly: true, videoContents: true },
      },
    });
  });

  it("rejects non-YouTube links", () => {
    const r = validateApplication({ ...aid, videoUrl: "https://vimeo.com/123" });
    expect(!r.ok && r.errors.videoUrl).toMatch(/youtube/);
  });

  it.each(["ackNewToHackClub", "ackOnceOnly", "ackVideoContents"] as const)("requires %s", (ack) => {
    const r = validateApplication({ ...aid, [ack]: false });
    expect(r.ok).toBe(false);
    expect(!r.ok && Object.keys(r.errors)).toEqual([ack]);
  });
});

describe("validateApplication — automatic aid", () => {
  const auto: ApplicationInput = { kind: "aid", videoUrl: aid.videoUrl, heardFrom: aid.heardFrom, ackVideoContents: true };

  it("accepts the video, how they heard and the video acknowledgement alone", () => {
    const r = validateApplication(auto, { autoAid: true });
    expect(r.ok && r.value).toEqual({
      kind: "aid",
      content: {
        videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        heardFrom: aid.heardFrom,
        acknowledgements: { videoContents: true },
      },
    });
  });

  it("drops a reason and extra acknowledgements that were sent anyway", () => {
    const r = validateApplication(aid, { autoAid: true });
    expect(r.ok && r.value.content).toEqual({
      videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      heardFrom: aid.heardFrom,
      acknowledgements: { videoContents: true },
    });
  });

  it.each(["videoUrl", "heardFrom"] as const)("still requires %s", (key) => {
    const r = validateApplication({ ...auto, [key]: "" }, { autoAid: true });
    expect(!r.ok && Object.keys(r.errors)).toEqual([key]);
  });

  it("still requires the video acknowledgement", () => {
    const r = validateApplication({ ...auto, ackVideoContents: false }, { autoAid: true });
    expect(!r.ok && Object.keys(r.errors)).toEqual(["ackVideoContents"]);
  });

  it("is refused without the flag: self-reported aid needs the reason and every acknowledgement", () => {
    const r = validateApplication(auto);
    expect(!r.ok && Object.keys(r.errors).sort()).toEqual(["ackNewToHackClub", "ackOnceOnly", "aidReason"]);
  });

  it("leaves the project path alone", () => {
    expect(validateApplication(project, { autoAid: true })).toEqual(validateApplication(project));
  });
});

describe("normalizeYouTubeUrl", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3"],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?si=abc"],
    ["https://youtube.com/shorts/dQw4w9WgXcQ"],
    ["https://www.youtube.com/live/dQw4w9WgXcQ"],
  ])("accepts %s", (url) => {
    expect(normalizeYouTubeUrl(url)).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  });

  it.each([["https://youtube.com/watch?v=short"], ["https://notyoutube.com/watch?v=dQw4w9WgXcQ"], ["nope"]])(
    "rejects %s",
    (url) => expect(normalizeYouTubeUrl(url)).toBeNull(),
  );
});

describe("normalizeGithubRepo", () => {
  it("strips paths after the repo", () => {
    expect(normalizeGithubRepo("https://github.com/a-b/c.d/tree/main")).toBe("https://github.com/a-b/c.d");
  });
});

describe("missingItems", () => {
  it("lists missing project items in plain words", () => {
    expect(missingItems({ kind: "project", playableUrl: "x", description: "y", heardFrom: "z" })).toEqual([
      "a hackatime project",
      "a code url",
      "the screenshot confirmation",
      "your video link",
    ]);
  });

  it("asks a project for the screenshot confirmation, and aid for none", () => {
    expect(missingItems({ ...project, ackScreenshot: false })).toEqual(["the screenshot confirmation"]);
    expect(missingItems({ ...project, ackScreenshot: true })).toEqual([]);
    expect(missingItems({ ...aid, ackScreenshot: false })).toEqual([]);
  });

  it("counts unchecked acknowledgements on the aid path", () => {
    expect(missingItems({ ...aid, ackOnceOnly: false, ackVideoContents: false })).toEqual(["2 acknowledgements"]);
  });

  it("asks automatic aid for less", () => {
    const auto: ApplicationInput = { kind: "aid", videoUrl: aid.videoUrl, heardFrom: aid.heardFrom, ackVideoContents: true };
    expect(missingItems(auto, { autoAid: true })).toEqual([]);
    expect(missingItems(auto)).toEqual(["why you're asking for aid", "2 acknowledgements"]);
    expect(missingItems({ ...auto, videoUrl: "", ackVideoContents: false }, { autoAid: true })).toEqual([
      "your video link",
      "one acknowledgement",
    ]);
  });

  it("is empty when complete", () => {
    expect(missingItems({ ...project, ackScreenshot: true })).toEqual([]);
    expect(missingItems(aid)).toEqual([]);
  });
});

describe("APPLICANT_LABEL", () => {
  it("shows malformed rejections as Needs changes", () => {
    expect(APPLICANT_LABEL).toEqual({
      submitted: "Under review",
      interview: "Interview",
      approved: "Accepted",
      rejected_cut: "Not accepted",
      rejected_malformed: "Needs changes",
      rejected_fraud: "Not accepted",
    });
  });
});

describe("validatePartnerProject", () => {
  const partner: PartnerProjectInput = {
    hackatimeProject: "side-thing",
    codeUrl: "https://github.com/ben/side-thing.git",
    playableUrl: "https://side-thing.example.com",
    description: "a smaller shipped project",
    heardFrom: "my teammate",
  };

  it("accepts a full project with no video and normalizes the repo", () => {
    const r = validatePartnerProject(partner);
    expect(r).toEqual({ ok: true, value: { ...partner, codeUrl: "https://github.com/ben/side-thing" } });
  });

  it("drops a video if one is posted", () => {
    const r = validatePartnerProject({ ...partner, videoUrl: "https://youtu.be/dQw4w9WgXcQ" } as PartnerProjectInput);
    expect(r.ok && "videoUrl" in r.value).toBe(false);
  });

  it("accepts a gitlab or codeberg code url", () => {
    for (const codeUrl of ["https://gitlab.com/ben/side-thing", "https://codeberg.org/ben/side-thing"]) {
      const r = validatePartnerProject({ ...partner, codeUrl });
      expect(r.ok && r.value.codeUrl).toBe(codeUrl);
    }
  });

  it("rejects a code url on a git host that is not approved", () => {
    const r = validatePartnerProject({ ...partner, codeUrl: "https://bitbucket.org/ben/side-thing" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.codeUrl).toMatch(/github, gitlab or codeberg repository/);
  });

  it("requires a description and a playable url", () => {
    const r = validatePartnerProject({ ...partner, description: " ", playableUrl: "javascript:alert(1)" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.description).toBe("add a description");
      expect(r.errors.playableUrl).toMatch(/http/);
    }
  });
});
