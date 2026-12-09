import { forwardRef, Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AuthModule } from "../auth/auth.module";
import { ApiKeysService } from "./application/services/api-keys.service";
import { ApiKeysRepository } from "./infrastructure/api-keys.repository";
import { ApiKeyDoc, ApiKeySchema } from "./infrastructure/schemas/api-key.schema";
import { ApiKeysController } from "./presentation/api-keys.controller";

@Module({
  imports: [
    MongooseModule.forFeature([{ name: ApiKeyDoc.name, schema: ApiKeySchema }]),
    // UsersModule imports this module to delete the api keys of a User
    forwardRef(() => AuthModule),
  ],
  controllers: [ApiKeysController],
  providers: [ApiKeysService, ApiKeysRepository],
  exports: [ApiKeysRepository],
})
export class ApiKeysModule {}
