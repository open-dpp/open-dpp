import { Module } from "@nestjs/common";
import { EnvModule } from "@open-dpp/env";
import { PassportsModule } from "../passports/passports.module";
import { PermalinkModule } from "../permalink/permalink.module";
import { PolicyModule } from "../policy/policy.module";
import { UniqueProductIdentifierModule } from "../unique-product-identifier/unique.product.identifier.module";
import { AiConfigurationModule } from "./ai-configuration/ai-configuration.module";
import { ChatService } from "./chat.service";
import { AiService } from "./infrastructure/ai.service";

@Module({
  imports: [
    AiConfigurationModule,
    UniqueProductIdentifierModule,
    EnvModule,
    PolicyModule,
    PassportsModule,
    PermalinkModule,
  ],
  providers: [ChatService, AiService],
  exports: [AiService, ChatService],
})
export class AiModule {}
