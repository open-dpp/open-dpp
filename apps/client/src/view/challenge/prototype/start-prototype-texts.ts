// PROTOTYPE (wayfinder #1428, map #1413). Throwaway: the texts of the Challenge start page in en
// and de. The consent text is the decided wording of #1424; everything else is this prototype's
// proposal. Titles come from the panel prototype's data (#1419).
import type {
  Bilingual,
  PrototypeChallengeId,
  PrototypeLang,
} from "../../../components/challenge/prototype/prototype-challenge-data.ts";

export const PROTOTYPE_CONTROLLER =
  "Nordwerk GmbH, Hauptstr. 1, 01067 Dresden, privacy@nordwerk.example";
export const PROTOTYPE_PRIVACY_NOTICE_URL = "https://nordwerk.example/privacy/usability-sessions";
export const PROTOTYPE_RETENTION_DAYS = 90;
export const PROTOTYPE_SIGNED_IN_USER = "Max Mustermann";

export const START_TEXTS = {
  kicker: { en: "Usability session", de: "Usability-Sitzung" },
  lead: {
    en: "In this session you try out open-dpp with a few tasks while your interviewer watches. We are testing open-dpp, not you: whatever is hard to do is exactly what we want to find.",
    de: "In dieser Sitzung probieren Sie open-dpp anhand einiger Aufgaben aus, während Ihre Interviewerin oder Ihr Interviewer zusieht. Getestet wird open-dpp, nicht Sie: Was schwer zu bedienen ist, wollen wir gerade herausfinden.",
  },
  tasksWhere: {
    en: "Once you start, your tasks appear one at a time in the task panel at the bottom of the page.",
    de: "Nach dem Start erscheinen Ihre Aufgaben nacheinander im Aufgabenbereich unten auf der Seite.",
  },
  ends: {
    en: "The session ends after the last task, or after 3 hours at the latest.",
    de: "Die Sitzung endet nach der letzten Aufgabe, spätestens nach 3 Stunden.",
  },
  aboutTitle: { en: "About this session", de: "Über diese Sitzung" },
  aboutWhere: { en: "Where you start", de: "Wo Sie beginnen" },
  aboutTasks: { en: "Your tasks", de: "Ihre Aufgaben" },
  aboutEnd: { en: "End", de: "Ende" },
  detailsTitle: { en: "Your details", de: "Ihre Angaben" },
  nameLabel: { en: "Your name", de: "Ihr Name" },
  nameHint: {
    en: "Any name or alias will do.",
    de: "Ein beliebiger Name oder ein Pseudonym genügt.",
  },
  codeLabel: { en: "Access code", de: "Zugangscode" },
  codeHint: { en: "8 characters, like K7MQ-4XRT", de: "8 Zeichen, zum Beispiel K7MQ-4XRT" },
  start: { en: "Start session", de: "Sitzung starten" },
  tryAgain: { en: "Try again", de: "Erneut versuchen" },
  continue: { en: "Continue", de: "Weiter" },
  back: { en: "Back", de: "Zurück" },
  stepOf: { en: "Step {n} of 2", de: "Schritt {n} von 2" },
  busyTitle: { en: "Preparing your session …", de: "Ihre Sitzung wird vorbereitet …" },
  busyLong: {
    en: "This can take up to a minute. Please keep this page open.",
    de: "Das kann bis zu einer Minute dauern. Bitte lassen Sie diese Seite geöffnet.",
  },
  busyShort: {
    en: "Please keep this page open.",
    de: "Bitte lassen Sie diese Seite geöffnet.",
  },
  invalidCode: { en: "This code is not valid.", de: "Dieser Code ist nicht gültig." },
  failed: {
    en: "The session could not be prepared. Your access code still works: please try again.",
    de: "Die Sitzung konnte nicht vorbereitet werden. Ihr Zugangscode gilt weiterhin. Bitte versuchen Sie es noch einmal.",
  },
  throttled: {
    en: "Too many attempts from this network. Please wait a minute, then try again.",
    de: "Zu viele Versuche aus diesem Netzwerk. Bitte warten Sie eine Minute und versuchen Sie es dann erneut.",
  },
  nameRequired: { en: "Please enter a name.", de: "Bitte geben Sie einen Namen ein." },
  nameTooLong: { en: "Please use at most 60 characters.", de: "Bitte höchstens 60 Zeichen." },
  codeFormat: {
    en: "An access code has 8 characters, like K7MQ-4XRT.",
    de: "Ein Zugangscode hat 8 Zeichen, zum Beispiel K7MQ-4XRT.",
  },
  consentRequired: {
    en: "The session can only start with your consent to the recording.",
    de: "Die Sitzung kann nur mit Ihrer Einwilligung in die Aufzeichnung starten.",
  },
  signedIn: {
    en: "You are signed in as {user}. Starting signs you out in this browser.",
    de: "Sie sind als {user} angemeldet. Der Start meldet Sie in diesem Browser ab.",
  },
  running: {
    en: "A session is already running in this browser: {title}, started at {time}. Starting ends it.",
    de: "In diesem Browser läuft bereits eine Sitzung: {title}, gestartet um {time}. Der Start beendet sie.",
  },
  backToRunning: { en: "Back to the running session", de: "Zurück zur laufenden Sitzung" },
  unavailableTitle: { en: "This session can't start", de: "Diese Sitzung kann nicht starten" },
  unknownTitle: {
    en: "This link doesn't lead to a session",
    de: "Dieser Link führt zu keiner Sitzung",
  },
  unavailableLine: {
    en: "Please let your interviewer know.",
    de: "Bitte sagen Sie Ihrer Interviewerin oder Ihrem Interviewer Bescheid.",
  },
  forInterviewer: {
    en: "For your interviewer",
    de: "Für Ihre Interviewerin oder Ihren Interviewer",
  },
  reasonOff: {
    en: "Challenge Mode is switched off on this instance. An instance admin switches it on under Instance Settings, “Challenge Mode enabled”.",
    de: "Der Challenge-Modus ist auf dieser Instanz ausgeschaltet. Instanz-Admins schalten ihn unter Instanz-Einstellungen ein, „Challenge-Modus aktiviert“.",
  },
  reasonUnknown: {
    en: "There is no challenge at this address. This instance offers /challenge/onboarding and /challenge/first-passport.",
    de: "Unter dieser Adresse gibt es keine Challenge. Diese Instanz bietet /challenge/onboarding und /challenge/first-passport an.",
  },
  reasonSignupOff: {
    en: "“Getting started” needs sign-up, which is switched off on this instance (Instance Settings, “Public signup enabled”). Switch it on, or run “Your first passport” instead.",
    de: "„Der Einstieg“ braucht die Registrierung, die auf dieser Instanz ausgeschaltet ist (Instanz-Einstellungen, „Öffentliche Registrierung aktiviert“). Schalten Sie sie ein, oder führen Sie stattdessen „Ihr erster Produktpass“ durch.",
  },
  reasonOrgClosed: {
    en: "“Getting started” needs every user to be able to create an organization, which is switched off on this instance (Instance Settings, “Public creation of organizations enabled”). Switch it on, or run “Your first passport” instead.",
    de: "„Der Einstieg“ braucht die Erstellung von Organisationen durch alle Benutzer*innen, die auf dieser Instanz ausgeschaltet ist (Instanz-Einstellungen, „Öffentliche Erstellung von Organisationen aktiviert“). Schalten Sie sie ein, oder führen Sie stattdessen „Ihr erster Produktpass“ durch.",
  },
  reasonNotSetUp: {
    en: "Recording isn't set up yet: the name of whoever records and the link to their privacy notice are missing under Instance Settings.",
    de: "Die Aufzeichnung ist noch nicht eingerichtet: Unter Instanz-Einstellungen fehlen der Name der aufzeichnenden Stelle und der Link zu ihren Datenschutzhinweisen.",
  },
  // the consent text of #1424, first layer
  consentTitle: { en: "Recording of this session", de: "Aufzeichnung dieser Sitzung" },
  consentIntro: {
    en: "{controller} records this session to find out where open-dpp is hard to use. Only the administrators of this instance watch the recording.",
    de: "{controller} zeichnet diese Sitzung auf, um herauszufinden, wo open-dpp schwer zu bedienen ist. Nur die Administrator*innen dieser Instanz sehen sich die Aufzeichnung an.",
  },
  consentRecordedLabel: { en: "Recorded", de: "Aufgezeichnet" },
  consentRecorded: {
    en: "the pages you open in open-dpp in this browser and what they show, your clicks, mouse movements and scrolling, and your answers in the task panel, together with the name you give above.",
    de: "die Seiten, die Sie in diesem Browser in open-dpp öffnen, und was sie zeigen, Ihre Klicks, Mausbewegungen und das Scrollen sowie Ihre Angaben im Aufgabenbereich, zusammen mit dem Namen, den Sie oben angeben.",
  },
  consentHiddenLabel: { en: "Hidden", de: "Verborgen" },
  consentHidden: {
    en: "passwords; everything you type into forms, except product data you enter into a passport; your name and email address where open-dpp shows them; images. Your camera, your microphone and everything outside open-dpp are not recorded.",
    de: "Passwörter; alles, was Sie in Formulare eingeben, außer Produktdaten, die Sie in einen Produktpass eintragen; Ihr Name und Ihre E-Mail-Adresse, wo open-dpp sie anzeigt; Bilder. Kamera, Mikrofon und alles außerhalb von open-dpp werden nicht aufgezeichnet.",
  },
  consentDeletedLabel: {
    en: "Deleted after {days} days at the latest",
    de: "Spätestens nach {days} Tagen gelöscht",
  },
  consentDeleted: {
    en: "the recording, your name and your answers, and the user account created in this session. The organization and passports created in this session are fictional and stay on this instance with no link to you.",
    de: "die Aufzeichnung, Ihr Name und Ihre Angaben sowie das Benutzerkonto aus dieser Sitzung. Die Organisation und die Produktpässe aus dieser Sitzung sind erfunden und bleiben ohne Bezug zu Ihnen auf dieser Instanz.",
  },
  consentWithdrawLabel: { en: "Withdraw at any time", de: "Jederzeit widerrufen" },
  consentWithdraw: {
    en: "during the session with “Stop and delete recording” in the task panel at the bottom of the page, afterwards at {withdrawUrl} with your access code. Everything recorded is then deleted at once. Please keep your access code.",
    de: "während der Sitzung mit „Beenden und Aufzeichnung löschen“ im Aufgabenbereich unten auf der Seite, danach unter {withdrawUrl} mit Ihrem Zugangscode. Dann wird sofort alles Aufgezeichnete gelöscht. Bitte bewahren Sie Ihren Zugangscode auf.",
  },
  consentNoticeLink: {
    en: "Privacy notice for this session",
    de: "Datenschutzhinweise für diese Sitzung",
  },
  consentCheckbox: {
    en: "I agree that {controller} accesses information in my browser for this recording (§ 25 (1) TDDDG) and records and stores this session as described (Art. 6 (1)(a) GDPR).",
    de: "Ich willige ein, dass {controller} für diese Aufzeichnung auf Informationen in meinem Browser zugreift (§ 25 Abs. 1 TDDDG) und diese Sitzung wie beschrieben aufzeichnet und speichert (Art. 6 Abs. 1 lit. a DSGVO).",
  },
} satisfies Record<string, Bilingual>;

export type StartTextKey = keyof typeof START_TEXTS;

export const WHERE_YOU_START: Record<PrototypeChallengeId, Bilingual> = {
  onboarding: {
    en: "You start as someone who has never used open-dpp.",
    de: "Sie beginnen als jemand, der open-dpp noch nie benutzt hat.",
  },
  "first-passport": {
    en: "You start signed in, in an organization prepared for this session.",
    de: "Sie beginnen angemeldet, in einer für diese Sitzung vorbereiteten Organisation.",
  },
};

export function fill(template: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template,
  );
}

export function textOf(key: StartTextKey, lang: PrototypeLang): string {
  return START_TEXTS[key][lang];
}
