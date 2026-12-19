import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { Test, TestingModule } from "@nestjs/testing";
import { ForbiddenError } from "@open-dpp/exception";
import { Session } from "../../../auth/domain/session";
import { User } from "../../../users/domain/user";
import { UsersRepository } from "../../../users/infrastructure/adapters/users.repository";
import { Member } from "../../domain/member";
import { MemberRole } from "../../domain/member-role.enum";
import { ORGANIZATION_CREATED_EVENT } from "../../domain/events/organization-created.event";
import { Organization } from "../../domain/organization";
import { InvitationsRepository } from "../../infrastructure/adapters/invitations.repository";
import { MembersRepository } from "../../infrastructure/adapters/members.repository";
import { OrganizationsRepository } from "../../infrastructure/adapters/organizations.repository";
import { OrganizationsService } from "./organizations.service";
import { InstanceSettingsService } from "../../../../instance-settings/application/services/instance-settings.service";
import { UserRole } from "../../../users/domain/user-role.enum";
import { InstanceSettings } from "../../../../instance-settings/domain/instance-settings";
import { PolicyManagementService } from "../../../../policy/application/services/policy-management.service";

describe("OrganizationsService", () => {
  let service: OrganizationsService;

  const mockOrganizationsRepository = {
    create: vi.fn<(organization: Organization, ownerId: string) => Promise<Organization | null>>(),
    findOneById: vi.fn(),
    findManyByIds: vi.fn<(ids: string[]) => Promise<Organization[]>>(),
    update: vi.fn(),
  };

  const mockMembersRepository = {
    findOneByUserIdAndOrganizationId: vi.fn(),
    findByUserId: vi.fn<(userId: string) => Promise<Member[]>>(),
  };

  const mockUsersRepository = {
    findOneById: vi.fn<(id: string) => Promise<User | null>>(),
    isEmailVerified: vi.fn<(id: string) => Promise<boolean | null>>(),
  };

  const mockInstanceSettingsService = {
    getSettings: vi.fn<() => Promise<InstanceSettings>>(),
  };

  const mockInvitationsRepository = {};

  const mockPolicyService = {
    ensureDefaultPolicies: vi.fn<(organizationId: string) => Promise<void>>(),
  };

  const mockEventEmitter = {
    emit: vi.fn<EventEmitter2["emit"]>(),
    emitAsync: vi.fn<EventEmitter2["emitAsync"]>(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrganizationsService,
        {
          provide: OrganizationsRepository,
          useValue: mockOrganizationsRepository,
        },
        {
          provide: MembersRepository,
          useValue: mockMembersRepository,
        },
        {
          provide: UsersRepository,
          useValue: mockUsersRepository,
        },
        {
          provide: InvitationsRepository,
          useValue: mockInvitationsRepository,
        },
        {
          provide: InstanceSettingsService,
          useValue: mockInstanceSettingsService,
        },
        {
          provide: PolicyManagementService,
          useValue: mockPolicyService,
        },
        {
          provide: EventEmitter2,
          useValue: mockEventEmitter,
        },
      ],
    }).compile();

    service = module.get<OrganizationsService>(OrganizationsService);
    mockUsersRepository.isEmailVerified.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("getMemberOrganizations", () => {
    it("lists the organizations the user is a member of, from the memberships alone", async () => {
      const memberships = [
        Member.create({ userId: "user1", organizationId: "org-1", role: MemberRole.OWNER }),
        Member.create({ userId: "user1", organizationId: "org-2", role: MemberRole.MEMBER }),
      ];
      const organizations = [
        Organization.create({ name: "One", metadata: {} }),
        Organization.create({ name: "Two", metadata: {} }),
      ];
      mockMembersRepository.findByUserId.mockResolvedValue(memberships);
      mockOrganizationsRepository.findManyByIds.mockResolvedValue(organizations);

      const result = await service.getMemberOrganizations("user1");

      expect(result).toBe(organizations);
      expect(mockMembersRepository.findByUserId).toHaveBeenCalledWith("user1");
      expect(mockOrganizationsRepository.findManyByIds).toHaveBeenCalledWith(["org-1", "org-2"]);
    });

    it("answers an empty list without querying organizations for a user without memberships", async () => {
      mockMembersRepository.findByUserId.mockResolvedValue([]);
      mockOrganizationsRepository.findManyByIds.mockClear();

      const result = await service.getMemberOrganizations("user1");

      expect(result).toEqual([]);
      expect(mockOrganizationsRepository.findManyByIds).not.toHaveBeenCalled();
    });
  });

  it("should create organization ", async () => {
    mockInstanceSettingsService.getSettings.mockResolvedValue(
      InstanceSettings.create({ organizationCreationEnabled: { value: false } }),
    );
    const session = { userId: "user1" } as Session;
    const organization = Organization.create({
      name: "Test Organization",
      metadata: {},
    });
    mockOrganizationsRepository.create.mockResolvedValue(organization);

    const userRole = UserRole.USER;
    await expect(service.createOrganization(organization, session, userRole)).rejects.toThrow(
      new ForbiddenError("Organization creation is not enabled for this instance."),
    );

    await service.createOrganization(organization, session, UserRole.ADMIN);
    expect(mockOrganizationsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: organization.name }),
      "user1",
    );

    mockInstanceSettingsService.getSettings.mockResolvedValue(
      InstanceSettings.create({ organizationCreationEnabled: { value: true } }),
    );
    await service.createOrganization(organization, session, userRole);

    expect(mockOrganizationsRepository.create).toHaveBeenCalledTimes(2);
  });

  // Which combination of role, settings and verification may create is tested on
  // InstanceSettings.assertMayCreateOrganization; these tests cover what the service adds.
  describe("createOrganization while a verified email is required", () => {
    const VERIFY_EMAIL_FIRST =
      "You must verify your email address before you can create an organization.";
    const session = { userId: "user1" } as Session;

    beforeEach(() => {
      mockInstanceSettingsService.getSettings.mockResolvedValue(
        InstanceSettings.create({ organizationCreationRequiresVerifiedEmail: { value: true } }),
      );
      mockOrganizationsRepository.create.mockResolvedValue(
        Organization.create({ name: "Test Organization", metadata: {} }),
      );
    });

    it("refuses a user whose email is not verified, and creates nothing", async () => {
      mockUsersRepository.isEmailVerified.mockResolvedValue(false);

      await expect(
        service.createOrganization({ name: "Acme", metadata: {} }, session, UserRole.USER),
      ).rejects.toThrow(new ForbiddenError(VERIFY_EMAIL_FIRST));

      expect(mockUsersRepository.isEmailVerified).toHaveBeenCalledWith("user1");
      expect(mockOrganizationsRepository.create).not.toHaveBeenCalled();
      expect(mockEventEmitter.emit).not.toHaveBeenCalled();
    });

    it("lets a user with a verified email create an organization", async () => {
      mockUsersRepository.isEmailVerified.mockResolvedValue(true);

      await service.createOrganization({ name: "Acme", metadata: {} }, session, UserRole.USER);

      expect(mockOrganizationsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Acme" }),
        "user1",
      );
    });

    it("refuses a session whose user no longer exists, without asking for a verification", async () => {
      mockUsersRepository.isEmailVerified.mockResolvedValue(null);

      const refusal = await service
        .createOrganization({ name: "Acme", metadata: {} }, session, UserRole.USER)
        .catch((error: unknown) => error);

      expect(refusal).toBeInstanceOf(ForbiddenError);
      expect((refusal as ForbiddenError).message).not.toBe(VERIFY_EMAIL_FIRST);
      expect(mockOrganizationsRepository.create).not.toHaveBeenCalled();
    });

    it("passes a failed lookup of the user on instead of refusing", async () => {
      mockUsersRepository.isEmailVerified.mockRejectedValue(new Error("The read failed"));

      const failure = await service
        .createOrganization({ name: "Acme", metadata: {} }, session, UserRole.USER)
        .catch((error: unknown) => error);

      expect(failure).not.toBeInstanceOf(ForbiddenError);
      expect(failure).toEqual(new Error("The read failed"));
      expect(mockOrganizationsRepository.create).not.toHaveBeenCalled();
    });
  });

  it("should seed the default policies for a newly created organization", async () => {
    mockInstanceSettingsService.getSettings.mockResolvedValue(
      InstanceSettings.create({ organizationCreationEnabled: { value: true } }),
    );
    const created = Organization.create({
      name: "Test Organization",
      metadata: {},
    });
    mockOrganizationsRepository.create.mockResolvedValue(created);

    await service.createOrganization(
      { name: created.name, metadata: {} },
      { userId: "user1" } as Session,
      UserRole.USER,
    );

    expect(mockPolicyService.ensureDefaultPolicies).toHaveBeenCalledWith(created.id);
  });

  it("should emit an organization-created event for a newly created organization", async () => {
    mockInstanceSettingsService.getSettings.mockResolvedValue(
      InstanceSettings.create({ organizationCreationEnabled: { value: true } }),
    );
    const created = Organization.create({
      name: "Test Organization",
      metadata: {},
    });
    mockOrganizationsRepository.create.mockResolvedValue(created);

    await service.createOrganization(
      { name: created.name, metadata: {} },
      { userId: "user1" } as Session,
      UserRole.USER,
    );

    expect(mockEventEmitter.emit).toHaveBeenCalledWith(
      ORGANIZATION_CREATED_EVENT,
      expect.objectContaining({ organizationId: created.id }),
    );
  });

  describe("createOrganizationAsSystem", () => {
    it("ignores the settings on who may create Organizations", async () => {
      mockInstanceSettingsService.getSettings.mockResolvedValue(
        InstanceSettings.create({ organizationCreationEnabled: { value: false } }),
      );
      mockUsersRepository.isEmailVerified.mockResolvedValue(false);
      const created = Organization.create({ name: "Nordrad Mobility", metadata: {} });
      mockOrganizationsRepository.create.mockResolvedValue(created);

      const organization = await service.createOrganizationAsSystem(
        { name: "Nordrad Mobility", metadata: {} },
        "user1",
        async () => undefined,
      );

      expect(organization).toBe(created);
      expect(mockOrganizationsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Nordrad Mobility" }),
        "user1",
      );
      expect(mockPolicyService.ensureDefaultPolicies).toHaveBeenCalledWith(created.id);
    });

    it("returns only once every listener of organization.created has finished", async () => {
      const created = Organization.create({ name: "Nordrad Mobility", metadata: {} });
      mockOrganizationsRepository.create.mockResolvedValue(created);
      let finishListeners!: () => void;
      mockEventEmitter.emitAsync.mockReturnValue(
        new Promise((resolve) => {
          finishListeners = () => resolve([]);
        }),
      );

      let returned = false;
      const creating = service
        .createOrganizationAsSystem(
          { name: "Nordrad Mobility", metadata: {} },
          "user1",
          async () => undefined,
        )
        .then(() => {
          returned = true;
        });
      await vi.waitFor(() => expect(mockEventEmitter.emitAsync).toHaveBeenCalled());

      expect(mockEventEmitter.emitAsync).toHaveBeenCalledWith(
        ORGANIZATION_CREATED_EVENT,
        expect.objectContaining({ organizationId: created.id }),
      );
      expect(returned).toBe(false);
      finishListeners();
      await creating;
      expect(returned).toBe(true);
      expect(mockEventEmitter.emit).not.toHaveBeenCalled();
    });

    it("lets the caller record the Organization before any listener runs", async () => {
      const created = Organization.create({ name: "Nordrad Mobility", metadata: {} });
      mockOrganizationsRepository.create.mockResolvedValue(created);
      mockEventEmitter.emitAsync.mockResolvedValue([]);
      const recorded: string[] = [];

      await service.createOrganizationAsSystem(
        { name: "Nordrad Mobility", metadata: {} },
        "user1",
        async (organization) => {
          recorded.push(organization.id);
          expect(mockEventEmitter.emitAsync).not.toHaveBeenCalled();
        },
      );

      expect(recorded).toEqual([created.id]);
      expect(mockEventEmitter.emitAsync).toHaveBeenCalled();
    });

    it("tells nobody about an Organization the caller could not record", async () => {
      const created = Organization.create({ name: "Nordrad Mobility", metadata: {} });
      mockOrganizationsRepository.create.mockResolvedValue(created);

      await expect(
        service.createOrganizationAsSystem(
          { name: "Nordrad Mobility", metadata: {} },
          "user1",
          () => Promise.reject(new Error("record unavailable")),
        ),
      ).rejects.toThrow("record unavailable");
      expect(mockEventEmitter.emitAsync).not.toHaveBeenCalled();
    });
  });
});
