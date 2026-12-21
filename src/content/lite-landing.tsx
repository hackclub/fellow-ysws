// Fellows Lite home page copy. The sections are fixed by the landing-pages spec; the words are free to edit.
// The page says nothing about coins, rates or the streak: people meet those on their dashboard.
// What it says about Fellows Fund and Hack Club lives in ./compare.ts, shared with the Fund page.
import type { AccordionEntry } from "@/components/Accordion";
import type { LandingStep } from "@/components/landing/sections";
import { ACCEPTANCE_RATE, whatIsHackClub } from "./compare";

export const eyebrow = "Open to every teenager. No application. No fee.";

export const description =
  "start a real project, put it on the internet, and get real users and real dollars today.";

// The hero photo and the photo strip are the Fellows Fund ones, so the two home pages always match.
export { heroPhoto, stripPhotos } from "./landing";

/** The last line of the list, about Fellows Fund, is added by the page because it carries a link. */
export const whyLite = [
  "no bs, no application fee, no '10k for a summer camp'.",
  "we teach you to build something real, no theory or classrooms necessary.",
  "every release is reviewed by a real person for feedback, not by some AI.",
  "your project earns a public page you can show to anyone.",
  "it has no end date. build for a month or for years.",
];

export const howItWorks: LandingStep[] = [
  { title: "1. Start a project", body: "sign up and decide what you will build." },
  { title: "2. Work on it every day", body: "the code and the business around it both count. record your time and write a short journal summary of what you accomplished that day." },
  { title: "3. Release when it works", body: "whenever a working version is online, submit it. there is no deadline." },
  { title: "4. Get reviewed", body: "a reviewer looks at each release. after your first approval, your project gets its own public page." },
];

export const liteFaq: AccordionEntry[] = [
  { question: "Is there really no application?", answer: "yes. sign up and start a project. nobody reviews you, only your work." },
  { question: "What does it cost?", answer: "nothing. it is free." },
  { question: "Can I work in a team?", answer: "not yet. fellows lite is solo for now." },
  { question: "will Hack Club steal my idea?", answer: "no. in the age of ai, opensourcing most likely isn't gonna kill your business idea. distribution and execution is everything. we encourage you to be opensource because it forces you to be real with yourself. people tend to submit higher quality work when they know that their name is attached to it and anyone on the internet can view it. " },
  {
    question: "What counts as work?",
    answer:
      "writing code, cold emails, validation calls, cold calls. literally anything that is business work or technical work. ",
  },
  {
    question: "Will my project be public?",
    answer: "once your first release is approved, your project gets a public page with what you released and your notes, under your first name only. you can hide it at any time.",
  },
  {
    question: "How is this different from Fellows Fund™?",
    answer: `the fund is a ten-week program you apply to, with funding, a mentor and a trip to san francisco. it accepts ${ACCEPTANCE_RATE} of applicants. lite is open to everyone, has no end date, and you work solo. some people will be selected from lite to be in the fund.`,
  },
  {
    question: "Does this lead to Fellows Fund™?",
    answer: `it is the best way to get ready. there is no automatic path: you still apply, and the fund accepts ${ACCEPTANCE_RATE} of applicants. arriving with a real, reviewed project helps.`,
  },
  { question: "What is Hack Club?", answer: whatIsHackClub },
];
