import { type Mock, beforeEach, describe, expect, it, vi } from "vitest";
import { BadRequestException, ExecutionContext, ForbiddenException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { MembersService } from "../../identity/organizations/application/services/members.service";
import { PolicyService } from "../infrastructure/policy.service";
import { LimitExceededException } from "./policy.exception";
import { PolicyGuard } from "./policy.guard";
import { PolicyKeyList } from "@open-dpp/dto";

describe("PolicyGuard", () => {
  let guard: PolicyGuard;
  let reflector: Reflector;
  let policyService: PolicyService;
  let membersService: MembersService;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: vi.fn(),
    } as any;
    policyService = {
      enforce: vi.fn(),
    } as any;
    membersService = {
      isMemberOfOrganization: vi.fn<() => Promise<boolean>>().mockResolvedValue(true),
    } as any;

    guard = new PolicyGuard(reflector, policyService, membersService);
  });

  it("should be defined", () => {
    expect(guard).toBeDefined();
  });

  it("does not enforce quotas on WebSocket messages", async () => {
    const wsContext = {
      getType: () => "ws",
      switchToHttp: () => {
        throw new Error("a WebSocket context has no HTTP request");
      },
      getHandler: () => {},
      getClass: () => {},
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(wsContext)).resolves.toBe(true);
    expect(policyService.enforce).not.toHaveBeenCalled();
  });

  it("should enforce policy using organizationId from X-OPEN-DPP-ORGANIZATION-ID header", async () => {
    const context = createMockContext({
      headers: { "x-open-dpp-organization-id": "org-1" },
      session: { userId: "user-1" },
    });

    (reflector.getAllAndOverride as Mock).mockReturnValue([PolicyKeyList.AI_TOKEN_QUOTA]);

    await guard.canActivate(context);

    expect(membersService.isMemberOfOrganization).toHaveBeenCalledWith("user-1", "org-1");
    expect(policyService.enforce).toHaveBeenCalledWith("org-1", [PolicyKeyList.AI_TOKEN_QUOTA]);
  });

  it("refuses with 429 and the date a reached quota renews on", async () => {
    (reflector.getAllAndOverride as Mock).mockReturnValue([PolicyKeyList.PASSPORT_CREATE_LIMIT]);
    const reached = {
      key: PolicyKeyList.PASSPORT_CREATE_LIMIT,
      limit: 100,
      used: 100,
      reset: new Date(2027, 0, 1),
    };
    (policyService.enforce as Mock).mockResolvedValue(reached);
    const context = createMockContext({
      headers: { "x-open-dpp-organization-id": "org-1" },
      session: { userId: "user-1" },
    });

    const refusal = await guard.canActivate(context).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(LimitExceededException);
    expect((refusal as LimitExceededException).getStatus()).toBe(429);
    expect((refusal as LimitExceededException).getResponse()).toEqual({
      error: "limit_exceeded",
      message: "Limit exceeded",
      ...reached,
    });
  });

  it("should skip checks when no policy keys are defined", async () => {
    const context = createMockContext({
      headers: {},
    });

    (reflector.getAllAndOverride as Mock).mockReturnValue([]);

    const result = await guard.canActivate(context);

    expect(result).toBe(true);
    expect(policyService.enforce).not.toHaveBeenCalled();
  });

  it("should throw BadRequestException when orgId header is missing", async () => {
    const context = createMockContext({
      headers: {},
      session: { userId: "user-1" },
    });

    (reflector.getAllAndOverride as Mock).mockReturnValue([PolicyKeyList.AI_TOKEN_QUOTA]);

    await expect(guard.canActivate(context)).rejects.toThrow(BadRequestException);
  });

  it("should throw ForbiddenException when session is missing", async () => {
    const context = createMockContext({
      headers: { "x-open-dpp-organization-id": "org-1" },
    });

    (reflector.getAllAndOverride as Mock).mockReturnValue([PolicyKeyList.AI_TOKEN_QUOTA]);

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it("should throw ForbiddenException when session exists but userId is missing", async () => {
    const context = createMockContext({
      headers: { "x-open-dpp-organization-id": "org-1" },
      session: {},
    });

    (reflector.getAllAndOverride as Mock).mockReturnValue([PolicyKeyList.AI_TOKEN_QUOTA]);

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    expect(membersService.isMemberOfOrganization).not.toHaveBeenCalled();
  });

  it("should throw ForbiddenException when user is not a member of organization", async () => {
    const context = createMockContext({
      headers: { "x-open-dpp-organization-id": "org-1" },
      session: { userId: "user-1" },
    });

    (reflector.getAllAndOverride as Mock).mockReturnValue([PolicyKeyList.AI_TOKEN_QUOTA]);
    (membersService.isMemberOfOrganization as Mock).mockResolvedValue(false as never);

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    expect(policyService.enforce).not.toHaveBeenCalled();
  });
});

function createMockContext(req: any): ExecutionContext {
  return {
    getType: () => "http",
    switchToHttp: () => ({
      getRequest: () => req,
    }),
    getHandler: () => {},
    getClass: () => {},
  } as any;
}
