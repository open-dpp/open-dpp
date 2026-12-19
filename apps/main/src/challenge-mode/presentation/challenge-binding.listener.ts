import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import {
  ORGANIZATION_CREATED_EVENT,
  OrganizationCreatedEvent,
} from "../../identity/organizations/domain/events/organization-created.event";
import {
  USER_SIGNED_UP_EVENT,
  UserSignedUpEvent,
} from "../../identity/users/domain/events/user-signed-up.event";
import { ChallengeBindingService } from "../application/services/challenge-binding.service";
import { challengeCookieTokenOf } from "./challenge-cookie";

/**
 * Hears of a sign-up and of a new Organization. Of the sign-up request's cookies it reads only the
 * Challenge cookie. The binding never throws.
 */
@Injectable()
export class ChallengeBindingListener {
  constructor(private readonly binding: ChallengeBindingService) {}

  @OnEvent(USER_SIGNED_UP_EVENT)
  async onUserSignedUp(event: UserSignedUpEvent): Promise<void> {
    await this.binding.bindSignedUpUser(event.userId, challengeCookieTokenOf(event.cookieHeader));
  }

  @OnEvent(ORGANIZATION_CREATED_EVENT)
  async onOrganizationCreated(event: OrganizationCreatedEvent): Promise<void> {
    await this.binding.bindCreatedOrganization(event.organizationId);
  }
}
