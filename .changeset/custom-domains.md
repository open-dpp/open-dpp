---
"@open-dpp/api-client": minor
---

Organizations can show their passports on a subdomain of their own, such as `passports.example.com`. They enter it in the organization settings and add a CNAME entry that points to the instance; the settings show how far the setup is. Once the domain works over HTTPS, it shows the organization's published passports and nothing else, and new links use it. Links that are already published do not change.

**For operators:** custom domains are on by default and need a reverse proxy that gets a certificate for each of them. open-dpp tells it which hostnames are allowed, by `GET /custom-domains/check?domain=` or as a list that needs the new `OPEN_DPP_CUSTOM_DOMAINS_LIST_TOKEN`. Set `OPEN_DPP_CUSTOM_DOMAINS_ENABLED` to `"false"` if your setup cannot do this. See the new "Custom domains" guide.

**Also changed:**

- Only organization admins and instance admins can change the branding of an organization, including its base URL for passports.
- `api`, `assets` and `gs1` can no longer be chosen as the short name of a permalink. Existing permalinks keep theirs.
- `fallbackBaseUrlSource` of a permalink can be `custom-domain`.
- In the back office, links to passports that are still drafts open on the instance itself instead of at their future public address.
