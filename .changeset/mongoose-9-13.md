---
"@open-dpp/main": patch
---

Update `mongoose` to 9.13.7 and the MongoDB driver to 7.9.1, from the 7.9 line this mongoose release requires. The mongoose release is patched against nine security advisories: prototype pollution and access to inherited properties through document, update, virtual and discriminator paths (GHSA-8332-j7wj-wjw4, GHSA-664h-wqgq-64gw, GHSA-6972-9mcm-vhwj, GHSA-wr5m-5jph-8m96), filters that `sanitizeFilter` left unsanitized (GHSA-pcrw-h46h-c93h, GHSA-gg4r-jv3p-qx3c, GHSA-25v4-hrwm-qj9f), and projections that `sanitizeProjection` left unsanitized (GHSA-5554-xpxf-j3jr, GHSA-xfcm-rmv3-crmq). The driver release is patched against five vulnerabilities of its own, among them connection URI credentials that could appear in error messages (CVE-2026-129930) and, for `mongodb+srv://` URIs, database traffic that a crafted DNS record could redirect (CVE-2026-126837). What changes for an instance:

- **Check `OPEN_DPP_MONGODB_URI` for an unescaped `@`.** A user name or password that contains `@` has to be percent-encoded as `%40`. The driver accepted the unescaped form before and now rejects the URI with `Invalid connection string`, so the backend does not start. Instances configured through `OPEN_DPP_MONGODB_HOST`, `OPEN_DPP_MONGODB_PORT`, `OPEN_DPP_MONGODB_USER` and `OPEN_DPP_MONGODB_PASSWORD` are not affected.
- The driver no longer connects to MongoDB 4.2. It needs MongoDB 4.4 or later; the compose files use MongoDB 7.
- A `timeoutMS` option in `OPEN_DPP_MONGODB_URI` no longer has an effect and logs a deprecation warning.
- Error messages about an invalid connection URI no longer contain the URI.

Update dependencies:

- @open-dpp/main: `mongodb` ~7.2 → ~7.9
- @open-dpp/main: `mongoose` ^9.7.0 → ^9.13.7
