import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@open-dpp/exception";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { InstanceSettings } from "./instance-settings";

describe("InstanceSettings", () => {
  describe("create", () => {
    it("should create with defaults", () => {
      const settings = InstanceSettings.create();
      expect(settings.signupEnabled.value).toBe(true);

      expect(settings.signupEnabled.locked).toBeUndefined();

      expect(settings.organizationCreationEnabled.value).toBe(true);
      expect(settings.organizationCreationEnabled.locked).toBeUndefined();
      expect(settings.id).toBeDefined();
    });

    it("should create with custom false", () => {
      const settings = InstanceSettings.create({
        signupEnabled: { value: false },
        organizationCreationEnabled: { value: false },
      });
      expect(settings.signupEnabled.value).toBeFalsy();
      expect(settings.organizationCreationEnabled.value).toBeFalsy();
    });

    it("should use default when signupEnabled is undefined", () => {
      const settings = InstanceSettings.create({
        signupEnabled: undefined,
        organizationCreationEnabled: undefined,
      });
      expect(settings.signupEnabled.value).toBeTruthy();
      expect(settings.organizationCreationEnabled.value).toBeTruthy();
    });

    it("should enable mail by default", () => {
      const settings = InstanceSettings.create();
      expect(settings.mailEnabled.value).toBe(true);
      expect(settings.mailEnabled.locked).toBeUndefined();
    });

    it("does not require a verified email for organization creation by default", () => {
      const settings = InstanceSettings.create();
      expect(settings.organizationCreationRequiresVerifiedEmail.value).toBe(false);
      expect(settings.organizationCreationRequiresVerifiedEmail.locked).toBeUndefined();
    });

    it("requires a verified email for organization creation when created with it", () => {
      const settings = InstanceSettings.create({
        organizationCreationRequiresVerifiedEmail: { value: true },
      });
      expect(settings.organizationCreationRequiresVerifiedEmail.value).toBe(true);
    });

    it("should expose permalinkBaseUrl defaulting to null", () => {
      const settings = InstanceSettings.create();
      expect(settings.permalinkBaseUrl.value).toBeNull();
      expect(settings.permalinkBaseUrl.locked).toBeUndefined();
    });
  });

  describe("loadFromDb", () => {
    it("should restore from DB props", () => {
      const settings = InstanceSettings.loadFromDb({
        id: "abc",
        signupEnabled: false,
        organizationCreationEnabled: false,
        organizationCreationRequiresVerifiedEmail: true,
        permalinkBaseUrl: null,
        mailEnabled: false,
      });
      expect(settings.id).toBe("abc");
      expect(settings.signupEnabled.value).toBeFalsy();
      expect(settings.organizationCreationEnabled.value).toBeFalsy();
      expect(settings.organizationCreationRequiresVerifiedEmail.value).toBe(true);
      expect(settings.permalinkBaseUrl.value).toBeNull();
      expect(settings.mailEnabled.value).toBe(false);
    });

    it("should default mailEnabled to true for documents written before the setting existed", () => {
      const settings = InstanceSettings.loadFromDb({
        id: "abc",
        signupEnabled: true,
        organizationCreationEnabled: true,
        permalinkBaseUrl: null,
      } as never);
      expect(settings.mailEnabled.value).toBe(true);
    });
  });

  describe("withEnvOverrides", () => {
    it("should apply enforced signupEnabled value", () => {
      const original = InstanceSettings.create({
        signupEnabled: { value: true },
        organizationCreationEnabled: { value: true },
      });
      const overridden = original.withEnvOverrides({
        signupEnabled: false,
        organizationCreationEnabled: false,
      });

      expect(overridden.signupEnabled.value).toBeFalsy();
      expect(overridden.signupEnabled.locked).toBeTruthy();

      expect(overridden.organizationCreationEnabled.value).toBeFalsy();
      expect(overridden.organizationCreationEnabled.locked).toBeTruthy();
    });

    it("should preserve signupEnabled when override is undefined", () => {
      const original = InstanceSettings.create({
        signupEnabled: { value: true },
        organizationCreationEnabled: { value: true },
      });
      const overridden = original.withEnvOverrides({
        signupEnabled: undefined,
        organizationCreationEnabled: undefined,
      });

      expect(overridden.signupEnabled.value).toBe(true);
      expect(overridden.signupEnabled.locked).toBeUndefined();
      expect(overridden.organizationCreationEnabled.value).toBe(true);
      expect(overridden.organizationCreationEnabled.locked).toBeUndefined();
    });

    it("should not mutate the original instance", () => {
      const original = InstanceSettings.create({
        signupEnabled: { value: true },
        organizationCreationEnabled: { value: true },
      });
      original.withEnvOverrides({
        signupEnabled: false,
        organizationCreationEnabled: false,
      });

      expect(original.signupEnabled.value).toBe(true);
      expect(original.signupEnabled.locked).toBeUndefined();
      expect(original.organizationCreationEnabled.value).toBe(true);
      expect(original.organizationCreationEnabled.locked).toBeUndefined();
    });

    it("should preserve the id", () => {
      const original = InstanceSettings.create();
      const overridden = original.withEnvOverrides({
        signupEnabled: false,
        organizationCreationEnabled: false,
      });

      expect(overridden.id).toBe(original.id);
    });

    it("should apply env override on permalinkBaseUrl and lock the setting", () => {
      const original = InstanceSettings.create();
      const overridden = original.withEnvOverrides({
        permalinkBaseUrl: "https://env.example.com/p",
      });

      expect(overridden.permalinkBaseUrl.value).toBe("https://env.example.com/p");
      expect(overridden.permalinkBaseUrl.locked).toBe(true);
    });

    it("should apply env override on mailEnabled and lock the setting", () => {
      const overridden = InstanceSettings.create().withEnvOverrides({ mailEnabled: false });

      expect(overridden.mailEnabled.value).toBe(false);
      expect(overridden.mailEnabled.locked).toBe(true);
    });

    it("should reject update when mailEnabled is locked", () => {
      const settings = InstanceSettings.create().withEnvOverrides({ mailEnabled: false });

      expect(() => settings.update({ mailEnabled: true })).toThrow(
        "Cannot override mailEnabled when OPEN_DPP_INSTANCE_MAIL_ENABLED is set",
      );
    });

    it("locks the verified email requirement to the value of its env variable", () => {
      const overridden = InstanceSettings.create().withEnvOverrides({
        organizationCreationRequiresVerifiedEmail: true,
      });

      expect(overridden.organizationCreationRequiresVerifiedEmail.value).toBe(true);
      expect(overridden.organizationCreationRequiresVerifiedEmail.locked).toBe(true);
    });

    it("keeps the stored verified email requirement unlocked without its env variable", () => {
      const overridden = InstanceSettings.create({
        organizationCreationRequiresVerifiedEmail: { value: true },
      }).withEnvOverrides({});

      expect(overridden.organizationCreationRequiresVerifiedEmail.value).toBe(true);
      expect(overridden.organizationCreationRequiresVerifiedEmail.locked).toBeUndefined();
    });

    it("rejects changing the verified email requirement while its env variable is set", () => {
      const settings = InstanceSettings.create().withEnvOverrides({
        organizationCreationRequiresVerifiedEmail: false,
      });

      expect(() => settings.update({ organizationCreationRequiresVerifiedEmail: true })).toThrow(
        "Cannot override organizationCreationRequiresVerifiedEmail when OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_REQUIRES_VERIFIED_EMAIL is set",
      );
    });

    it("should reject update when permalinkBaseUrl is locked", () => {
      const settings = InstanceSettings.create().withEnvOverrides({
        permalinkBaseUrl: "https://env.example.com/p",
      });

      expect(() => settings.update({ permalinkBaseUrl: "https://other.example.com/p" })).toThrow(
        "Cannot override permalinkBaseUrl when OPEN_DPP_PERMALINK_BASE_URL is set",
      );
    });
  });

  describe("withMailNotConfigured", () => {
    it("forces mail off and locks it, even over an env lock that says on", () => {
      const settings = InstanceSettings.create()
        .withEnvOverrides({ mailEnabled: true })
        .withMailNotConfigured();

      expect(settings.mailEnabled.value).toBe(false);
      expect(settings.mailEnabled.locked).toBe(true);
    });

    it("names the missing SMTP host when an update tries to turn mail on", () => {
      const settings = InstanceSettings.create().withMailNotConfigured();

      expect(() => settings.update({ mailEnabled: true })).toThrow(
        "Cannot override mailEnabled when OPEN_DPP_MAIL_HOST is not set",
      );
    });

    it("never replaces the stored value, even when an update repeats the forced one", () => {
      const settings = InstanceSettings.create()
        .withMailNotConfigured()
        .update({ mailEnabled: false, signupEnabled: false });

      expect(settings.toDatabase()).toMatchObject({ mailEnabled: true, signupEnabled: false });
      expect(settings.mailEnabled.toResponse()).toEqual({ value: false, locked: true });
    });

    it("leaves the other settings alone", () => {
      const original = InstanceSettings.create({ signupEnabled: { value: false } });
      const settings = original.withMailNotConfigured();

      expect(settings.id).toBe(original.id);
      expect(settings.signupEnabled.value).toBe(false);
      expect(original.mailEnabled.value).toBe(true);
    });
  });

  describe("update", () => {
    it("should return a new instance with updated value", () => {
      const original = InstanceSettings.create({
        signupEnabled: { value: true },
        organizationCreationEnabled: { value: true },
      });
      const updated = original.update({
        signupEnabled: false,
        organizationCreationEnabled: false,
      });

      expect(updated.signupEnabled.value).toBe(false);
      expect(original.signupEnabled.value).toBe(true);
      expect(updated.organizationCreationEnabled.value).toBe(false);
      expect(original.organizationCreationEnabled.value).toBe(true);
    });

    it("should keep current value when update prop is undefined", () => {
      const original = InstanceSettings.create({
        signupEnabled: { value: false },
        organizationCreationEnabled: { value: false },
      });
      const updated = original.update({});

      expect(updated.signupEnabled.value).toBeFalsy();
      expect(updated.organizationCreationEnabled.value).toBeFalsy();
    });

    it("should turn mail off", () => {
      const updated = InstanceSettings.create().update({ mailEnabled: false });
      expect(updated.mailEnabled.value).toBe(false);
    });

    it("turns the verified email requirement on and leaves the other settings alone", () => {
      const original = InstanceSettings.create({ signupEnabled: { value: false } });
      const updated = original.update({ organizationCreationRequiresVerifiedEmail: true });

      expect(updated.organizationCreationRequiresVerifiedEmail.value).toBe(true);
      expect(updated.signupEnabled.value).toBe(false);
      expect(updated.organizationCreationEnabled.value).toBe(true);
      expect(original.organizationCreationRequiresVerifiedEmail.value).toBe(false);
    });

    it("keeps the verified email requirement when an update does not mention it", () => {
      const original = InstanceSettings.create({
        organizationCreationRequiresVerifiedEmail: { value: true },
      });
      const updated = original.update({ signupEnabled: false });

      expect(updated.organizationCreationRequiresVerifiedEmail.value).toBe(true);
    });

    it("should update permalinkBaseUrl from null to a string", () => {
      const original = InstanceSettings.create();
      const updated = original.update({ permalinkBaseUrl: "https://acme.com/p" });

      expect(updated.permalinkBaseUrl.value).toBe("https://acme.com/p");
      expect(original.permalinkBaseUrl.value).toBeNull();
    });

    it("should clear permalinkBaseUrl when null is passed explicitly", () => {
      const original = InstanceSettings.create({
        permalinkBaseUrl: { value: "https://acme.com/p" },
      });
      const updated = original.update({ permalinkBaseUrl: null });

      expect(updated.permalinkBaseUrl.value).toBeNull();
    });
  });

  describe("toDatabase", () => {
    it("should exclude lockedFields", () => {
      const settings = InstanceSettings.create().withEnvOverrides({
        signupEnabled: true,
        organizationCreationEnabled: true,
      });
      const plain = settings.toDatabase();

      expect(plain).toEqual({
        id: settings.id,
        signupEnabled: settings.signupEnabled.value,
        organizationCreationEnabled: settings.organizationCreationEnabled.value,
        organizationCreationRequiresVerifiedEmail: false,
        permalinkBaseUrl: settings.permalinkBaseUrl.value,
        mailEnabled: settings.mailEnabled.value,
      });
    });

    it("stores the verified email requirement as a plain boolean", () => {
      const settings = InstanceSettings.create({
        organizationCreationRequiresVerifiedEmail: { value: true },
      });

      expect(settings.toDatabase().organizationCreationRequiresVerifiedEmail).toBe(true);
    });
  });

  describe("stored values under environment variables", () => {
    const stored = {
      signupEnabled: true,
      organizationCreationEnabled: true,
      organizationCreationRequiresVerifiedEmail: true,
      permalinkBaseUrl: "https://stored.example.com",
      mailEnabled: true,
    };
    const fromEnv = {
      signupEnabled: false,
      organizationCreationEnabled: false,
      organizationCreationRequiresVerifiedEmail: false,
      permalinkBaseUrl: "https://env.example.com",
      mailEnabled: false,
    };

    function storedSettings(): InstanceSettings {
      return InstanceSettings.loadFromDb({ id: "settings-1", ...stored });
    }

    it("keeps what the database holds while environment variables set every value", () => {
      const settings = storedSettings().withEnvOverrides(fromEnv);

      expect(settings.toDatabase()).toEqual({ id: "settings-1", ...stored });
      expect(settings.signupEnabled.value).toBe(false);
      expect(settings.organizationCreationEnabled.value).toBe(false);
      expect(settings.organizationCreationRequiresVerifiedEmail.value).toBe(false);
      expect(settings.permalinkBaseUrl.value).toBe("https://env.example.com");
    });

    it("keeps the stored value of an overridden setting when another setting is updated", () => {
      const settings = storedSettings()
        .withEnvOverrides({
          organizationCreationRequiresVerifiedEmail: false,
          permalinkBaseUrl: "https://env.example.com",
        })
        .update({ signupEnabled: false });

      expect(settings.toDatabase()).toEqual({ id: "settings-1", ...stored, signupEnabled: false });
      expect(settings.organizationCreationRequiresVerifiedEmail.toResponse()).toEqual({
        value: false,
        locked: true,
      });
      expect(settings.permalinkBaseUrl.toResponse()).toEqual({
        value: "https://env.example.com",
        locked: true,
      });
    });

    it("keeps the stored value when an update repeats the value its environment variable sets", () => {
      const settings = storedSettings().withEnvOverrides(fromEnv).update(fromEnv);

      expect(settings.toDatabase()).toEqual({ id: "settings-1", ...stored });
    });

    it("puts the stored values in force again once the environment variables are gone", () => {
      const settings = storedSettings().withEnvOverrides(fromEnv).withEnvOverrides({});

      expect(settings.toResponse()).toEqual({
        id: "settings-1",
        signupEnabled: { value: true, locked: undefined },
        organizationCreationEnabled: { value: true, locked: undefined },
        organizationCreationRequiresVerifiedEmail: { value: true, locked: undefined },
        permalinkBaseUrl: { value: "https://stored.example.com", locked: undefined },
        mailEnabled: { value: true, locked: undefined },
      });
    });
  });

  describe("toResponse", () => {
    it("should include lockedFields", () => {
      const settings = InstanceSettings.create().withEnvOverrides({
        signupEnabled: true,
        organizationCreationEnabled: true,
      });
      const response = settings.toResponse();

      expect(response).toEqual({
        id: settings.id,
        signupEnabled: settings.signupEnabled.toResponse(),
        organizationCreationEnabled: settings.organizationCreationEnabled.toResponse(),
        organizationCreationRequiresVerifiedEmail: { value: false, locked: undefined },
        permalinkBaseUrl: settings.permalinkBaseUrl.toResponse(),
        mailEnabled: settings.mailEnabled.toResponse(),
      });
    });

    it("reports the verified email requirement with its lock", () => {
      const settings = InstanceSettings.create().withEnvOverrides({
        organizationCreationRequiresVerifiedEmail: true,
      });

      expect(settings.toResponse().organizationCreationRequiresVerifiedEmail).toEqual({
        value: true,
        locked: true,
      });
    });
  });

  describe("assertMayCreateOrganization", () => {
    const CREATION_DISABLED = "Organization creation is not enabled for this instance.";
    const VERIFY_EMAIL_FIRST =
      "You must verify your email address before you can create an organization.";

    function settingsWith(creationEnabled: boolean, requiresVerifiedEmail: boolean) {
      return InstanceSettings.create({
        organizationCreationEnabled: { value: creationEnabled },
        organizationCreationRequiresVerifiedEmail: { value: requiresVerifiedEmail },
      });
    }

    it("lets an admin create an organization while creation is disabled and the email is not verified", () => {
      expect(() =>
        settingsWith(false, true).assertMayCreateOrganization(UserRole.ADMIN, false),
      ).not.toThrow();
    });

    it("refuses a user while organization creation is disabled", () => {
      expect(() =>
        settingsWith(false, false).assertMayCreateOrganization(UserRole.USER, true),
      ).toThrow(new ForbiddenError(CREATION_DISABLED));
    });

    it("refuses a verified user while creation is disabled, before asking for a verification", () => {
      expect(() =>
        settingsWith(false, true).assertMayCreateOrganization(UserRole.USER, false),
      ).toThrow(new ForbiddenError(CREATION_DISABLED));
    });

    it("lets a user with an unverified email create an organization while it is not required", () => {
      expect(() =>
        settingsWith(true, false).assertMayCreateOrganization(UserRole.USER, false),
      ).not.toThrow();
    });

    it("refuses a user with an unverified email while a verified email is required", () => {
      expect(() =>
        settingsWith(true, true).assertMayCreateOrganization(UserRole.USER, false),
      ).toThrow(new ForbiddenError(VERIFY_EMAIL_FIRST));
    });

    it("lets a user with a verified email create an organization while it is required", () => {
      expect(() =>
        settingsWith(true, true).assertMayCreateOrganization(UserRole.USER, true),
      ).not.toThrow();
    });

    it("decides by the value an environment variable sets, not by the stored one", () => {
      const settings = settingsWith(true, false).withEnvOverrides({
        organizationCreationRequiresVerifiedEmail: true,
      });

      expect(() => settings.assertMayCreateOrganization(UserRole.USER, false)).toThrow(
        new ForbiddenError(VERIFY_EMAIL_FIRST),
      );
    });
  });
});
