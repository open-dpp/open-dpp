import type { Challenge } from "../challenge";

/** Getting started: from the sign-in page to the Participant's own Organization. */
export const onboarding: Challenge = {
  id: "onboarding",
  title: { en: "Getting started", de: "Der Einstieg" },
  brief: {
    en: "You work at Nordrad Mobility GmbH, an e-bike maker in Dresden. From 18 February 2027, every e-bike battery sold in the EU needs a battery passport, and Nordrad wants to try open-dpp for it. You are the first person at Nordrad to use it. Please use an email address that you have never used with open-dpp before and whose inbox you can open during this session.",
    de: "Sie arbeiten bei der Nordrad Mobility GmbH, einem E-Bike-Hersteller in Dresden. Ab dem 18. Februar 2027 braucht jeder in der EU verkaufte E-Bike-Akku einen Batteriepass, und Nordrad möchte dafür open-dpp ausprobieren. Sie sind die erste Person bei Nordrad, die es nutzt. Bitte verwenden Sie eine E-Mail-Adresse, die Sie noch nie für open-dpp verwendet haben und deren Posteingang Sie während dieser Sitzung öffnen können.",
  },
  start: { kind: "before-sign-up" },
  tasks: [
    {
      id: "own-access",
      goal: {
        en: "Get your own access to open-dpp.",
        de: "Verschaffen Sie sich einen eigenen Zugang zu open-dpp.",
      },
      completion: { by: "condition", condition: { kind: "user-bound" } },
      asksForRating: true,
    },
    {
      id: "email-proof",
      goal: {
        en: "Prove to open-dpp that the email address you gave is really yours.",
        de: "Weisen Sie open-dpp nach, dass die angegebene E-Mail-Adresse wirklich Ihnen gehört.",
      },
      completion: {
        by: "condition",
        condition: { kind: "user-email-verified" },
      },
      asksForRating: true,
    },
    {
      id: "organization",
      goal: {
        en: "Set up an organization for Nordrad Mobility in open-dpp.",
        de: "Richten Sie in open-dpp eine Organisation für Nordrad Mobility ein.",
      },
      completion: {
        by: "condition",
        condition: { kind: "organization-bound" },
      },
      asksForRating: true,
    },
  ],
};
