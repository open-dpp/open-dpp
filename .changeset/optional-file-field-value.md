---
"@open-dpp/client": minor
---

A file field can be left empty. The create form no longer asks for a file, so a template can define a file field that each passport fills in later.

A chosen file can be removed again with the new trash button, in the form and in table cells. The file itself stays in the media library. An emptied file field gets the content type `application/octet-stream`; "Clear row values" now does the same for every file cell of the row.
