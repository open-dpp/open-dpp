// PROTOTYPE (wayfinder #1429, map #1413). Throwaway: the admin labels of the Replay view variants,
// the proposal of this ticket to react to. Task goals and titles are those of #1419.

export type ReplayLang = "en" | "de";
type Bilingual = Record<ReplayLang, string>;

export const REPLAY_TEXTS = {
  navReplays: { en: "Replays", de: "Aufzeichnungen" },
  navAccessCodes: { en: "Access codes", de: "Zugangscodes" },
  navChallengeMode: { en: "Challenge Mode", de: "Challenge-Modus" },
  participant: { en: "Participant", de: "Teilnehmer*in" },
  challenge: { en: "Challenge", de: "Challenge" },
  started: { en: "Started", de: "Gestartet" },
  duration: { en: "Duration", de: "Dauer" },
  tasks: { en: "Tasks", de: "Aufgaben" },
  ease: { en: "Ease", de: "Leichtigkeit" },
  comments: { en: "Comments", de: "Kommentare" },
  recording: { en: "Recording", de: "Aufzeichnung" },
  deletedOn: { en: "Deleted on", de: "Gelöscht am" },
  deletedOnDate: { en: "Deleted on {date}", de: "Wird am {date} gelöscht" },
  ended: { en: "Ended", de: "Beendet" },
  state: { en: "State", de: "Status" },
  allChallenges: { en: "All challenges", de: "Alle Challenges" },
  searchName: { en: "Search by name", de: "Nach Name suchen" },
  watch: { en: "Watch", de: "Ansehen" },
  delete: { en: "Delete", de: "Löschen" },
  deleteReplay: { en: "Delete Replay", de: "Aufzeichnung löschen" },
  deleteHeader: { en: "Delete this Replay?", de: "Diese Aufzeichnung löschen?" },
  deleteMessage: {
    en: "This deletes the recording, the name “{name}” and every task outcome of this session at once. It can't be undone.",
    de: "Damit werden die Aufzeichnung, der Name „{name}“ und alle Ergebnisse der Aufgaben dieser Sitzung sofort gelöscht. Das lässt sich nicht rückgängig machen.",
  },
  deleted: { en: "Replay deleted", de: "Aufzeichnung gelöscht" },
  cancel: { en: "Cancel", de: "Abbrechen" },
  running: { en: "Running", de: "Läuft" },
  runningNote: {
    en: "Running since {time}. The Replay opens once the session has ended.",
    de: "Läuft seit {time}. Die Aufzeichnung lässt sich ansehen, sobald die Sitzung beendet ist.",
  },
  endFinished: { en: "Last task done", de: "Letzte Aufgabe erledigt" },
  endSignedOut: { en: "Signed out", de: "Abgemeldet" },
  endTimeLimit: { en: "3-hour limit", de: "3-Stunden-Grenze" },
  endNewStart: { en: "New session started", de: "Neue Sitzung gestartet" },
  noRecording: { en: "No recording", de: "Keine Aufzeichnung" },
  cutOffAt: { en: "Cut off at {time}", de: "Abgeschnitten bei {time}" },
  noRecordingArrived: {
    en: "No recording arrived for this session. The task outcomes are all there is.",
    de: "Für diese Sitzung ist keine Aufzeichnung eingegangen. Es gibt nur die Ergebnisse der Aufgaben.",
  },
  gap: { en: "No recording from {from} to {to}", de: "Keine Aufzeichnung von {from} bis {to}" },
  gapAfterEnd: {
    en: "No recording after {from}. The session ended at {to}.",
    de: "Keine Aufzeichnung nach {from}. Die Sitzung endete um {to}.",
  },
  cutOffNote: {
    en: "The recording was cut off at {time}: this session reached the 100 MB limit.",
    de: "Die Aufzeichnung wurde bei {time} abgeschnitten: Diese Sitzung hat die Grenze von 100 MB erreicht.",
  },
  play: { en: "Play", de: "Abspielen" },
  pause: { en: "Pause", de: "Pause" },
  skipIdle: { en: "Skip idle time", de: "Leerlauf überspringen" },
  skipped: { en: "Skipped {d} without activity", de: "{d} ohne Aktivität übersprungen" },
  tab: { en: "Tab {n}", de: "Tab {n}" },
  followTabs: { en: "Follow the newest tab", de: "Neuestem Tab folgen" },
  tabsSummary: { en: "{tabs} tabs · {loads} page loads", de: "{tabs} Tabs · {loads} Seitenaufrufe" },
  tabSummary: { en: "1 tab · {loads} page loads", de: "1 Tab · {loads} Seitenaufrufe" },
  taskN: { en: "Task {n}", de: "Aufgabe {n}" },
  done: { en: "Done", de: "Erledigt" },
  markedDone: { en: "Marked done", de: "Als erledigt markiert" },
  givenUp: { en: "Given up", de: "Aufgegeben" },
  alreadyMet: { en: "Already met", de: "Schon erfüllt" },
  notReached: { en: "Not reached", de: "Nicht erreicht" },
  easeOf5: { en: "Ease {s} of 5", de: "Leichtigkeit {s} von 5" },
  ratingSkipped: { en: "Rating skipped", de: "Bewertung übersprungen" },
  noRating: { en: "No rating", de: "Keine Bewertung" },
  userBound: { en: "Account created", de: "Zugang angelegt" },
  orgBound: { en: "Organization created", de: "Organisation angelegt" },
  download: { en: "Code file downloaded", de: "Code-Datei heruntergeladen" },
  clockMoved: { en: "Clock moved forward by {h} h", de: "Uhr um {h} h vorgestellt" },
  simulated: { en: "Simulated +{h} h", de: "Simuliert +{h} h" },
  sessionStarted: { en: "Session started", de: "Sitzung gestartet" },
  sessionEnded: { en: "Session ended", de: "Sitzung beendet" },
  taskShown: { en: "Task {n} shown", de: "Aufgabe {n} angezeigt" },
  accessCode: { en: "Access code", de: "Zugangscode" },
  language: { en: "Language", de: "Sprache" },
  issuedBy: { en: "Issued by", de: "Ausgegeben von" },
  outcomes: { en: "Task outcomes", de: "Ergebnisse der Aufgaben" },
  events: { en: "What happened", de: "Was geschah" },
  jumpTo: { en: "Jump to {time}", de: "Zu {time} springen" },
  backToList: { en: "All Replays", de: "Alle Aufzeichnungen" },
  noSessions: {
    en: "No Replays yet. Issue an access code and run a session first.",
    de: "Noch keine Aufzeichnungen. Geben Sie zuerst einen Zugangscode aus und führen Sie eine Sitzung durch.",
  },
  selectSession: { en: "Select a session on the left.", de: "Wählen Sie links eine Sitzung." },
  challengeLinks: { en: "Challenge links", de: "Challenge-Links" },
  issueCode: { en: "Issue access code", de: "Zugangscode ausgeben" },
  codeUnused: { en: "Unused · expires {date}", de: "Unbenutzt · läuft am {date} ab" },
  codeExpired: { en: "Expired", de: "Abgelaufen" },
  codeWithdrawn: { en: "Used · withdrawn", de: "Benutzt · widerrufen" },
  codeUsed: { en: "Used", de: "Benutzt" },
  code: { en: "Code", de: "Code" },
  watchReplay: { en: "Watch Replay", de: "Aufzeichnung ansehen" },
  close: { en: "Close", de: "Schließen" },
  today: { en: "Today", de: "Heute" },
  earlier: { en: "Earlier", de: "Früher" },
  overdueWarning: {
    en: "Cleanup is overdue: 1 session passed its deletion time. See the logs.",
    de: "Die Bereinigung ist überfällig: Bei 1 Sitzung ist der Löschzeitpunkt überschritten. Siehe Logs.",
  },
} satisfies Record<string, Bilingual>;

export type ReplayTextKey = keyof typeof REPLAY_TEXTS;

export function replayText(
  lang: ReplayLang,
  key: ReplayTextKey,
  values: Record<string, string | number> = {},
): string {
  return Object.entries(values).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    REPLAY_TEXTS[key][lang],
  );
}

export const CHALLENGE_TITLES: Record<string, Bilingual> = {
  "first-passport": { en: "Your first passport", de: "Ihr erster Produktpass" },
  onboarding: { en: "Getting started", de: "Der Einstieg" },
};

export const TASK_GOALS: Record<string, Bilingual[]> = {
  onboarding: [
    { en: "Get your own access to open-dpp.", de: "Verschaffen Sie sich einen eigenen Zugang zu open-dpp." },
    {
      en: "Prove to open-dpp that the email address you gave is really yours.",
      de: "Weisen Sie open-dpp nach, dass die angegebene E-Mail-Adresse wirklich Ihnen gehört.",
    },
    {
      en: "Set up an organization for Nordrad Mobility in open-dpp.",
      de: "Richten Sie in open-dpp eine Organisation für Nordrad Mobility ein.",
    },
  ],
  "first-passport": [
    {
      en: "Start a passport for Nordrad's new e-bike battery.",
      de: "Legen Sie einen Produktpass für den neuen E-Bike-Akku von Nordrad an.",
    },
    {
      en: "Record that the new battery is model NR-E36-17 and weighs 2.9 kg.",
      de: "Halten Sie fest, dass der neue Akku das Modell NR-E36-17 ist und 2,9 kg wiegt.",
    },
    {
      en: "Make the passport visible to everyone, not only to your organization.",
      de: "Machen Sie den Produktpass für alle sichtbar, nicht nur für Ihre Organisation.",
    },
    {
      en: "Look at the passport the way a customer sees it after scanning the battery.",
      de: "Sehen Sie sich den Produktpass so an, wie ihn Kundinnen und Kunden nach dem Scannen des Akkus sehen.",
    },
    {
      en: "Get the file of the code your print shop will put on the battery's label.",
      de: "Besorgen Sie die Datei mit dem Code, den Ihre Druckerei auf das Etikett des Akkus druckt.",
    },
  ],
};
