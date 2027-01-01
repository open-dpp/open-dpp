import { afterEach, describe, expect, it } from "vitest";
import { findDocumentRow } from "./first-passport-tour.ts";

describe("findDocumentRow", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const showRows = (...ids: string[]) => {
    const rows = ids.map(
      (id) => `<tr id="row-${id}"><td><p data-document-id="${id}"></p></td></tr>`,
    );
    document.body.innerHTML = `<table><tbody>${rows.join("")}</tbody></table>`;
  };

  it("finds the row of the document", () => {
    showRows("a", "b");

    expect(findDocumentRow("b")?.id).toBe("row-b");
  });

  it("falls back to the first row", () => {
    showRows("a", "b");

    expect(findDocumentRow("c")?.id).toBe("row-a");
  });

  it("finds nothing in an empty list", () => {
    showRows();

    expect(findDocumentRow("a")).toBeNull();
  });
});
