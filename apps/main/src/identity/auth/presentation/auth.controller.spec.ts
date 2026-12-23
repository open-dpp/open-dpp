import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenException } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { LatestApiVersionWithPrefixDto } from "@open-dpp/dto";

// `vi.mock` is hoisted above the imports, so its factory may only use what `vi.hoisted` declares.
const { mockHandler, mockToNodeHandler } = vi.hoisted(() => {
  const handler = vi.fn();
  return { mockHandler: handler, mockToNodeHandler: vi.fn().mockReturnValue(handler) };
});

vi.mock("better-auth/node", () => ({
  toNodeHandler: mockToNodeHandler,
}));

const authUrl = (path: string) => `/api/${LatestApiVersionWithPrefixDto}/auth${path}`;

describe("AuthController", () => {
  let AuthController: any;
  let AUTH: any;
  let betterAuthNode: any;

  let controller: any;
  let mockAuth: any;
  let signupEnabled: boolean;

  beforeEach(async () => {
    mockHandler.mockClear();
    mockToNodeHandler.mockClear();
    signupEnabled = true;

    // Dynamic imports after mocking
    const controllerModule = await import("./auth.controller");
    AuthController = controllerModule.AuthController;
    const providerModule = await import("../auth.provider");
    AUTH = providerModule.AUTH;
    betterAuthNode = await import("better-auth/node");

    mockAuth = {};

    const instanceSettingsModule =
      await import("../../../instance-settings/application/services/instance-settings.service");
    const InstanceSettingsService = instanceSettingsModule.InstanceSettingsService;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AUTH,
          useValue: mockAuth,
        },
        {
          provide: InstanceSettingsService,
          useValue: {
            getSettings: vi.fn(async () => ({ signupEnabled: { value: signupEnabled } })),
          },
        },
      ],
    }).compile();

    controller = module.get(AuthController);
  });

  const post = (url: string) => {
    const req = { method: "POST", url } as any;
    const res = { status: vi.fn() } as any;
    return controller.handleBetterAuthPostRequest(req, res).then(() => ({ req, res }));
  };

  it("should handle POST requests using better-auth handler", async () => {
    const { req, res } = await post(authUrl("/some-path"));

    expect(betterAuthNode.toNodeHandler).toHaveBeenCalledWith(mockAuth);
    expect(mockHandler).toHaveBeenCalledWith(req, res);
  });

  it("should handle GET requests using better-auth handler", async () => {
    const req = { method: "GET", url: authUrl("/some-path") } as any;
    const res = { status: vi.fn() } as any;

    await controller.handleBetterAuthGetRequest(req, res);

    expect(betterAuthNode.toNodeHandler).toHaveBeenCalledWith(mockAuth);
    expect(mockHandler).toHaveBeenCalledWith(req, res);
  });

  it.each([
    "/organization/create",
    "/organization/update",
    "/organization/check-slug",
    "/organization/update?organizationId=1",
    "/organization/leave",
    "/organization/remove-member",
    "/admin/remove-user",
  ])("rejects the raw better-auth route POST %s with 403", async (path) => {
    await expect(post(authUrl(path))).rejects.toThrow(ForbiddenException);

    expect(mockHandler).not.toHaveBeenCalled();
  });

  // better-auth routes on the WHATWG-parsed URL, which resolves dot segments and "\"
  it.each([
    "/admin/x/../remove-user",
    "/admin/x/%2e%2e/remove-user",
    "/admin/./remove-user",
    "/admin\\remove-user",
    "/admin/remove-user/",
    "/organization/x/../create",
  ])("rejects the blocked route spelled as POST %s with 403", async (path) => {
    await expect(post(authUrl(path))).rejects.toThrow(ForbiddenException);

    expect(mockHandler).not.toHaveBeenCalled();
  });

  it("passes look-alike organization routes through to better-auth", async () => {
    const { req, res } = await post(authUrl("/organization/update-member-role"));

    expect(mockHandler).toHaveBeenCalledWith(req, res);
  });

  it("rejects email sign-up while signup is disabled", async () => {
    signupEnabled = false;

    await expect(post(authUrl("/sign-up/email"))).rejects.toThrow(ForbiddenException);

    expect(mockHandler).not.toHaveBeenCalled();
  });

  it("rejects email sign-up spelled with a dot segment while signup is disabled", async () => {
    signupEnabled = false;

    await expect(post(authUrl("/sign-up/./email"))).rejects.toThrow(ForbiddenException);

    expect(mockHandler).not.toHaveBeenCalled();
  });
});
