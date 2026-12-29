# Custom Domains

An organization can show its passports on a subdomain of its own, such as `passports.example.com`. Visitors find the published passports of that organization there and nothing else: no sign-in, no back office and no passports of other organizations.

[Part one](#setting-up-a-custom-domain) is for organizations. [Part two](#running-an-instance-with-custom-domains) is for operators, whose reverse proxy has to get the certificates.

## Setting up a custom domain

You need to be an admin of the organization, and you need access to the DNS settings of your domain.

1. Go to **Configure organization** in the sidebar and enter a subdomain under **Custom domain**. It is reserved for your organization right away.
2. At the provider that manages your domain, create the DNS entry that open-dpp shows you:

   | Type    | Name                    | Target                        |
   | ------- | ----------------------- | ----------------------------- |
   | `CNAME` | `passports.example.com` | the hostname of your open-dpp |

3. Wait until open-dpp shows all steps as done. As long as the page is open, it checks the domain every 30 seconds. **Check now** checks it at once.

The domain becomes active as soon as open-dpp can be reached over it with HTTPS. The certificate is requested automatically. If it takes longer than a few minutes after the DNS entry was found, contact whoever runs your open-dpp instance.

> [!NOTE]
> Only a subdomain works, because DNS allows no CNAME for `example.com` itself. The entry has to lead straight to open-dpp, so turn off any proxy or CDN your DNS provider puts in front of it.

### What changes once it is active

- New links have the form `https://passports.example.com/<short name>`. They use the custom domain instead of the **Base URL for passports**. A base URL set on a single permalink still wins.
- The links of passports that are already published stay as they are, because they may be printed on products. These passports open on the custom domain as well.
- Drafts still open on the main address of open-dpp, because nobody can be signed in on the custom domain.

### Changing or removing it

> [!WARNING]
> Published links under the domain stop working, also where they are printed as QR codes. open-dpp shows how many there are before you confirm.

Another organization can enter the subdomain once you have removed it. Remove the DNS entry as well.

If an active domain stops working, for example because the DNS entry was deleted, links do not switch back to the old address. The organization settings show what is wrong.

## Running an instance with custom domains

Custom domains are on by default. Set `OPEN_DPP_CUSTOM_DOMAINS_ENABLED` to `"false"` if your setup cannot serve them. The setting then disappears for organizations, and domains that exist answer with `404`.

open-dpp does not handle certificates. The reverse proxy in front of it has to:

1. **Accept HTTPS requests for hostnames it does not know in advance**, on port 443 of the address `OPEN_DPP_URL` leads to.
2. **Get a certificate for each custom domain.** open-dpp tells it which ones, in one of [two ways](#telling-the-reverse-proxy-about-the-domains).
3. **Pass the original `Host` header on to open-dpp**, for WebSocket connections as well. open-dpp decides by this header what it shows, so a proxy that replaces it breaks custom domains. If [`OPEN_DPP_TRUST_PROXY`](/reference/configuration#common) is set, open-dpp prefers `X-Forwarded-Host`, so that header has to hold the original hostname too.
4. **Send all paths of a custom domain to open-dpp.** What a visitor may see is decided there.

open-dpp itself has to be able to look up public DNS entries and to connect to its own public address on port 443. It uses that connection to find out whether a custom domain works.

### Telling the reverse proxy about the domains

Both ways include a custom domain once its DNS entry leads to the instance, so the proxy does not ask for certificates it cannot get yet. A domain that is in use stays included if its DNS entry breaks later, so that it works again as soon as the entry is repaired. Until then, renewing its certificate can fail.

**Ask for each domain.** For a proxy that gets a certificate during the first request for a hostname, and can ask an HTTP endpoint for permission before:

```http
GET /api/v2/custom-domains/check?domain=passports.example.com
```

The answer is `200` if it may get a certificate and `404` if not. The endpoint needs no authentication. Always configure it, because otherwise anyone can make your proxy request certificates for any hostname that points to it, until the certificate authority blocks you.

**Read the list.** For a proxy or a cluster that is configured from a list:

```http
GET /api/v2/custom-domains
Authorization: Bearer <OPEN_DPP_CUSTOM_DOMAINS_LIST_TOKEN>
```

```json
{
  "inputs": [{ "id": "0f8e1c1e-3d0f-4f0e-9a56-0d3b7f1c2a44", "hostname": "passports.example.com" }]
}
```

The `id` stays the same for as long as an organization keeps the domain. The list is available only once [`OPEN_DPP_CUSTOM_DOMAINS_LIST_TOKEN`](/reference/configuration#custom-domains) is set. Read it again every minute or so, because a domain becomes active only after your proxy serves it.

### Reserved hostnames and disputes

Whoever enters a subdomain first has it. An organization cannot enter the hostname of `OPEN_DPP_URL` or of the instance-wide base URL for passports.

> [!WARNING]
> open-dpp does not know which other services run behind the same reverse proxy. An organization can enter the hostname of such a service, and it is in the list if its DNS entry leads to the same address. Make sure that the routes of your own services always win over routes made for custom domains.

An instance admin can take a domain away from an organization, for example if it belongs to someone else:

```http
DELETE /api/v2/custom-domains/passports.example.com
x-api-key: <API key of an instance admin>
```
