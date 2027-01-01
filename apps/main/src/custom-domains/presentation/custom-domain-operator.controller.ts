import type { CustomDomainListDto } from "@open-dpp/dto";
import { createHash, timingSafeEqual } from "node:crypto";
import {
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Query,
  UnauthorizedException,
} from "@nestjs/common";
import { CustomDomainListDtoSchema } from "@open-dpp/dto";
import { EnvService } from "@open-dpp/env";
import { NotFoundError } from "@open-dpp/exception";
import { AllowAnonymous } from "../../identity/auth/presentation/decorators/allow-anonymous.decorator";
import { UserHasRole } from "../../identity/auth/presentation/decorators/user-has-role.decorator";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { CustomDomainService } from "../application/services/custom-domain.service";

/**
 * All custom domains of the instance, for whoever runs it. A reverse proxy that gets certificates
 * on demand asks `check` before it does; one that is configured from a list reads the list.
 */
@Controller("/custom-domains")
export class CustomDomainOperatorController {
  constructor(
    private readonly customDomainService: CustomDomainService,
    private readonly envService: EnvService,
  ) {}

  @AllowAnonymous()
  @Get("/check")
  @HttpCode(HttpStatus.OK)
  async check(@Query("domain") hostname: unknown): Promise<void> {
    const allowed =
      typeof hostname === "string" && (await this.customDomainService.mayHaveCertificate(hostname));
    if (!allowed) {
      throw new NotFoundError("Not a custom domain that points to this instance");
    }
  }

  // A machine reads it, so it has a token of its own instead of a session
  @AllowAnonymous()
  @Get()
  async list(
    @Headers("authorization") authorization: string | undefined,
  ): Promise<CustomDomainListDto> {
    this.assertListToken(authorization);
    const domains = await this.customDomainService.listWithCertificate();
    return CustomDomainListDtoSchema.parse({
      inputs: domains.map(({ id, hostname }) => ({ id, hostname })),
    });
  }

  @UserHasRole([UserRole.ADMIN])
  @Delete("/:hostname")
  @HttpCode(HttpStatus.NO_CONTENT)
  async release(@Param("hostname") hostname: string): Promise<void> {
    await this.customDomainService.releaseByHostname(hostname);
  }

  private assertListToken(authorization: string | undefined): void {
    const token = this.envService.get("OPEN_DPP_CUSTOM_DOMAINS_LIST_TOKEN");
    if (!token) {
      throw new NotFoundError(
        "The list of custom domains needs OPEN_DPP_CUSTOM_DOMAINS_LIST_TOKEN",
      );
    }
    if (!authorization || !isSameSecret(authorization, `Bearer ${token}`)) {
      throw new UnauthorizedException();
    }
  }
}

/** Compares the hashes, which have the same length and tell nothing about the secret. */
function isSameSecret(presented: string, expected: string): boolean {
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(presented), hash(expected));
}
