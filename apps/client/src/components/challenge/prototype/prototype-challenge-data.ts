// PROTOTYPE (wayfinder #1420, map #1413). Throwaway: stub data for the Challenge panel variants.
// Goals and Briefs are the decided wording of #1419; the panel labels are this prototype's proposal.

export type PrototypeLang = "en" | "de";
export type PrototypeChallengeId = "onboarding" | "first-passport";
export type Bilingual = Record<PrototypeLang, string>;

export interface PrototypeTask {
  goal: Bilingual;
  completedBy: "itself" | "participant";
}

export interface PrototypeChallenge {
  id: PrototypeChallengeId;
  title: Bilingual;
  brief: Bilingual;
  tasks: PrototypeTask[];
}

const BRIEF_OPENING: Bilingual = {
  en: "You work at Nordrad Mobility GmbH, an e-bike maker in Dresden. From 18 February 2027, every e-bike battery sold in the EU needs a battery passport",
  de: "Sie arbeiten bei der Nordrad Mobility GmbH, einem E-Bike-Hersteller in Dresden. Ab dem 18. Februar 2027 braucht jeder in der EU verkaufte E-Bike-Akku einen Batteriepass",
};

export const PROTOTYPE_CHALLENGES: Record<PrototypeChallengeId, PrototypeChallenge> = {
  onboarding: {
    id: "onboarding",
    title: { en: "Getting started", de: "Der Einstieg" },
    brief: {
      en: `${BRIEF_OPENING.en}, and Nordrad wants to try open-dpp for it. You are the first person at Nordrad to use it. Please use an email address whose inbox you can open during this session.`,
      de: `${BRIEF_OPENING.de}, und Nordrad möchte dafür open-dpp ausprobieren. Sie sind die erste Person bei Nordrad, die es nutzt. Bitte verwenden Sie eine E-Mail-Adresse, deren Posteingang Sie während dieser Sitzung öffnen können.`,
    },
    tasks: [
      {
        goal: {
          en: "Get your own access to open-dpp.",
          de: "Verschaffen Sie sich einen eigenen Zugang zu open-dpp.",
        },
        completedBy: "itself",
      },
      {
        goal: {
          en: "Prove to open-dpp that the email address you gave is really yours.",
          de: "Weisen Sie open-dpp nach, dass die angegebene E-Mail-Adresse wirklich Ihnen gehört.",
        },
        completedBy: "itself",
      },
      {
        goal: {
          en: "Set up an organization for Nordrad Mobility in open-dpp.",
          de: "Richten Sie in open-dpp eine Organisation für Nordrad Mobility ein.",
        },
        completedBy: "itself",
      },
    ],
  },
  "first-passport": {
    id: "first-passport",
    title: { en: "Your first passport", de: "Ihr erster Produktpass" },
    brief: {
      en: `${BRIEF_OPENING.en}. Nordrad already uses open-dpp. Your job today is the passport for Nordrad's new e-bike battery.`,
      de: `${BRIEF_OPENING.de}. Nordrad nutzt open-dpp bereits. Ihre Aufgabe heute ist der Produktpass für den neuen E-Bike-Akku von Nordrad.`,
    },
    tasks: [
      {
        goal: {
          en: "Start a passport for Nordrad's new e-bike battery.",
          de: "Legen Sie einen Produktpass für den neuen E-Bike-Akku von Nordrad an.",
        },
        completedBy: "itself",
      },
      {
        goal: {
          en: "Record that the new battery is model NR-E36-17 and weighs 2.9 kg.",
          de: "Halten Sie fest, dass der neue Akku das Modell NR-E36-17 ist und 2,9 kg wiegt.",
        },
        completedBy: "itself",
      },
      {
        goal: {
          en: "Make the passport visible to everyone, not only to your organization.",
          de: "Machen Sie den Produktpass für alle sichtbar, nicht nur für Ihre Organisation.",
        },
        completedBy: "itself",
      },
      {
        goal: {
          en: "Look at the passport the way a customer sees it after scanning the battery.",
          de: "Sehen Sie sich den Produktpass so an, wie ihn Kundinnen und Kunden nach dem Scannen des Akkus sehen.",
        },
        completedBy: "participant",
      },
      {
        goal: {
          en: "Get the file of the code your print shop will put on the battery's label.",
          de: "Besorgen Sie die Datei mit dem Code, den Ihre Druckerei auf das Etikett des Akkus druckt.",
        },
        completedBy: "itself",
      },
    ],
  },
};

// The panel's own labels: the proposal of this ticket, to react to.
export const PROTOTYPE_LABELS = {
  challenge: { en: "Challenge", de: "Challenge" },
  taskOf: { en: "Task {n} of {total}", de: "Aufgabe {n} von {total}" },
  taskShort: { en: "{n} of {total}", de: "{n} von {total}" },
  scenario: { en: "Your scenario", de: "Ihr Szenario" },
  readScenario: { en: "Read the scenario again", de: "Szenario noch einmal lesen" },
  hideScenario: { en: "Hide the scenario", de: "Szenario ausblenden" },
  completesItself: {
    en: "This task is ticked off by itself once you reach the goal.",
    de: "Diese Aufgabe wird von selbst abgehakt, sobald Sie das Ziel erreicht haben.",
  },
  completesByParticipant: {
    en: "Tell us when you have reached the goal.",
    de: "Sagen Sie uns Bescheid, wenn Sie das Ziel erreicht haben.",
  },
  markDone: { en: "I've done this", de: "Habe ich erledigt" },
  giveUp: { en: "Give up this task", de: "Aufgabe aufgeben" },
  giveUpQuestion: {
    en: "Give up this task? You can't come back to it.",
    de: "Diese Aufgabe aufgeben? Sie können nicht zu ihr zurückkehren.",
  },
  giveUpConfirm: { en: "Give up", de: "Aufgeben" },
  keepTrying: { en: "Keep trying", de: "Weiter versuchen" },
  taskDone: { en: "Task {n} done", de: "Aufgabe {n} erledigt" },
  taskGivenUp: { en: "Task {n} given up", de: "Aufgabe {n} aufgegeben" },
  done: { en: "Done", de: "Erledigt" },
  givenUp: { en: "Given up", de: "Aufgegeben" },
  ease: { en: "Ease {score} of 5", de: "Leichtigkeit {score} von 5" },
  ratingQuestion: {
    en: "Overall, how difficult or easy was this task?",
    de: "Wie schwer oder leicht war diese Aufgabe insgesamt?",
  },
  ratingLow: { en: "Very difficult", de: "Sehr schwer" },
  ratingHigh: { en: "Very easy", de: "Sehr leicht" },
  ratingComment: {
    en: "Anything you'd like to add? (optional)",
    de: "Möchten Sie etwas ergänzen? (optional)",
  },
  send: { en: "Send", de: "Absenden" },
  skipRating: { en: "Skip", de: "Überspringen" },
  nextTask: { en: "Next task", de: "Nächste Aufgabe" },
  moreTasks: {
    en: "{count} more tasks follow",
    de: "{count} weitere Aufgaben folgen",
  },
  oneMoreTask: { en: "1 more task follows", de: "1 weitere Aufgabe folgt" },
  allDoneTitle: { en: "That was the last task", de: "Das war die letzte Aufgabe" },
  allDoneText: {
    en: "Thank you! Please let your interviewer know that you're finished.",
    de: "Vielen Dank! Bitte sagen Sie der Interviewerin oder dem Interviewer Bescheid, dass Sie fertig sind.",
  },
  summary: {
    en: "{done} done, {givenUp} given up",
    de: "{done} erledigt, {givenUp} aufgegeben",
  },
  showTasks: { en: "Show tasks", de: "Aufgaben einblenden" },
  hideTasks: { en: "Hide tasks", de: "Aufgaben ausblenden" },
  simulatedTime: { en: "Simulated time", de: "Simulierte Zeit" },
  moveTimeForward: { en: "Move time forward", de: "Zeit vorstellen" },
  plusHour: { en: "+1 hour", de: "+1 Stunde" },
  plusDay: { en: "+1 day", de: "+1 Tag" },
  plusWeek: { en: "+1 week", de: "+1 Woche" },
  recording: { en: "This session is being recorded", de: "Diese Sitzung wird aufgezeichnet" },
  withdraw: { en: "Stop and delete", de: "Beenden und löschen" },
  withdrawPlaceholder: {
    en: "Placeholder: what withdrawing does is decided in the consent ticket.",
    de: "Platzhalter: Was der Widerruf bewirkt, entscheidet das Ticket zur Einwilligung.",
  },
} satisfies Record<string, Bilingual>;

export type PrototypeLabelKey = keyof typeof PROTOTYPE_LABELS;
