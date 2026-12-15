// Fellows Lite home page copy. The sections are fixed by the landing-pages spec; the words are free to edit.
// The page says nothing about coins, rates or the streak: people meet those on their dashboard.
// What it says about Fellows Fund and Hack Club lives in ./compare.ts, shared with the Fund page.
import type { AccordionEntry } from "@/components/Accordion";
import type { LandingStep } from "@/components/landing/sections";
import { ACCEPTANCE_RATE, whatIsHackClub } from "./compare";

export const eyebrow = "Open to every teenager. No application. No fee.";

export const description =
  "start a real project, put it on the internet, and have every release reviewed by a real person. you can begin today.";

// The hero photo and the photo strip are the Fellows Fund ones, so the two home pages always match.
export { heroPhoto, stripPhotos } from "./landing";

/** The last line of the list, about Fellows Fund, is added by the page because it carries a link. */
export const whyLite = [
  "there is no application and no fee. you start the day you sign up.",
  "you build something real: a working product, online, that people can use.",
  "every release is reviewed by a real person, not graded by a machine.",
  "your project earns a public page you can show to anyone.",
  "it has no end date. build for a month or for years.",
];

export const howItWorks: LandingStep[] = [
  { title: "1. Start a project", body: "sign up and decide what you will build. projects are solo, for now." },
  { title: "2. Work on it every day", body: "the code and the business around it both count. your time is recorded, with a short note on what you learned." },
  { title: "3. Release when it works", body: "whenever a working version is online, submit it. there is no deadline." },
  { title: "4. Get reviewed", body: "a reviewer looks at each release. after your first approval, your project gets its own public page." },
];

export const liteFaq: AccordionEntry[] = [
  { question: "Is there really no application?", answer: "yes. sign up and start a project. nobody reviews you, only your work." },
  { question: "What does it cost?", answer: "nothing. it is free." },
  { question: "Can I work in a team?", answer: "not yet. fellows lite is solo for now." },
  {
    question: "What counts as work?",
    answer:
      "writing code, and everything around it: talking to the people you are building for, testing a price, making a landing page. coding time is tracked for you; for the rest you record your screen and write a short note on what you learned.",
  },
  {
    question: "Will my project be public?",
    answer: "once your first release is approved, your project gets a public page with what you released and your notes, under your first name only. you can hide it at any time.",
  },
  {
    question: "How is this different from Fellows Fund™?",
    answer: `the fund is a ten-week program you apply to, with funding, a mentor and a trip to san francisco. it accepts ${ACCEPTANCE_RATE} of applicants. lite is open to everyone, has no end date, and you work solo.`,
  },
  {
    question: "Does this lead to Fellows Fund™?",
    answer: `it is the best way to get ready. there is no automatic path: you still apply, and the fund accepts ${ACCEPTANCE_RATE} of applicants. arriving with a real, reviewed project helps.`,
  },
  { question: "What is Hack Club?", answer: whatIsHackClub },
];
