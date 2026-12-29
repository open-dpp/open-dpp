import { forwardRef, Module } from "@nestjs/common";
import { EnvModule } from "@open-dpp/env";
import { EmailModule } from "../../email/email.module";
import { InstanceSettingsModule } from "../../instance-settings/instance-settings.module";
import { PolicyModule } from "../../policy/policy.module";
import { OrganizationsModule } from "../organizations/organizations.module";
import { OAuthProviderService } from "./application/services/oauth-provider.service";
import { SessionsService } from "./application/services/sessions.service";
import { SessionsRepository } from "./infrastructure/adapters/sessions.repository";
import { TrustedClientGrantsRepository } from "./infrastructure/adapters/trusted-client-grants.repository";
import { VerificationsRepository } from "./infrastructure/adapters/verifications.repository";
import { AUTH, AuthProvider } from "./auth.provider";
import { AuthController } from "./presentation/auth.controller";
import { OAuthProviderController } from "./presentation/oauth-provider.controller";

@Module({
  imports: [
    EnvModule.forRoot(),
    EmailModule,
    InstanceSettingsModule,
    // the better-auth hooks recount the Members of an Organization
    PolicyModule,
    forwardRef(() => OrganizationsModule),
  ],
  controllers: [AuthController, OAuthProviderController],
  providers: [
    AuthProvider,
    SessionsService,
    SessionsRepository,
    VerificationsRepository,
    TrustedClientGrantsRepository,
    OAuthProviderService,
  ],
  exports: [
    SessionsService,
    SessionsRepository,
    VerificationsRepository,
    TrustedClientGrantsRepository,
    AUTH,
    EnvModule,
  ],
})
export class AuthModule {}
