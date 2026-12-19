export const INSTANCE_SETTINGS_UPDATED_EVENT = "instance-settings.updated";

/** An instance admin changed the settings; it carries them as they now apply, env overrides included. */
export class InstanceSettingsUpdatedEvent {
  private constructor(public readonly challengeModeEnabled: boolean) {}

  static create(data: { challengeModeEnabled: boolean }): InstanceSettingsUpdatedEvent {
    return new InstanceSettingsUpdatedEvent(data.challengeModeEnabled);
  }
}
