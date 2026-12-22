import { describe, expect, it } from "vitest";
import { DppApiClient } from "./dpp-api-client";
import { UniqueProductIdentifiersNamespace } from "./unique-product-identifiers/unique-product-identifiers.namespace";
import { PermalinksNamespace } from "./permalinks/permalinks.namespace";
import { PoliciesNamespace } from "./policy/policies.namespace";
import { CustomDomainNamespace } from "./custom-domain/custom-domain.namespace";
import { GuestAccessNamespace } from "./guest-access/guest-access.namespace";
import { OAuthProviderNamespace } from "./oauth-provider/oauth-provider.namespace";

import {
  UniqueProductIdentifiersNamespace as UpiNsFromIndex,
  PermalinksNamespace as PermalinksNsFromIndex,
  GuestAccessNamespace as GuestAccessNsFromIndex,
} from "../index";

import type {
  UniqueProductIdentifierListDto,
  UniqueProductIdentifierListItemDto,
  CreateGs1UniqueProductIdentifierRequest,
  UpdateGs1UniqueProductIdentifierRequest,
  PermalinkCreateRequest,
  PermalinkUpdateRequest,
} from "../index";

declare const _typePin: [
  UniqueProductIdentifierListDto,
  UniqueProductIdentifierListItemDto,
  CreateGs1UniqueProductIdentifierRequest,
  UpdateGs1UniqueProductIdentifierRequest,
  PermalinkCreateRequest,
  PermalinkUpdateRequest,
];

describe("DppApiClient", () => {
  describe("namespace registration", () => {
    it("client.uniqueProductIdentifiers is an instance of UniqueProductIdentifiersNamespace", () => {
      const client = new DppApiClient({});
      expect(client.uniqueProductIdentifiers).toBeInstanceOf(UniqueProductIdentifiersNamespace);
    });

    it("client.permalinks is an instance of PermalinksNamespace", () => {
      const client = new DppApiClient({});
      expect(client.permalinks).toBeInstanceOf(PermalinksNamespace);
    });

    it("client.policies is an instance of PoliciesNamespace", () => {
      const client = new DppApiClient({});
      expect(client.policies).toBeInstanceOf(PoliciesNamespace);
    });

    it("client.guestAccess is an instance of GuestAccessNamespace", () => {
      const client = new DppApiClient({});
      expect(client.guestAccess).toBeInstanceOf(GuestAccessNamespace);
    });

    it("client.customDomain is an instance of CustomDomainNamespace", () => {
      const client = new DppApiClient({});
      expect(client.customDomain).toBeInstanceOf(CustomDomainNamespace);
    });

    it("client.oauthProvider is an instance of OAuthProviderNamespace", () => {
      const client = new DppApiClient({});
      expect(client.oauthProvider).toBeInstanceOf(OAuthProviderNamespace);
    });

    it("setActiveOrganizationId re-creates namespaces correctly", () => {
      const client = new DppApiClient({});
      client.setActiveOrganizationId("org-1");
      expect(client.uniqueProductIdentifiers).toBeInstanceOf(UniqueProductIdentifiersNamespace);
      expect(client.permalinks).toBeInstanceOf(PermalinksNamespace);
    });
  });

  describe("index re-exports", () => {
    it("UniqueProductIdentifiersNamespace is re-exported from the package index", () => {
      expect(UpiNsFromIndex).toBeDefined();
      expect(UpiNsFromIndex).toBe(UniqueProductIdentifiersNamespace);
    });

    it("GuestAccessNamespace is re-exported from the package index", () => {
      expect(GuestAccessNsFromIndex).toBe(GuestAccessNamespace);
    });

    it("PermalinksNamespace is re-exported from the package index", () => {
      expect(PermalinksNsFromIndex).toBeDefined();
      expect(PermalinksNsFromIndex).toBe(PermalinksNamespace);
    });
  });
});
