import { forwardRef, Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { DatabaseModule } from "../../database/database.module";
import { EmailModule } from "../../email/email.module";
import { SessionsService } from "../auth/application/services/sessions.service";
import { AuthModule } from "../auth/auth.module";
import { UsersModule } from "../users/users.module";
import { MembersService } from "./application/services/members.service";
import { OrganizationsService } from "./application/services/organizations.service";
import { PolicyInitializerService } from "./application/services/policy-initializer.service";
import { InvitationsRepository } from "./infrastructure/adapters/invitations.repository";
import { MembersRepository } from "./infrastructure/adapters/members.repository";
import { OrganizationsRepository } from "./infrastructure/adapters/organizations.repository";
import { MemberUsageSource } from "./infrastructure/member-usage.source";
import { InvitationMapper } from "./infrastructure/mappers/invitation.mapper";
import { MemberMapper } from "./infrastructure/mappers/member.mapper";
import { OrganizationMapper } from "./infrastructure/mappers/organization.mapper";
import { InvitationDoc, InvitationSchema } from "./infrastructure/schemas/invitation.schema";

import { Member, MemberSchema } from "./infrastructure/schemas/member.schema";
import { Organization, OrganizationSchema } from "./infrastructure/schemas/organization.schema";
import { OrganizationsController } from "./presentation/organizations.controller";
import { InstanceSettingsModule } from "../../instance-settings/instance-settings.module";
import { PolicyModule } from "../../policy/policy.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Organization.name, schema: OrganizationSchema },
      { name: Member.name, schema: MemberSchema },
      { name: InvitationDoc.name, schema: InvitationSchema },
    ]),
    forwardRef(() => AuthModule),
    forwardRef(() => UsersModule),
    EmailModule,
    InstanceSettingsModule,
    PolicyModule,
    DatabaseModule,
  ],
  controllers: [OrganizationsController],
  providers: [
    OrganizationMapper,
    MemberMapper,
    InvitationMapper,
    OrganizationsRepository,
    MembersRepository,
    InvitationsRepository,
    MemberUsageSource,
    PolicyInitializerService,
    OrganizationsService,
    MembersService,
    SessionsService,
  ],
  exports: [
    OrganizationsRepository,
    MembersRepository,
    InvitationsRepository,
    OrganizationsService,
    MembersService,
  ],
})
export class OrganizationsModule {}
