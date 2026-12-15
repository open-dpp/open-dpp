import type { Response } from "express";
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type {
  CreateUserDto,
  DeleteMeDto,
  InvitationResponseDto,
  InvitationStatusDtoType,
  MeDto,
  RequestEmailChangeDto,
  ResendVerificationEmailDto,
  SetUserRoleDto,
  UpdateProfileDto,
  UserDto,
} from "@open-dpp/dto";
import {
  CreateUserDtoSchema,
  DeleteMeDtoSchema,
  RequestEmailChangeDtoSchema,
  ResendVerificationEmailDtoSchema,
  SetUserRoleDtoSchema,
  UpdateProfileDtoSchema,
} from "@open-dpp/dto";
import { ZodValidationPipe } from "@open-dpp/exception";
import { UserOrIpThrottlerGuard } from "../../../common/throttler/user-or-ip.throttler-guard";
import { extractBetterAuthHeaders } from "../../auth/domain/better-auth-headers";
import { Session as SessionDomainEntity } from "../../auth/domain/session";
import { SessionsService } from "../../auth/application/services/sessions.service";
import { AuthSession } from "../../auth/presentation/decorators/auth-session.decorator";
import { SessionOnly } from "../../auth/presentation/decorators/session-only.decorator";
import { UserEmailDecorator } from "../../auth/presentation/decorators/user-email.decorator";
import { UserHasRole } from "../../auth/presentation/decorators/user-has-role.decorator";
import { EmailChangeRequestsService } from "../../email-change-requests/application/services/email-change-requests.service";
import { EmailChangeRequestMapper } from "../../email-change-requests/infrastructure/mappers/email-change-request.mapper";
import { OrganizationsService } from "../../organizations/application/services/organizations.service";
import { UserDeletionService } from "../application/services/user-deletion.service";
import { UsersService } from "../application/services/users.service";
import { UserRole, UserRoleEnum } from "../domain/user-role.enum";
import { UserMapper } from "../infrastructure/mappers/user.mapper";
import { InvitationStatusQueryParam } from "./users.decorators";

/** Tries per user and hour for a change the User confirms with their current password. */
export const PASSWORD_CONFIRMED_CHANGE_RATE_LIMIT = { limit: 3, ttl: 3600_000 } as const;

@Controller("users")
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly emailChangeRequestsService: EmailChangeRequestsService,
    private readonly organizationsService: OrganizationsService,
    private readonly userDeletionService: UserDeletionService,
    private readonly sessionsService: SessionsService,
  ) {}

  @Post()
  @UserHasRole([UserRole.ADMIN])
  async createUser(
    @Body(new ZodValidationPipe(CreateUserDtoSchema)) body: CreateUserDto,
  ): Promise<UserDto> {
    const user = await this.usersService.createUser(body.email, body.firstName, body.lastName);
    return UserMapper.toDto(user);
  }

  @Get("me")
  async getMe(@AuthSession() session: SessionDomainEntity): Promise<MeDto> {
    const user = await this.usersService.getMe(session.userId);
    const pending = await this.emailChangeRequestsService.findByUserId(session.userId);
    return {
      user: UserMapper.toDto(user),
      pendingEmailChange: pending ? EmailChangeRequestMapper.toDto(pending) : null,
    };
  }

  @Patch("me")
  async updateProfile(
    @AuthSession() session: SessionDomainEntity,
    @Body(new ZodValidationPipe(UpdateProfileDtoSchema)) body: UpdateProfileDto,
  ): Promise<MeDto> {
    const user = await this.usersService.updateProfile(session.userId, body);
    const pending = await this.emailChangeRequestsService.findByUserId(session.userId);
    return {
      user: UserMapper.toDto(user),
      pendingEmailChange: pending ? EmailChangeRequestMapper.toDto(pending) : null,
    };
  }

  @Delete("me")
  @HttpCode(HttpStatus.NO_CONTENT)
  @SessionOnly()
  @UseGuards(UserOrIpThrottlerGuard)
  @Throttle({ default: PASSWORD_CONFIRMED_CHANGE_RATE_LIMIT })
  async deleteMe(
    @AuthSession() session: SessionDomainEntity,
    @Headers() headers: Record<string, string>,
    @Body(new ZodValidationPipe(DeleteMeDtoSchema)) body: DeleteMeDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.userDeletionService.deleteSelf(session.userId, body.password);
    response.setHeader(
      "Set-Cookie",
      await this.sessionsService.expiredSessionCookies(extractBetterAuthHeaders(headers)),
    );
  }

  @Post("me/email-change")
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(UserOrIpThrottlerGuard)
  @Throttle({ default: PASSWORD_CONFIRMED_CHANGE_RATE_LIMIT })
  async requestEmailChange(
    @AuthSession() session: SessionDomainEntity,
    @Headers() headers: Record<string, string>,
    @Body(new ZodValidationPipe(RequestEmailChangeDtoSchema)) body: RequestEmailChangeDto,
  ): Promise<MeDto> {
    const user = await this.usersService.getMe(session.userId);
    const pending = await this.emailChangeRequestsService.request(
      user,
      body.newEmail,
      body.currentPassword,
      extractBetterAuthHeaders(headers),
    );

    return {
      user: UserMapper.toDto(user),
      pendingEmailChange: EmailChangeRequestMapper.toDto(pending),
    };
  }

  @Delete("me/email-change")
  async cancelEmailChange(@AuthSession() session: SessionDomainEntity): Promise<MeDto> {
    await this.emailChangeRequestsService.hardCancel(session.userId);
    const user = await this.usersService.getMe(session.userId);
    return {
      user: UserMapper.toDto(user),
      pendingEmailChange: null,
    };
  }

  @Post("me/resend-verification-email")
  @HttpCode(HttpStatus.OK)
  async resendMyVerificationEmail(
    @AuthSession() session: SessionDomainEntity,
    // Callers which send no body keep working
    @Body(new ZodValidationPipe(ResendVerificationEmailDtoSchema.optional()))
    body: ResendVerificationEmailDto = {},
  ): Promise<UserDto> {
    const user = await this.usersService.resendVerificationEmail(session.userId, body.callbackPath);
    return UserMapper.toDto(user);
  }

  @Patch(":id/role")
  @UserHasRole([UserRole.ADMIN])
  async setUserRole(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(SetUserRoleDtoSchema)) body: SetUserRoleDto,
  ): Promise<UserDto> {
    const user = await this.usersService.setUserRole(id, UserRoleEnum.parse(body.role));
    return UserMapper.toDto(user);
  }

  @Post(":id/resend-password-reset")
  @HttpCode(HttpStatus.OK)
  @UserHasRole([UserRole.ADMIN])
  async resendPasswordReset(@Param("id") id: string): Promise<UserDto> {
    const user = await this.usersService.resendPasswordResetEmail(id);
    return UserMapper.toDto(user);
  }

  @Post(":id/resend-verification-email")
  @HttpCode(HttpStatus.OK)
  @UserHasRole([UserRole.ADMIN])
  async resendVerificationEmail(@Param("id") id: string): Promise<UserDto> {
    const user = await this.usersService.resendVerificationEmail(id);
    return UserMapper.toDto(user);
  }

  @Get("me/invitations")
  async getInvitations(
    @UserEmailDecorator() email: string,
    @InvitationStatusQueryParam() status: InvitationStatusDtoType | undefined,
  ): Promise<InvitationResponseDto[]> {
    return this.organizationsService.getInvitationsForEmail(email, status);
  }
}
