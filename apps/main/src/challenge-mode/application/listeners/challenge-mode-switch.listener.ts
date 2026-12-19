import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import {
  INSTANCE_SETTINGS_UPDATED_EVENT,
  InstanceSettingsUpdatedEvent,
} from "../../../instance-settings/domain/events/instance-settings-updated.event";
import { InstanceSettingsService } from "../../../instance-settings/application/services/instance-settings.service";
import { ChallengeSessionEndingService } from "../services/challenge-session-ending.service";

/**
 * Switching Challenge Mode off ends every running Challenge Session: when an admin switches it off,
 * and at bootstrap, because the env variable can switch it off across a restart.
 */
@Injectable()
export class ChallengeModeSwitchListener implements OnApplicationBootstrap {
  private readonly logger = new Logger(ChallengeModeSwitchListener.name);

  constructor(
    private readonly ending: ChallengeSessionEndingService,
    private readonly instanceSettingsService: InstanceSettingsService,
  ) {}

  @OnEvent(INSTANCE_SETTINGS_UPDATED_EVENT)
  async onSettingsUpdated(event: InstanceSettingsUpdatedEvent): Promise<void> {
    if (!event.challengeModeEnabled) {
      await this.endAllRunning();
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    try {
      const settings = await this.instanceSettingsService.getSettings();
      if (!settings.challengeModeEnabled.value) {
        await this.endAllRunning();
      }
    } catch (error) {
      this.logger.error("Could not check for Challenge Sessions to end at bootstrap", error);
    }
  }

  private async endAllRunning(): Promise<void> {
    try {
      const ended = await this.ending.endAllAsSwitchedOff();
      if (ended > 0) {
        this.logger.log(`Challenge Mode is off: ended or signed out ${ended} Challenge Session(s)`);
      }
    } catch (error) {
      this.logger.error("Could not end the running Challenge Sessions", error);
    }
  }
}
