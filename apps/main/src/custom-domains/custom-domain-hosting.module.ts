import { Module } from "@nestjs/common";
import { EnvModule } from "@open-dpp/env";
import { BrandingModule } from "../branding/branding.module";
import { PermalinkModule } from "../permalink/permalink.module";
import { CustomDomainsModule } from "./custom-domains.module";
import { CustomDomainOperatorController } from "./presentation/custom-domain-operator.controller";
import { CustomDomainController } from "./presentation/custom-domain.controller";
import { CustomDomainGate } from "./presentation/custom-domain.gate";

/** Setting up custom domains and serving passports on them. */
@Module({
  imports: [EnvModule, CustomDomainsModule, PermalinkModule, BrandingModule],
  controllers: [CustomDomainController, CustomDomainOperatorController],
  providers: [CustomDomainGate],
  exports: [CustomDomainGate],
})
export class CustomDomainHostingModule {}
