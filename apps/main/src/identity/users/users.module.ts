import { forwardRef, Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { ThrottlerModule } from "@nestjs/throttler";
import { EmailModule } from "../../email/email.module";
import { AccountsModule } from "../accounts/accounts.module";
import { AuthModule } from "../auth/auth.module";
import { EmailChangeRequestsModule } from "../email-change-requests/email-change-requests.module";
import { OrganizationsModule } from "../organizations/organizations.module";
import { AccountDeletionService } from "./application/services/account-deletion.service";
import { UsersService } from "./application/services/users.service";
import { AccountErasureRepository } from "./infrastructure/adapters/account-erasure.repository";
import { UsersRepository } from "./infrastructure/adapters/users.repository";
import { UserMapper } from "./infrastructure/mappers/user.mapper";
import { User, UserSchema } from "./infrastructure/schemas/user.schema";
import { UsersController } from "./presentation/users.controller";

@Module({
  imports: [
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
    ThrottlerModule.forRoot([{ name: "default", ttl: 60_000, limit: 1000 }]),
    forwardRef(() => AuthModule),
    forwardRef(() => OrganizationsModule),
    AccountsModule,
    EmailChangeRequestsModule,
    EmailModule,
  ],
  controllers: [UsersController],
  providers: [
    UsersService,
    UserMapper,
    UsersRepository,
    AccountDeletionService,
    AccountErasureRepository,
  ],
  exports: [UsersService, UsersRepository],
})
export class UsersModule {}
