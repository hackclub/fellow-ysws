// What both home pages say about the two programs and about Hack Club. One copy, so the Fund and
// Lite pages can never disagree.

export type Program = "fund" | "lite";

export const PROGRAM_NAME: Record<Program, string> = { fund: "FELLOWS FUND™", lite: "FELLOWS LITE™" };

/** The share of Fellows Fund applicants who are accepted. A fixed claim, written here once. */
export const ACCEPTANCE_RATE = "5%";

export const compareRows: { label: string; fund: string; lite: string }[] = [
  { label: "who gets in", fund: `you apply. some get an interview. ${ACCEPTANCE_RATE} are accepted.`, lite: "anyone. sign in, join, start a project." },
  { label: "cost to join", fund: "2 hours of tracked coding per person, or financial aid if you are new to Hack Club.", lite: "free." },
  { label: "team", fund: "a founder plus up to 3 partners.", lite: "solo only, for now." },
  { label: "length", fund: "10 weeks: 9 online, then san francisco.", lite: "open-ended." },
  { label: "what you get", fund: "funding, a mentor, a cohort, and a trip to pitch real investors.", lite: "a reviewed, public project and a community of builders." },
  { label: "the pace", fund: "weekly releases, with 10+ new coding hours per person.", lite: "work daily. release whenever a working version is online." },
];

export const SLACK_URL = "https://slack.hackclub.com/";

/** The pill under each hero: "join (three faces)(100k+) teenagers who build, on slack". */
export const slackPill = {
  before: "join",
  count: "100k+",
  after: "teenagers who build, on slack",
  faces: ["/fellows/fellow-1.webp", "/fellows/fellow-2.webp", "/fellows/fellow-3.webp"],
};

export const HACK_CLUB_LINE = "Hack Club, a 501(c)(3) nonprofit and network of 100k+ technical high schoolers";

/** Things Hack Club has done, each linking to its source. */
export const hackClubDid: { text: string; href: string }[] = [
  { text: "took 30 teenage hackers on a hike along the pacific crest trail.", href: "https://www.youtube.com/watch?v=ufMUJ9D1fi8" },
  { text: "ran the largest teen hardware hackathon, at github hq.", href: "https://www.youtube.com/watch?v=kaEFv7e49mo" },
  { text: "shared a ces stage with amd ceo lisa su.", href: "https://www.youtube.com/live/UbfAhFxDomE?si=5DiK1_hGqKrB_r50&t=7033" },
];

export const coveredBy: { name: string; href: string }[] = [
  { name: "The Wall Street Journal", href: "https://www.wsj.com/articles/teen-hackers-try-to-convince-parents-they-are-up-to-good-11569922200" },
  { name: "CBS News", href: "https://www.cbsnews.com/sanfrancisco/news/hack-club-hosts-teen-coders-san-francisco/" },
  { name: "NASA.gov", href: "https://www.nasa.gov/learning-resources/space-out-this-summer-with-variety-of-nasa-stem-activities/" },
];

export const whatIsHackClub = "Hack Club is a nonprofit and a worldwide community of teenagers who build things. it runs this program, and there is more about it further up this page.";
