import { ValueError } from "@open-dpp/exception";

export type BooleanInstanceSettingCreateProps = {
  value?: boolean;
  locked?: boolean;
};
export type BooleanInstanceSettingResponse = { value: boolean; locked?: boolean };

export class BooleanInstanceSetting {
  protected constructor(
    public readonly name: string,
    public readonly envName: string,
    /** The value in force: the environment variable's while it is set, else the stored one. */
    public readonly value: boolean,
    public readonly locked?: boolean,
    /** What the database holds. An environment variable overrides it and never replaces it. */
    public readonly storedValue: boolean = value,
  ) {}

  public withEnvOverrides(envValue: boolean | undefined): BooleanInstanceSetting {
    return new BooleanInstanceSetting(
      this.name,
      this.envName,
      envValue !== undefined ? envValue : this.storedValue,
      envValue === undefined ? undefined : true,
      this.storedValue,
    );
  }

  public update(newValue: boolean | undefined): BooleanInstanceSetting {
    if (this.locked && newValue !== undefined && newValue !== this.value) {
      throw new ValueError(`Cannot override ${this.name} when ${this.envName} is set`);
    }
    // While the environment variable sets the value, the stored one stays as it is
    if (this.locked || newValue === undefined) {
      return this;
    }
    return new BooleanInstanceSetting(this.name, this.envName, newValue, this.locked);
  }

  public toResponse(): BooleanInstanceSettingResponse {
    return { value: this.value, locked: this.locked };
  }
}
