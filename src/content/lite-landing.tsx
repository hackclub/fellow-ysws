// Fellows Lite home page copy. Written for someone who has never heard of Hack Club:
// every tool and term is explained the first time it appears.
import type { AccordionEntry } from "@/components/Accordion";

/** The words around the signup number: "join 212 teenagers who've signed up for fellows". */
export const signupLine = { before: "join", after: "teenagers who've signed up for fellows" };

/** The signup line stays hidden until this many people have signed up. 0 shows it always. */
export const SIGNUP_FLOOR = 0;

/** The pill under the headline: "Join (three faces)(100k+) likeminded teens", linking to the Hack Club Slack. */
export const slackPill = {
  href: "https://slack.hackclub.com/?utm_source=fellows-lite",
  before: "Join",
  count: "100k+",
  after: "likeminded teens on slack",
  /** The same fellow photos the Fellows Fund home page uses. */
  faces: ["/fellows/fellow-1.webp", "/fellows/fellow-2.webp", "/fellows/fellow-3.webp"],
};

export type FlowStep = { n: string; title: string; body: string };

export const flowStart: FlowStep[] = [
  { n: "1", title: "Pick something to build", body: "an app, a site, a tool, a game. anything you'd want people to use. no application, no pitch." },
  { n: "2", title: "Start your project here", body: "sign in, name it, and say who it's for. it takes about a minute." },
];

export const flowPaths: { label: string; blurb: string; steps: FlowStep[] }[] = [
  {
    label: "Build it",
    blurb: "time spent writing code",
    steps: [
      { n: "3a", title: "Code with the timer on", body: "a free tool called hackatime runs in your code editor and counts the time you spend coding. nothing to fill in." },
      { n: "3b", title: "30 minutes makes the day count", body: "code for half an hour and today is a productive day." },
    ],
  },
  {
    label: "Run it like a business",
    blurb: "time spent on everything that isn't code",
    steps: [
      { n: "3a", title: "Record the business work", body: "talking to users, working out pricing, writing to customers. record your screen with lapse, hack club's free timelapse tool, and paste the link." },
      { n: "3b", title: "Write what you learned", body: "a short journal entry with every recording: what you tried, what went wrong, what you'd change. 30 minutes makes the day count." },
    ],
  },
];

export const flowEnd: FlowStep[] = [
  { n: "4", title: "Keep your streak", body: "every productive day in a row makes your time worth 1% more, up to double. miss a day and it starts over." },
  { n: "5", title: "Ship it", body: "put a working version online and send it in. a person reviews it." },
  { n: "6", title: "Get paid in coins", body: "when your ship is approved, every hour it covers is paid out in coins, each day at the rate you'd earned by then. then keep building and ship again." },
];

export const liteFaq: AccordionEntry[] = [
  {
    question: "Do I need a business, or a business idea?",
    answer: <p>no. you need a project you want to build. the point is to pick up how a business works while you build it: who it&apos;s for, whether they&apos;d pay, how they&apos;d find it.</p>,
  },
  {
    question: "Can I join if I'm a beginner?",
    answer: <p>yes. there&apos;s nothing to apply for and nobody picks who gets in. if you can spend 30 minutes a day on a project, you can take part.</p>,
  },
  {
    question: "Is this free?",
    answer: <p>yes. you never pay anything. you earn coins for the time you put in.</p>,
  },
  {
    question: "What counts as business work?",
    answer: <p>anything that moves the project forward and isn&apos;t writing code: interviewing people who might use it, testing a price, making a landing page, cold emailing, reading your numbers. record it, and write down what it taught you.</p>,
  },
  {
    question: "What are coins, and what can I do with them?",
    answer: <p>coins are fellows lite&apos;s points. they add up in your balance each time a ship is approved. the shop where you spend them isn&apos;t open yet.</p>,
  },
  {
    question: "Why do I only get paid when I ship?",
    answer: <p>because finishing is the hard part. you can see your coins building up every day as pending, and they move into your balance when a ship that covers those days is approved. you can ship the same project as many times as you like.</p>,
  },
  {
    question: "Will other people see my project?",
    answer: <p>once your first ship is approved, your project gets a public page with what you shipped and your journal entries, under your first name only. you can hide it at any time.</p>,
  },
  {
    question: "Can I work in a team?",
    answer: <p>not yet. fellows lite is solo for now.</p>,
  },
  {
    question: "What is Hack Club?",
    answer: (
      <p>
        <a href="https://hackclub.com/?utm_source=fellows-lite" className="text-link">
          Hack Club
        </a>{" "}
        is a nonprofit and a worldwide community of teenagers who build things. fellows lite is one of its programs. there&apos;s more
        about it at the bottom of this page.
      </p>
    ),
  },
];
