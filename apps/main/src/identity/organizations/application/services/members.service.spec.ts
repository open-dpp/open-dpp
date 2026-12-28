import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenException } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { PolicyKeyList } from "@open-dpp/dto";
import { ValueError } from "@open-dpp/exception";
import { DbSessionOptions } from "../../../../database/query-options";
import { TransactionService } from "../../../../database/transaction.service";
import { PolicyService } from "../../../../policy/infrastructure/policy.service";
import { UserRole } from "../../../users/domain/user-role.enum";
import { UsersRepository } from "../../../users/infrastructure/adapters/users.repository";
import { Member } from "../../domain/member";
import { MemberRole } from "../../domain/member-role.enum";
import { MembersRepository } from "../../infrastructure/adapters/members.repository";
import { SessionsRepository } from "../../../auth/infrastructure/adapters/sessions.repository";
import { MembersService } from "./members.service";

describe("MembersService", () => {
  let service: MembersService;
  let mockMembersRepo: any;
  let mockUsersRepo: any;
  let mockSessionsRepo: any;
  let mockPolicyService: any;
  /** What the work of a transaction gets. The mocked repositories ignore it. */
  const transactionOptions: DbSessionOptions = {};

  beforeEach(async () => {
    mockMembersRepo = {
      findOneByUserIdAndOrganizationId: vi.fn(),
      findByOrganizationId: vi.fn(),
      findOneByIdOrFail: vi.fn(),
      deleteById: vi.fn(),
    };
    mockUsersRepo = {
      findOneOrFail: vi.fn(),
      findOneById: vi.fn(),
      findAllByIds: vi.fn(),
    };
    mockSessionsRepo = {
      clearActiveOrganization: vi.fn(),
    };
    mockPolicyService = {
      recount: vi.fn(),
    };
    // No real Mongo session in these unit tests; just run the work directly.
    const transactionService = {
      withTransaction: vi.fn(async (work: (options: DbSessionOptions) => Promise<unknown>) =>
        work(transactionOptions),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MembersService,
        { provide: MembersRepository, useValue: mockMembersRepo },
        { provide: UsersRepository, useValue: mockUsersRepo },
        { provide: SessionsRepository, useValue: mockSessionsRepo },
        { provide: TransactionService, useValue: transactionService },
        { provide: PolicyService, useValue: mockPolicyService },
      ],
    }).compile();

    service = module.get<MembersService>(MembersService);
  });

  it("should check if user is member of organization", async () => {
    mockMembersRepo.findOneByUserIdAndOrganizationId.mockResolvedValue({ id: "1" });
    expect(await service.isMemberOfOrganization("user-1", "org-1")).toBe(true);
    expect(mockMembersRepo.findOneByUserIdAndOrganizationId).toHaveBeenCalledWith(
      "user-1",
      "org-1",
    );

    mockMembersRepo.findOneByUserIdAndOrganizationId.mockResolvedValue(null);
    expect(await service.isMemberOfOrganization("user-1", "org-1")).toBe(false);
  });

  it("should check if user is owner or admin", async () => {
    // Owner logic
    const ownerMember = Member.create({
      organizationId: "org-1",
      userId: "user-1",
      role: MemberRole.OWNER,
    });
    mockMembersRepo.findOneByUserIdAndOrganizationId.mockResolvedValue(ownerMember);
    expect(await service.isOwnerOrAdmin("org-1", "user-1")).toBe(true);

    // Admin user logic
    const regularMember = Member.create({
      organizationId: "org-1",
      userId: "user-1",
      role: MemberRole.MEMBER,
    });
    mockMembersRepo.findOneByUserIdAndOrganizationId.mockResolvedValue(regularMember);
    mockUsersRepo.findOneById.mockResolvedValue({ role: UserRole.ADMIN });
    expect(await service.isOwnerOrAdmin("org-1", "user-1")).toBe(true);

    // Not owner not admin
    mockMembersRepo.findOneByUserIdAndOrganizationId.mockResolvedValue(regularMember);
    mockUsersRepo.findOneById.mockResolvedValue({ role: UserRole.USER });
    expect(await service.isOwnerOrAdmin("org-1", "user-1")).toBe(false);

    // Not member
    mockMembersRepo.findOneByUserIdAndOrganizationId.mockResolvedValue(null);
    expect(await service.isOwnerOrAdmin("org-1", "user-1")).toBe(false);
  });

  it("should get members with user info", async () => {
    mockMembersRepo.findByOrganizationId.mockResolvedValue([
      Member.create({ userId: "user-1", role: MemberRole.MEMBER, organizationId: "org-1" }),
    ]);
    mockUsersRepo.findAllByIds.mockResolvedValue([
      { id: "user-1", email: "test@example.com", name: "Test", image: "img.png" },
    ]);

    const result = await service.getMembers("org-1");

    expect(result).toHaveLength(1);
    expect(result[0].user).toEqual({
      id: "user-1",
      email: "test@example.com",
      name: "Test",
      image: "img.png",
    });
  });

  describe("removeMember", () => {
    it("should remove member and clear their active organization", async () => {
      const member = Member.create({
        organizationId: "org-1",
        userId: "user-1",
        role: MemberRole.MEMBER,
      });
      mockMembersRepo.findOneByIdOrFail.mockResolvedValue(member);

      await service.removeMember("org-1", member.id, "actor-user");

      expect(mockMembersRepo.findOneByIdOrFail).toHaveBeenCalledWith(member.id);
      expect(mockSessionsRepo.clearActiveOrganization).toHaveBeenCalledWith(
        "user-1",
        "org-1",
        transactionOptions,
      );
      expect(mockMembersRepo.deleteById).toHaveBeenCalledWith(member.id, transactionOptions);
    });

    it("should recount the members of the organization after the member is removed", async () => {
      const member = Member.create({
        organizationId: "org-1",
        userId: "user-1",
        role: MemberRole.MEMBER,
      });
      mockMembersRepo.findOneByIdOrFail.mockResolvedValue(member);

      await service.removeMember("org-1", member.id, "actor-user");

      expect(mockPolicyService.recount).toHaveBeenCalledWith(
        "org-1",
        PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
        transactionOptions,
      );
      expect(mockMembersRepo.deleteById.mock.invocationCallOrder[0]).toBeLessThan(
        mockPolicyService.recount.mock.invocationCallOrder[0],
      );
    });

    it("should throw ForbiddenException if member belongs to another organization", async () => {
      const member = Member.create({
        organizationId: "org-2",
        userId: "user-1",
        role: MemberRole.MEMBER,
      });
      mockMembersRepo.findOneByIdOrFail.mockResolvedValue(member);

      await expect(service.removeMember("org-1", member.id, "actor-user")).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockSessionsRepo.clearActiveOrganization).not.toHaveBeenCalled();
      expect(mockMembersRepo.deleteById).not.toHaveBeenCalled();
    });

    it("should throw ValueError when removing own membership", async () => {
      const member = Member.create({
        organizationId: "org-1",
        userId: "user-1",
        role: MemberRole.MEMBER,
      });
      mockMembersRepo.findOneByIdOrFail.mockResolvedValue(member);

      await expect(service.removeMember("org-1", member.id, "user-1")).rejects.toThrow(ValueError);
      expect(mockSessionsRepo.clearActiveOrganization).not.toHaveBeenCalled();
      expect(mockMembersRepo.deleteById).not.toHaveBeenCalled();
    });

    it("should throw ValueError when removing an owner", async () => {
      const member = Member.create({
        organizationId: "org-1",
        userId: "user-1",
        role: MemberRole.OWNER,
      });
      mockMembersRepo.findOneByIdOrFail.mockResolvedValue(member);

      await expect(service.removeMember("org-1", member.id, "actor-user")).rejects.toThrow(
        ValueError,
      );
      expect(mockSessionsRepo.clearActiveOrganization).not.toHaveBeenCalled();
      expect(mockMembersRepo.deleteById).not.toHaveBeenCalled();
      expect(mockPolicyService.recount).not.toHaveBeenCalled();
    });
  });
});
