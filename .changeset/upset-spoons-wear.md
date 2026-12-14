---
"@open-dpp/api-client": minor
"@open-dpp/client": minor
"@open-dpp/docs": minor
"@open-dpp/dto": minor
"@open-dpp/env": minor
"@open-dpp/exception": minor
"@open-dpp/main": minor
"@open-dpp/permission": minor
"@open-dpp/testing": minor
---

Passports and templates can hold multi-language text fields, based on the Multi-Language Property of the Asset Administration Shell.

- Add a "Multi-language text field" to a section, a subsection or a table column, with one text per language.
- Edit its texts in the field editor or directly in a table cell.
- The Value column of the editor's element tree shows its text.
- The public view shows the text in the viewer's language, with a fallback to English or the first available language.
- The activity history lists the changed texts per language.

The API now rejects a multi-language property that holds two texts for the same language.
