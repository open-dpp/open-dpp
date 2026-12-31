import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOM_DOMAIN_PROBE_PATH, CustomDomainProbe } from "./custom-domain-probe";

const { resolveCname, resolve4, resolve6, request } = vi.hoisted(() => ({
  resolveCname: vi.fn(),
  resolve4: vi.fn(),
  resolve6: vi.fn(),
  request: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  Resolver: class {
    resolveCname = resolveCname;
    resolve4 = resolve4;
    resolve6 = resolve6;
  },
}));
vi.mock("node:https", () => ({ request }));

const INSTANCE = "dpp.example.org";
const HOSTNAME = "passports.acme.com";

function dnsError(code: string) {
  return Object.assign(new Error(`query ${code}`), { code });
}

/** Answers like a DNS server that only knows these records. */
function givenRecords(records: {
  cname?: Record<string, string[]>;
  ipv4?: Record<string, string[]>;
  ipv6?: Record<string, string[]>;
}) {
  const answerFrom = (known: Record<string, string[]> = {}) => {
    return async (hostname: string) => {
      if (!known[hostname]) throw dnsError("ENODATA");
      return known[hostname];
    };
  };
  resolveCname.mockImplementation(answerFrom(records.cname));
  resolve4.mockImplementation(answerFrom(records.ipv4));
  resolve6.mockImplementation(answerFrom(records.ipv6));
}

describe("CustomDomainProbe", () => {
  const probe = new CustomDomainProbe();

  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("checkDns", () => {
    it("passes for a CNAME to the instance, whatever its case and trailing dot", async () => {
      givenRecords({ cname: { [HOSTNAME]: ["DPP.example.org."] } });

      await expect(probe.checkDns(HOSTNAME, INSTANCE)).resolves.toEqual({
        passed: true,
        records: [INSTANCE],
      });
    });

    it("passes for a CNAME that leads to the instance through another one", async () => {
      givenRecords({
        cname: { [HOSTNAME]: ["www.acme.com"] },
        ipv4: { [HOSTNAME]: ["192.0.2.1"], [INSTANCE]: ["192.0.2.1", "192.0.2.2"] },
      });

      await expect(probe.checkDns(HOSTNAME, INSTANCE)).resolves.toEqual({
        passed: true,
        records: ["www.acme.com"],
      });
    });

    it("fails for a CNAME to somewhere else and reports it", async () => {
      givenRecords({
        cname: { [HOSTNAME]: ["shop.example.net"] },
        ipv4: { [HOSTNAME]: ["198.51.100.7"], [INSTANCE]: ["192.0.2.1"] },
      });

      await expect(probe.checkDns(HOSTNAME, INSTANCE)).resolves.toEqual({
        passed: false,
        records: ["shop.example.net"],
      });
    });

    it("fails if only some addresses belong to the instance, and reports them all", async () => {
      givenRecords({
        ipv4: { [HOSTNAME]: ["192.0.2.1"], [INSTANCE]: ["192.0.2.1"] },
        ipv6: { [HOSTNAME]: ["2001:db8::7"], [INSTANCE]: ["2001:db8::1"] },
      });

      await expect(probe.checkDns(HOSTNAME, INSTANCE)).resolves.toEqual({
        passed: false,
        records: ["192.0.2.1", "2001:db8::7"],
      });
    });

    it.each(["ENOTFOUND", "ETIMEOUT", "ESERVFAIL"])(
      "fails without records when the lookups end in %s",
      async (code) => {
        for (const lookup of [resolveCname, resolve4, resolve6]) {
          lookup.mockRejectedValue(dnsError(code));
        }

        await expect(probe.checkDns(HOSTNAME, INSTANCE)).resolves.toEqual({
          passed: false,
          records: [],
        });
      },
    );
  });

  describe("checkHttps", () => {
    function givenAnswer(statusCode: number, body: string) {
      request.mockImplementation((_options, onResponse) => {
        const response = Object.assign(Readable.from([Buffer.from(body)]), { statusCode });
        queueMicrotask(() => onResponse(response));
        return Object.assign(new EventEmitter(), { end: vi.fn() });
      });
    }

    it("passes when the expected answer comes back", async () => {
      givenAnswer(200, "domain-id");
      await expect(probe.checkHttps(HOSTNAME, INSTANCE, "domain-id")).resolves.toBe(true);
    });

    it("connects to the instance and only names the custom domain", async () => {
      givenAnswer(200, "domain-id");
      await probe.checkHttps(HOSTNAME, INSTANCE, "domain-id");

      expect(request).toHaveBeenCalledWith(
        expect.objectContaining({
          host: INSTANCE,
          port: 443,
          servername: HOSTNAME,
          headers: { host: HOSTNAME },
          path: CUSTOM_DOMAIN_PROBE_PATH,
        }),
        expect.any(Function),
      );
      expect(request.mock.calls[0][0]).not.toHaveProperty("rejectUnauthorized");
    });

    it.each([
      ["another instance answers", 200, "another-id"],
      ["the answer is an error", 404, "domain-id"],
      ["the answer is a redirect", 302, "domain-id"],
      ["the answer is a whole page", 200, "domain-id".repeat(1000)],
    ])("fails when %s", async (_, statusCode, body) => {
      givenAnswer(statusCode, body);
      await expect(probe.checkHttps(HOSTNAME, INSTANCE, "domain-id")).resolves.toBe(false);
    });

    it("fails when the connection does, for example because there is no certificate", async () => {
      request.mockImplementation(() => {
        const outgoing = Object.assign(new EventEmitter(), { end: vi.fn() });
        queueMicrotask(() => outgoing.emit("error", new Error("tlsv1 alert internal error")));
        return outgoing;
      });
      await expect(probe.checkHttps(HOSTNAME, INSTANCE, "domain-id")).resolves.toBe(false);
    });
  });
});
