import { forwardRef, Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { ThrottlerModule } from "@nestjs/throttler";
import { DatabaseModule } from "../../database/database.module";
import { EmailModule } from "../../email/email.module";
import { PolicyModule } from "../../policy/policy.module";
import { TraceabilityEventsModule } from "../../traceability-events/traceability-events.module";
import { AccountsModule } from "../accounts/accounts.module";
import { ApiKeysModule } from "../api-keys/api-keys.module";
import { AuthModule } from "../auth/auth.module";
import { EmailChangeRequestsModule } from "../email-change-requests/email-change-requests.module";
import { GuestAccessModule } from "../guest-access/guest-access.module";
import { OrganizationsModule } from "../organizations/organizations.module";
import { TourStatesModule } from "../tour-states/tour-states.module";
import { UserDeletionService } from "./application/services/user-deletion.service";
import { UsersService } from "./application/services/users.service";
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
    // the modules whose data the deletion of a User removes
    forwardRef(() => GuestAccessModule),
    forwardRef(() => ApiKeysModule),
    forwardRef(() => TraceabilityEventsModule),
    TourStatesModule,
    // the organizations the deleted User was a Member of get their usage recounted
    PolicyModule,
    DatabaseModule,
  ],
  controllers: [UsersController],
  providers: [UsersService, UserMapper, UsersRepository, UserDeletionService],
  exports: [UsersService, UsersRepository],
})
export class UsersModule {}
