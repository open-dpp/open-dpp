import { describe, expect, it } from "vitest";
import { Body, Controller, HttpCode, Patch, Post } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { EnvModule } from "@open-dpp/env";
import request from "supertest";
import { applyBodySizeHandler } from "./body-handler";

@Controller()
class EchoController {
  @Patch("echo/$value")
  echoValue(@Body() body: unknown) {
    return { received: body };
  }

  @Patch("echo")
  echo(@Body() body: unknown) {
    return { received: body };
  }

  @Post("challenge-mode/sessions/current/replay-batches")
  @HttpCode(204)
  replayBatch() {}

  @Post("echo-size")
  @HttpCode(204)
  echoSize() {}
}

const MB = 1024 * 1024;

/** A JSON object of about `bytes` bytes. */
function bodyOf(bytes: number) {
  return { events: "x".repeat(bytes) };
}

describe("applyBodySizeHandler", () => {
  async function createApp() {
    const moduleRef = await Test.createTestingModule({
      imports: [EnvModule.forRoot()],
      controllers: [EchoController],
    }).compile();

    const app = moduleRef.createNestApplication();
    applyBodySizeHandler(app);
    await app.init();
    return app;
  }

  describe("on a $value endpoint", () => {
    it("accepts a bare JSON scalar (string) as the top-level request body", async () => {
      const app = await createApp();
      const response = await request(app.getHttpServer())
        .patch("/echo/$value")
        .set("Content-Type", "application/json")
        .send('"newValue"');

      expect(response.status).toEqual(200);
      expect(response.body).toEqual({ received: "newValue" });
      await app.close();
    });

    it("accepts a bare JSON number and boolean as the top-level request body", async () => {
      const app = await createApp();

      const numberResponse = await request(app.getHttpServer())
        .patch("/echo/$value")
        .set("Content-Type", "application/json")
        .send("42");
      expect(numberResponse.status).toEqual(200);
      expect(numberResponse.body).toEqual({ received: 42 });

      const boolResponse = await request(app.getHttpServer())
        .patch("/echo/$value")
        .set("Content-Type", "application/json")
        .send("true");
      expect(boolResponse.status).toEqual(200);
      expect(boolResponse.body).toEqual({ received: true });
      await app.close();
    });

    it("still accepts a JSON object body", async () => {
      const app = await createApp();
      const response = await request(app.getHttpServer())
        .patch("/echo/$value")
        .set("Content-Type", "application/json")
        .send({ foo: "bar" });

      expect(response.status).toEqual(200);
      expect(response.body).toEqual({ received: { foo: "bar" } });
      await app.close();
    });

    it("still rejects genuinely malformed JSON with 'Invalid JSON payload'", async () => {
      const app = await createApp();
      const response = await request(app.getHttpServer())
        .patch("/echo/$value")
        .set("Content-Type", "application/json")
        .send("not valid json at all {");

      expect(response.status).toEqual(400);
      expect(response.body.message).toEqual("Invalid JSON payload");
      await app.close();
    });
  });

  describe("on a non-$value endpoint", () => {
    it("still rejects a bare JSON scalar as the top-level request body (strict mode intact)", async () => {
      const app = await createApp();
      const response = await request(app.getHttpServer())
        .patch("/echo")
        .set("Content-Type", "application/json")
        .send('"newValue"');

      expect(response.status).toEqual(400);
      expect(response.body.message).toEqual("Invalid JSON payload");
      await app.close();
    });

    it("still accepts a JSON object body", async () => {
      const app = await createApp();
      const response = await request(app.getHttpServer())
        .patch("/echo")
        .set("Content-Type", "application/json")
        .send({ foo: "bar" });

      expect(response.status).toEqual(200);
      expect(response.body).toEqual({ received: { foo: "bar" } });
      await app.close();
    });
  });

  describe("on the Replay upload route", () => {
    const REPLAY_PATH = "/api/v2/challenge-mode/sessions/current/replay-batches";

    it("takes a batch of up to 5 MB", async () => {
      const app = await createApp();
      const response = await request(app.getHttpServer())
        .post("/challenge-mode/sessions/current/replay-batches")
        .send(bodyOf(5 * MB - 100));

      expect(response.status).toEqual(204);
      await app.close();
    });

    it("refuses a batch over 5 MB, which other routes still take", async () => {
      const app = await createApp();
      const replay = await request(app.getHttpServer())
        .post(REPLAY_PATH)
        .send(bodyOf(5 * MB + 100));
      const other = await request(app.getHttpServer())
        .post("/echo-size")
        .send(bodyOf(5 * MB + 100));

      expect(replay.status).toEqual(413);
      expect(other.status).toEqual(204);
      await app.close();
    });

    it.each([`${REPLAY_PATH}/`, REPLAY_PATH.replace("replay-batches", "Replay-Batches")])(
      "refuses a batch over 5 MB at %s, which routing takes for the same route",
      async (path) => {
        const app = await createApp();
        const response = await request(app.getHttpServer())
          .post(path)
          .send(bodyOf(5 * MB + 100));

        expect(response.status).toEqual(413);
        await app.close();
      },
    );
  });
});
