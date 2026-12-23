import type { DynamicModule } from "@nestjs/common";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { envSchema } from "./env";
import { EnvService } from "./env.service";

@Module({})
export class EnvModule {
  static forRoot(): DynamicModule {
    return {
      module: EnvModule,
      global: true,
      imports: [
        ConfigModule.forRoot({
          validationSchema: envSchema,
          expandVariables: true,
        }),
      ],
      providers: [EnvService],
      exports: [EnvService],
    };
  }
}
