import { describe, expect, it } from "vitest";
import { CustomDomainHostnameSchema } from "./custom-domain.dto";

describe("CustomDomainHostnameSchema", () => {
  it.each([
    ["passports.acme.com", "passports.acme.com"],
    ["  Passports.ACME.com. ", "passports.acme.com"],
    ["dpp.eu.acme.co.uk", "dpp.eu.acme.co.uk"],
    ["pässe.müller.de", "xn--psse-loa.xn--mller-kva.de"],
    ["my-passports.acme.xn--p1ai", "my-passports.acme.xn--p1ai"],
  ])("accepts %s", (input, expected) => {
    expect(CustomDomainHostnameSchema.parse(input)).toBe(expected);
  });

  it.each([
    ["an empty value", ""],
    ["a single label", "localhost"],
    ["the top of a domain, which cannot have a CNAME", "acme.com"],
    ["a URL", "https://passports.acme.com"],
    ["a path", "passports.acme.com/p"],
    ["a port", "passports.acme.com:8443"],
    ["credentials", "user@passports.acme.com"],
    ["an IPv4 address", "192.168.0.1"],
    ["a short IPv4 address", "10.1.1"],
    ["an IPv6 address", "[::1]"],
    ["a wildcard", "*.acme.com"],
    ["an underscore", "my_passports.acme.com"],
    ["an empty label", "passports..acme.com"],
    ["a label with a hyphen at its end", "passports-.acme.com"],
    ["spaces", "passports acme.example.com"],
    ["percent encoding", "passports%2eacme.example.com"],
    ["a label that is too long", `${"a".repeat(64)}.acme.com`],
    ["a name that is too long", `${"a.".repeat(130)}acme.com`],
  ])("refuses %s", (_, input) => {
    expect(CustomDomainHostnameSchema.safeParse(input).success).toBe(false);
  });
});
