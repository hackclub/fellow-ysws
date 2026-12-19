// Fellows Fund home page copy. The sections are fixed by the landing-pages spec; the words are free to edit.
// What the page says about Fellows Lite and Hack Club lives in ./compare.ts, shared with the Lite page.
import type { AccordionEntry } from "@/components/Accordion";
import type { LandingPhoto, LandingStep } from "@/components/landing/sections";
import { DEADLINE_LABEL, DEADLINE_LOWER } from "@/lib/applications/deadline";
import { ACCEPTANCE_RATE, whatIsHackClub } from "./compare";

/** Shown above the headline. */
export const eyebrow = `Ten weeks. Funded. ${ACCEPTANCE_RATE} acceptance rate.`;

/** Shown under the apply button while applications are open. */
export const applyBy = `Apply by ${DEADLINE_LABEL}.`;

/** Shown there instead once the deadline has passed. */
export const closedNote = `Applications closed ${DEADLINE_LABEL}.`;

export const description =
  "nine weeks online with a cohort, a mentor and funding. then one week in san francisco, pitching what you built to real investors.";

/** The large photo beside the headline: a file under /public. Fellows Lite shows the same photo. */
export const heroPhoto: LandingPhoto = {
  src: "/fellows/san-francisco.jpeg",
  alt: "A steep San Francisco street lined with trees and parked cars, in hazy evening light",
  label: "Fellow photo",
};

/** The photo strip under the hero. Fellows Lite shows the same photos (see ./lite-landing.tsx). */
export const stripPhotos: { src?: string; alt: string }[] = Array.from({ length: 5 }, (_, i) => ({
  src: `/fellows/fellow-${i + 1}.webp`,
  alt: `Fellow photo ${i + 1}`,
}));

export const whyFellows = [
  "ten weeks is long enough to build something real.",
  "you get a mentor, funding, and guidance in your field.",
  "the last week is a fully funded trip to san francisco, where you pitch to investors.",
  `it is selective. ${ACCEPTANCE_RATE} of applicants are accepted.`,
  "you can bring up to 3 partners.",
];

export const howItWorks: LandingStep[] = [
  {
    eyebrow: "To apply",
    title: "A project + 2 hours™ per person",
    body: `pick a project you have worked on, record a one-minute video, and apply. new to Hack Club? ask for financial aid instead. applications close ${DEADLINE_LOWER}.`,
  },
  {
    eyebrow: "Weeks 1–9",
    title: "Build from wherever you are",
    body: "nine weeks online with your cohort, with a mentor and funding behind you.",
  },
  {
    eyebrow: "Week 10",
    title: "San Francisco, IRL",
    body: "one week in person, pitching what you built to investors.",
  },
];

export const faq: AccordionEntry[] = [
  {
    question: "What is Fellows Fund™?",
    answer: "a ten-week program from Hack Club that backs teenage hackers: nine weeks online with funding and a mentor, then one week in san francisco pitching to investors.",
  },
  {
    question: "When is the deadline?",
    answer: `applications close ${DEADLINE_LOWER}. after that the form is closed and we can't take late applications, so don't leave it to the last minute.`,
  },
  {
    question: "How selective is it?",
    answer: `very. about ${ACCEPTANCE_RATE} of applicants are accepted, and some are invited to a short interview first.`,
  },
  {
    question: "Am I too early?",
    answer: (
      <p>
        probably not. the project you apply with doesn&apos;t have to be your startup. if you&apos;re brand new to hack
        club with a wild idea, you can apply for financial aid instead of with a project.
      </p>
    ),
  },
  {
    question: "Why does it cost 2 hours per person?",
    answer: (
      <p>
        we want to keep this model sustainable and allow for people to iterate quickly.
        we don&apos;t take money. we take time. the fee is 2 hours for each person on your team. applying solo?
        that&apos;s 2 hours. a team of 3 picks who pays: you can cover all 6 hours from one project you pick on
        hackatime, or everyone pays their own 2 hours from a project they shipped on their own hackatime. the rest
        of each project&apos;s hours are still yours to ship to another program.
      </p>
    ),
  },
  { question: "What happens in San Francisco?", answer: "you pitch what you built to real investors, meet people, and tour companies." },
  {
    question: "What is financial aid?",
    answer: (
      <p>
        aid is for people entirely new to hack club with a crazy idea, not for anyone who&apos;d rather not pay. you
        skip the project and the hours fee, and just send the one minute video every applicant records.
        you can only ask for aid once.
      </p>
    ),
  },
  { question: "What is Hack Club?", answer: whatIsHackClub },
];
