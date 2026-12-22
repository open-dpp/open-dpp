import type { ReplayEventDto } from "@open-dpp/dto";
import { record } from "@rrweb/record";
import { afterEach, describe, expect, it } from "vitest";
import { ReplayEventType } from "./replay-event-type.ts";
import { recordReplay } from "./replay-recording.ts";

/** rrweb hands on DOM changes from a MutationObserver, after the task that made them. */
function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** The real rrweb recorder on the given page, with the Replay's rules; `act` runs while it records. */
async function recorded(html: string, act: () => void | Promise<void> = () => {}): Promise<string> {
  document.body.innerHTML = html;
  const events: ReplayEventDto[] = [];
  const stop = recordReplay(record, (event) => events.push(event));
  await act();
  await nextTask();
  stop?.();
  return JSON.stringify(events);
}

function typeInto(selector: string, value: string) {
  const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("recordReplay", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("masks every input and textarea value, also what is typed later", async () => {
    const json = await recorded(
      `<input id="email" type="email" value="mara@nordrad.example">
       <input id="name" value="Mara Lindqvist">
       <textarea id="comment">The weight field is hard to find</textarea>`,
      () => {
        typeInto("#name", "Mara L.");
        typeInto("#comment", "Too many clicks");
      },
    );

    for (const value of ["mara@", "Lindqvist", "Mara L.", "hard to find", "Too many"]) {
      expect(json).not.toContain(value);
    }
  });

  it("shows the values of a released editor, as typed, but never a password there", async () => {
    const json = await recorded(
      `<div data-replay-release>
         <form><input id="model" value="NR-E36-17"><textarea id="note">Cell chemistry</textarea></form>
         <input id="secret" type="password" value="hunter22">
       </div>`,
      async () => {
        typeInto("#model", "NR-E36-18");
        // a "show password" button switches the type; typing comes in a later task
        document.querySelector<HTMLInputElement>("#secret")!.type = "text";
        await nextTask();
        typeInto("#secret", "hunter23");
      },
    );

    for (const value of ["NR-E36-17", "Cell chemistry", "NR-E36-18"]) {
      expect(json).toContain(value);
    }
    expect(json).not.toContain("hunter2");
  });

  it("masks text where it shows who the Participant is, also text that changes later", async () => {
    const json = await recorded(
      `<header data-replay-mask><span>ML</span><span id="name">Mara Lindqvist</span></header>
       <p>We sent the verification email to <span data-replay-mask>mara@nordrad.example</span>.</p>`,
      () => {
        document.querySelector("#name")!.textContent = "Mara L.";
        const added = document.createElement("li");
        added.textContent = "mara.l@nordrad.example";
        document.querySelector("header")!.append(added);
      },
    );

    for (const value of ["Lindqvist", "Mara L.", "mara@", "mara.l@", '"ML"']) {
      expect(json).not.toContain(value);
    }
    expect(json).toContain("We sent the verification email to ");
  });

  it("blocks images and file inputs, also in a released editor", async () => {
    const json = await recorded(
      `<img src="blob:http://localhost/portrait" alt="Mara at the beach">
       <img id="data-carrier">
       <div data-replay-release>
         <img src="/api/v2/media/holiday.jpg">
         <input id="upload" type="file">
       </div>`,
      () => {
        // the Data Carrier image gets its address once it has loaded
        document.querySelector("#data-carrier")!.setAttribute("src", "blob:http://localhost/qr");
        // the name a browser reports for a chosen file, which input masking leaves readable
        Object.defineProperty(document.querySelector("#upload"), "value", {
          value: "C:\\fakepath\\cv-mara-lindqvist.pdf",
        });
        document.querySelector("#upload")!.dispatchEvent(new Event("change", { bubbles: true }));
      },
    );

    for (const value of ["blob:", "beach", "holiday", "cv-mara"]) {
      expect(json).not.toContain(value);
    }
  });

  it("records the page's address without its query and fragment", async () => {
    // an invitation link carries the email address, a verification link its token
    window.history.replaceState(null, "", "/signin?email=mara%40nordrad.example#token=k7mq");
    try {
      const json = await recorded("<main>Sign in</main>");

      const [meta] = JSON.parse(json);
      expect(meta.type).toBe(ReplayEventType.META);
      expect(meta.data.href).toBe(`${window.location.origin}/signin`);
      expect(json).not.toContain("nordrad");
      expect(json).not.toContain("k7mq");
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("records link addresses without query and fragment, and no downloaded file's name", async () => {
    const json = await recorded(
      `<a id="signup" href="/signup?email=mara%40nordrad.example&redirect=%2Finvitations%2Fk7mq">Sign up</a>
       <a href="blob:http://localhost/media" download="cv-mara-lindqvist.pdf">Download</a>`,
      () => {
        document
          .querySelector("#signup")!
          .setAttribute("href", "/signin?email=mara.l%40nordrad.example#k7mq");
        const added = document.createElement("a");
        added.href = "/invitations/accept?token=k7mq-token&email=mara%40nordrad.example";
        added.download = "holiday-photo.jpg";
        added.textContent = "Accept";
        document.body.append(added);
      },
    );

    for (const value of ["nordrad", "k7mq", "cv-mara", "holiday"]) {
      expect(json).not.toContain(value);
    }
    for (const address of ["/signup", "/signin", "/invitations/accept"]) {
      expect(json).toContain(`"${window.location.origin}${address}"`);
    }
    expect(json).toContain("Sign up");
  });
});
