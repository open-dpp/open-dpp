import type { DisplayLanguageType } from "@open-dpp/dto";

/** What the consent text fills in: who records, for how long, and where to withdraw. */
export interface ConsentFacts {
  /** `challengeRecordingController`: the operator's name and address, one line. */
  controller: string;
  /** `challengeReplayRetentionDays` at the start. */
  retentionDays: number;
  /** The instance's full address of `/challenge/withdraw`. */
  withdrawUrl: string;
  /** `challengePrivacyNoticeUrl`: the operator's own privacy notice. */
  privacyNoticeUrl: string;
}

/** The first layer of the consent, as the start page shows it above its checkbox. */
export interface ConsentText {
  title: string;
  purpose: string;
  items: ReadonlyArray<{ label: string; text: string }>;
  privacyNotice: { label: string; url: string };
  checkbox: string;
}

type ConsentTemplate = (facts: ConsentFacts) => ConsentText;

/** The wording decided in "Consent wording, retention period and masking for Replays" (#1424). */
const CONSENT_TEMPLATES: Record<DisplayLanguageType, ConsentTemplate> = {
  en: ({ controller, retentionDays, withdrawUrl, privacyNoticeUrl }) => ({
    title: "Recording of this session",
    purpose: `${controller} records this session to find out where open-dpp is hard to use. Only the administrators of this instance watch the recording.`,
    items: [
      {
        label: "Recorded",
        text: "the pages you open in open-dpp in this browser and what they show, your clicks, mouse movements and scrolling, and your answers in the task panel, together with the name you give above.",
      },
      {
        label: "Hidden",
        text: "passwords; everything you type into forms, except product data you enter into a passport; your name and email address where open-dpp shows them; images. Your camera, your microphone and everything outside open-dpp are not recorded.",
      },
      {
        label: `Deleted after ${retentionDays === 1 ? "1 day" : `${retentionDays} days`} at the latest`,
        text: "the recording, your name and your answers, and the user account created in this session. The organization and passports created in this session are fictional and stay on this instance with no link to you.",
      },
      {
        label: "Withdraw at any time",
        text: `during the session with “Stop and delete recording” in the task panel at the bottom of the page, afterwards at ${withdrawUrl} with your access code. Everything recorded is then deleted at once. Please keep your access code.`,
      },
    ],
    privacyNotice: { label: "Privacy notice for this session", url: privacyNoticeUrl },
    checkbox: `I agree that ${controller} accesses information in my browser for this recording (§ 25 (1) TDDDG) and records and stores this session as described (Art. 6 (1)(a) GDPR).`,
  }),
  de: ({ controller, retentionDays, withdrawUrl, privacyNoticeUrl }) => ({
    title: "Aufzeichnung dieser Sitzung",
    purpose: `${controller} zeichnet diese Sitzung auf, um herauszufinden, wo open-dpp schwer zu bedienen ist. Nur die Administrator*innen dieser Instanz sehen sich die Aufzeichnung an.`,
    items: [
      {
        label: "Aufgezeichnet",
        text: "die Seiten, die Sie in diesem Browser in open-dpp öffnen, und was sie zeigen, Ihre Klicks, Mausbewegungen und das Scrollen sowie Ihre Angaben im Aufgabenbereich, zusammen mit dem Namen, den Sie oben angeben.",
      },
      {
        label: "Verborgen",
        text: "Passwörter; alles, was Sie in Formulare eingeben, außer Produktdaten, die Sie in einen Produktpass eintragen; Ihr Name und Ihre E-Mail-Adresse, wo open-dpp sie anzeigt; Bilder. Kamera, Mikrofon und alles außerhalb von open-dpp werden nicht aufgezeichnet.",
      },
      {
        label: `Spätestens nach ${retentionDays === 1 ? "1 Tag" : `${retentionDays} Tagen`} gelöscht`,
        text: "die Aufzeichnung, Ihr Name und Ihre Angaben sowie das Benutzerkonto aus dieser Sitzung. Die Organisation und die Produktpässe aus dieser Sitzung sind erfunden und bleiben ohne Bezug zu Ihnen auf dieser Instanz.",
      },
      {
        label: "Jederzeit widerrufen",
        text: `während der Sitzung mit „Beenden und Aufzeichnung löschen“ im Aufgabenbereich unten auf der Seite, danach unter ${withdrawUrl} mit Ihrem Zugangscode. Dann wird sofort alles Aufgezeichnete gelöscht. Bitte bewahren Sie Ihren Zugangscode auf.`,
      },
    ],
    privacyNotice: { label: "Datenschutzhinweise für diese Sitzung", url: privacyNoticeUrl },
    checkbox: `Ich willige ein, dass ${controller} für diese Aufzeichnung auf Informationen in meinem Browser zugreift (§ 25 Abs. 1 TDDDG) und diese Sitzung wie beschrieben aufzeichnet und speichert (Art. 6 Abs. 1 lit. a DSGVO).`,
  }),
};

/** The consent text in the language, with the facts filled in. */
export function consentTextIn(language: DisplayLanguageType, facts: ConsentFacts): ConsentText {
  return CONSENT_TEMPLATES[language](facts);
}

/** The text as the Challenge Session stores it: every line as shown, the ticked checkbox last. */
export function storedConsentText(text: ConsentText): string {
  return [
    text.title,
    text.purpose,
    ...text.items.map((item) => `- ${item.label}: ${item.text}`),
    `${text.privacyNotice.label}: ${text.privacyNotice.url}`,
    `[x] ${text.checkbox}`,
  ].join("\n");
}
