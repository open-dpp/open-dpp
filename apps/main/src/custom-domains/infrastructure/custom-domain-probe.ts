import type { IncomingMessage } from "node:http";
import { Resolver } from "node:dns/promises";
import { request } from "node:https";
import { Injectable, Logger } from "@nestjs/common";
import { canonicaliseHostname } from "@open-dpp/dto";
import { describeError } from "../../lib/describe-error";

/** Answered by the host gate with the id of the domain the request came in on. */
export const CUSTOM_DOMAIN_PROBE_PATH = "/.well-known/open-dpp-custom-domain";

const DNS_TIMEOUT_MS = 3_000;
// The first request makes many reverse proxies get the certificate, which takes a few seconds.
const HTTPS_TIMEOUT_MS = 15_000;
const HTTPS_PORT = 443;
const MAX_ANSWER_LENGTH = 256;

const NO_SUCH_RECORD_CODES = new Set(["ENOTFOUND", "ENODATA"]);

export interface DnsCheck {
  passed: boolean;
  /** Where the hostname points to: its CNAME, or else its IP addresses. */
  records: string[];
}

/** Looks at a custom domain from the outside, the way a visitor's browser would reach it. */
@Injectable()
export class CustomDomainProbe {
  private readonly logger = new Logger(CustomDomainProbe.name);
  private readonly resolver = new Resolver({ timeout: DNS_TIMEOUT_MS, tries: 2 });

  /**
   * Whether `hostname` points to the instance: by a CNAME to its hostname, or because it resolves
   * to addresses the instance's hostname resolves to as well, for example through several CNAMEs.
   */
  async checkDns(hostname: string, instanceHostname: string): Promise<DnsCheck> {
    const cnames = (await this.lookUp(() => this.resolver.resolveCname(hostname))).map(
      canonicaliseHostname,
    );
    if (cnames.includes(instanceHostname)) {
      return { passed: true, records: cnames };
    }
    const [addresses, instanceAddresses] = await Promise.all([
      this.addressesOf(hostname),
      this.addressesOf(instanceHostname),
    ]);
    return {
      passed:
        addresses.length > 0 && addresses.every((address) => instanceAddresses.includes(address)),
      records: cnames.length > 0 ? cnames : addresses,
    };
  }

  /**
   * Whether an HTTPS request for `hostname` with a valid certificate reaches this instance, which
   * answers with `expectedAnswer`.
   *
   * It connects to the instance's own hostname and only names the custom domain, as TLS server
   * name and `Host`. So a hostname somebody entered never decides where the backend connects to.
   */
  async checkHttps(
    hostname: string,
    instanceHostname: string,
    expectedAnswer: string,
  ): Promise<boolean> {
    try {
      return (await this.fetchAnswer(hostname, instanceHostname)) === expectedAnswer;
    } catch (error) {
      this.logger.debug(`HTTPS check of ${hostname} failed: ${describeError(error)}`);
      return false;
    }
  }

  private async addressesOf(hostname: string): Promise<string[]> {
    const [ipv4, ipv6] = await Promise.all([
      this.lookUp(() => this.resolver.resolve4(hostname)),
      this.lookUp(() => this.resolver.resolve6(hostname)),
    ]);
    return [...ipv4, ...ipv6];
  }

  private async lookUp(query: () => Promise<string[]>): Promise<string[]> {
    try {
      return await query();
    } catch (error) {
      if (!NO_SUCH_RECORD_CODES.has((error as NodeJS.ErrnoException).code ?? "")) {
        this.logger.warn(`DNS lookup failed: ${describeError(error)}`);
      }
      return [];
    }
  }

  private fetchAnswer(hostname: string, instanceHostname: string): Promise<string | null> {
    return new Promise((resolve, reject) => {
      const outgoing = request(
        {
          host: instanceHostname,
          port: HTTPS_PORT,
          servername: hostname,
          path: CUSTOM_DOMAIN_PROBE_PATH,
          headers: { host: hostname },
          // A kept connection would skip the TLS handshake, and with it the certificate
          agent: false,
          signal: AbortSignal.timeout(HTTPS_TIMEOUT_MS),
        },
        (response) => {
          readAnswer(response).then(resolve, reject);
        },
      );
      outgoing.on("error", reject);
      outgoing.end();
    });
  }
}

async function readAnswer(response: IncomingMessage): Promise<string | null> {
  if (response.statusCode !== 200) {
    response.destroy();
    return null;
  }
  response.setEncoding("utf8");
  let answer = "";
  for await (const chunk of response) {
    answer += chunk;
    if (answer.length > MAX_ANSWER_LENGTH) {
      return null;
    }
  }
  return answer;
}
