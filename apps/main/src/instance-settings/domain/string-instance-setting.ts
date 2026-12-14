import { ValueError } from "@open-dpp/exception";

export type StringInstanceSettingCreateProps = {
  value?: string | null;
  locked?: boolean;
};
export type StringInstanceSettingResponse = { value: string | null; locked?: boolean };

export class StringInstanceSetting {
  protected constructor(
    public readonly name: string,
    public readonly envName: string,
    /** The value in force: the environment variable's while it is set, else the stored one. */
    public readonly value: string | null,
    public readonly locked?: boolean,
    /** What the database holds. An environment variable overrides it and never replaces it. */
    public readonly storedValue: string | null = value,
  ) {}

  public withEnvOverrides(envValue: string | undefined): StringInstanceSetting {
    return new StringInstanceSetting(
      this.name,
      this.envName,
      envValue !== undefined ? envValue : this.storedValue,
      envValue === undefined ? undefined : true,
      this.storedValue,
    );
  }

  public update(newValue: string | null | undefined): StringInstanceSetting {
    if (this.locked && newValue !== undefined && newValue !== this.value) {
      throw new ValueError(`Cannot override ${this.name} when ${this.envName} is set`);
    }
    // While the environment variable sets the value, the stored one stays as it is
    if (this.locked || newValue === undefined) {
      return this;
    }
    return new StringInstanceSetting(this.name, this.envName, newValue, this.locked);
  }

  public toResponse(): StringInstanceSettingResponse {
    return { value: this.value, locked: this.locked };
  }
}
