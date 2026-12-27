import http from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { describe, expect, it } from "vitest";

const LOOPBACK_ADDRESSES = ["127.0.0.1", "::1"];

interface ConnectionReport {
  /** Where the server listens. */
  bound: AddressInfo;
  /** The server's end of the connection the request arrived on. */
  localAddress: string;
}

/**
 * A server that is not listening yet and answers with where it listens and where the
 * request arrived. supertest has to start it, as it does for `app.getHttpServer()` in the
 * specs.
 */
function createReportingServer(): http.Server {
  const server = http.createServer((req, res) => {
    const report: ConnectionReport = {
      bound: server.address() as AddressInfo,
      localAddress: req.socket.localAddress ?? "",
    };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(report));
  });
  return server;
}

/**
 * Guards what the specs rely on: supertest starts a server that is not listening on the
 * loopback address it sends the request to. It does so since 7.3.1.
 *
 * Up to 7.2.2 it listened on the wildcard address (`::`, or `0.0.0.0` without IPv6) and
 * sent the request to `127.0.0.1:<port>`. macOS hands out an ephemeral port for a wildcard
 * without checking who already holds `127.0.0.1:<port>`, so under the parallel full run a
 * request now and then reached a foreign IPv4-only listener (IDE helpers, device daemons):
 * a non-HTTP one answered `Parse Error: Expected HTTP/`, an HTTP one a random 404 or 401.
 *
 * Not covered: a spec that starts the server itself. `app.listen(0)` binds the wildcard,
 * and supertest sends the request to `127.0.0.1` all the same. Such a spec has to listen
 * on `127.0.0.1`, or pick the loopback for its client as the chat gateway socket spec does.
 */
describe("supertest loopback routing", () => {
  it("starts the server on the loopback address it sends the request to", async () => {
    const response = await request(createReportingServer()).get("/probe");
    const report: ConnectionReport = response.body;

    expect(response.status).toBe(200);
    expect(LOOPBACK_ADDRESSES).toContain(report.bound.address);
    expect(report.localAddress).toBe(report.bound.address);
  });
});
