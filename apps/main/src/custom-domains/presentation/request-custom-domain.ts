import type { ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import type { CustomDomain } from "../domain/custom-domain";
import { createParamDecorator } from "@nestjs/common";

const customDomains = new WeakMap<Request, CustomDomain>();

/** Remembers which custom domain the request came in on. Only the host gate decides that. */
export function setCustomDomainOf(request: Request, customDomain: CustomDomain): void {
  customDomains.set(request, customDomain);
}

export function customDomainOf(request: Request): CustomDomain | undefined {
  return customDomains.get(request);
}

/** The custom domain the request came in on, or undefined for a request to the instance itself. */
export const RequestCustomDomain: ReturnType<typeof createParamDecorator> = createParamDecorator(
  (_data: unknown, context: ExecutionContext): CustomDomain | undefined =>
    customDomainOf(context.switchToHttp().getRequest<Request>()),
);

/** The hostname in a `Host` header, without its port. */
export function hostnameOfHostHeader(host: string | undefined): string | undefined {
  try {
    return host ? new URL(`http://${host}`).hostname : undefined;
  } catch {
    return undefined;
  }
}
