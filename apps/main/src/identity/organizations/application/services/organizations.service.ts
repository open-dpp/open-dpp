import type { BetterAuthHeaders } from "../../../auth/domain/better-auth-headers";
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { ForbiddenError } from "@open-dpp/exception";
import { Session } from "../../../auth/domain/session";
import { UserRole, UserRoleType } from "../../../users/domain/user-role.enum";
import { UsersRepository } from "../../../users/infrastructure/adapters/users.repository";
import { MemberRoleEnum, MemberRoleType } from "../../domain/member-role.enum";
import {
  ORGANIZATION_CREATED_EVENT,
  OrganizationCreatedEvent,
} from "../../domain/events/organization-created.event";
import {
  Organization,
  OrganizationCreateProps,
  OrganizationUpdateProps,
} from "../../domain/organization";
import { InvitationsRepository } from "../../infrastructure/adapters/invitations.repository";
import { MembersRepository } from "../../infrastructure/adapters/members.repository";
import { OrganizationsRepository } from "../../infrastructure/adapters/organizations.repository";
import { InstanceSettingsService } from "../../../../instance-settings/application/services/instance-settings.service";
import { PolicyManagementService } from "../../../../policy/application/services/policy-management.service";
import { InvitationPopulateDecorator } from "../invitation-populate-decorator";
import type { InvitationResponseDto, InvitationStatusDtoType } from "@open-dpp/dto";

@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger(OrganizationsService.name);

  constructor(
    private readonly membersRepository: MembersRepository,
    private readonly organizationsRepository: OrganizationsRepository,
    private readonly usersRepository: UsersRepository,
    private readonly invitationsRepository: InvitationsRepository,
    private readonly instanceSettingsService: InstanceSettingsService,
    private readonly policyManagementService: PolicyManagementService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async createOrganization(
    data: OrganizationCreateProps,
    session: Session,
    userRole: UserRoleType,
  ): Promise<Organization> {
    await this.assertMayCreateOrganization(session, userRole);
    const createdOrganization = await this.createWithDefaults(data, session.userId);
    // Other modules react to this asynchronously (e.g. seeding official templates); org creation
    // itself doesn't need to know who's listening or what they do with it.
    this.eventEmitter.emit(
      ORGANIZATION_CREATED_EVENT,
      OrganizationCreatedEvent.create({ organizationId: createdOrganization.id }),
    );
    return createdOrganization;
  }

  /**
   * Creates an Organization owned by the User as a system action: the instance settings on who may
   * create Organizations do not apply, because the system decided it, not the User.
   *
   * `onCreated` runs once the Organization exists and before anyone is told, so the caller can
   * record it before the listeners start; if it throws, nobody is told. The method returns only
   * once every listener of `organization.created` has finished, so the official Templates are in
   * place. A listener's own failure is its listener's to log, as with every Organization.
   */
  async createOrganizationAsSystem(
    data: OrganizationCreateProps,
    ownerId: string,
    onCreated: (organization: Organization) => Promise<void>,
  ): Promise<Organization> {
    const createdOrganization = await this.createWithDefaults(data, ownerId);
    await onCreated(createdOrganization);
    await this.eventEmitter.emitAsync(
      ORGANIZATION_CREATED_EVENT,
      OrganizationCreatedEvent.create({ organizationId: createdOrganization.id }),
    );
    return createdOrganization;
  }

  /** The Organization with its owner and the default Limits; nobody is told about it yet. */
  private async createWithDefaults(
    data: OrganizationCreateProps,
    ownerId: string,
  ): Promise<Organization> {
    const organization = Organization.create(data);
    // BetterAuth's createOrganization adds the owner as a Member; do not add again.
    const createdOrganization = await this.organizationsRepository.create(organization, ownerId);
    if (!createdOrganization) {
      throw new BadRequestException();
    }
    try {
      await this.policyManagementService.ensureDefaultPolicies(createdOrganization.id);
    } catch (error) {
      this.logger.error(
        `Failed to seed default policies for organization ${createdOrganization.id}; ` +
          "it will be backfilled on next application bootstrap",
        error,
      );
    }
    return createdOrganization;
  }

  /**
   * The instance settings decide who may create organizations. The email verification is
   * read from the database, so a user who has just verified their address is let through
   * without signing in again.
   */
  private async assertMayCreateOrganization(
    session: Session,
    userRole: UserRoleType,
  ): Promise<void> {
    // A failed query is passed on: it must not read as a refusal
    const [settings, emailVerified] = await Promise.all([
      this.instanceSettingsService.getSettings(),
      this.usersRepository.isEmailVerified(session.userId),
    ]);
    if (emailVerified === null) {
      // a session that outlived its user: nobody is left to verify an address
      throw new ForbiddenError();
    }
    settings.assertMayCreateOrganization(userRole, emailVerified);
  }

  async updateOrganization(
    organizationId: string,
    data: OrganizationUpdateProps,
    session: Session,
    headers: BetterAuthHeaders,
  ): Promise<Organization> {
    const member = await this.membersRepository.findOneByUserIdAndOrganizationId(
      session.userId,
      organizationId,
    );
    if (!member?.isOwner()) {
      const user = await this.usersRepository.findOneById(session.userId);
      if (user?.role !== UserRole.ADMIN) {
        throw new ForbiddenException("You are not authorized to update this organization");
      }
    }

    const organization = await this.organizationsRepository.findOneById(organizationId);
    if (!organization) {
      throw new NotFoundException("Organization not found");
    }

    const updatedOrganization = organization.update(data);
    const result = await this.organizationsRepository.update(updatedOrganization, headers);
    if (!result) {
      throw new BadRequestException();
    }
    return result;
  }

  /**
   * The organizations the User is a member of, read from the memberships: the answer
   * is the same whichever credential (cookie, api key, Trusted Client token) the
   * request carried, so it never asks better-auth for the browser session.
   */
  async getMemberOrganizations(userId: string): Promise<Organization[]> {
    this.logger.debug(`Getting organizations for user: ${userId}`);
    const memberships = await this.membersRepository.findByUserId(userId);
    if (memberships.length === 0) {
      return [];
    }
    return this.organizationsRepository.findManyByIds(
      memberships.map((membership) => membership.organizationId),
    );
  }

  async getOrganization(organizationId: string, session?: Session): Promise<Organization | null> {
    if (session) {
      const member = await this.membersRepository.findOneByUserIdAndOrganizationId(
        session.userId,
        organizationId,
      );

      if (!member) {
        this.logger.warn("Authorization denied in getOrganization: requester is not a member");
        throw new ForbiddenException();
      }
    }

    return this.organizationsRepository.findOneById(organizationId);
  }

  async inviteMember(
    email: string,
    role: MemberRoleType,
    organizationId: string,
    session: Session,
    headers?: BetterAuthHeaders,
  ): Promise<void> {
    const member = await this.membersRepository.findOneByUserIdAndOrganizationId(
      session.userId,
      organizationId,
    );
    if (!member?.isOwner()) {
      const user = await this.usersRepository.findOneById(session.userId);
      if (user?.role !== UserRole.ADMIN) {
        throw new ForbiddenException(
          "You are not authorized to invite members to this organization",
        );
      }
    }

    const organization = await this.organizationsRepository.findOneById(organizationId);
    if (!organization) {
      throw new NotFoundException("Organization not found");
    }
    const invitation = organization.inviteMember(email, session.userId, MemberRoleEnum.parse(role));
    await this.invitationsRepository.save(invitation, headers);
  }

  async getOrganizationNameIfUserInvited(
    organizationId: string,
    session: Session,
  ): Promise<string | null> {
    const user = await this.usersRepository.findOneById(session.userId);
    if (!user) {
      return null;
    }
    const invitation = await this.invitationsRepository.findOneUnexpiredByEmailAndOrganization(
      user.email,
      organizationId,
    );
    if (!invitation) {
      return null;
    }
    const organization = await this.organizationsRepository.findOneById(invitation.organizationId);
    if (!organization) {
      return null;
    }
    return organization.name;
  }

  async getInvitationsForEmail(
    email: string,
    status?: InvitationStatusDtoType,
  ): Promise<InvitationResponseDto[]> {
    const invitations = await this.invitationsRepository.findByEmail(email);
    const filtered = status
      ? invitations.filter((invitation) => invitation.status === status)
      : invitations;
    return Promise.all(
      filtered.map(async (invitation) => {
        const decorator = new InvitationPopulateDecorator(
          invitation,
          this.organizationsRepository,
          this.usersRepository,
        );
        return (await decorator.populate()).toDto();
      }),
    );
  }

  async getAllOrganizations(session: Session) {
    const user = await this.usersRepository.findOneById(session.userId);
    if (user?.role !== UserRole.ADMIN) {
      throw new ForbiddenException();
    }
    return this.organizationsRepository.getAllOrganizations();
  }

  // ! only used for organisation data in passports
  async getOrganizationDataForPermalink(organizationId: string): Promise<Organization | null> {
    return this.organizationsRepository.findOneById(organizationId);
  }
}
