import { ValueError } from "@open-dpp/exception";

export type InstanceSettingCreateProps<V> = {
  value?: V;
  locked?: boolean;
};
export type InstanceSettingResponse<V> = { value: V; locked?: boolean };

/**
 * One instance setting: the value in force, the stored one, and whether the env locks it. A lock carries the
 * reason a rejected update names, by default that the setting's env variable is set.
 */
export class InstanceSetting<V> {
  private constructor(
    public readonly name: string,
    public readonly envName: string,
    /** The value in force: the environment's while it locks the setting, else the stored one. */
    public readonly value: V,
    public readonly locked?: boolean,
    /** What the database holds. The environment overrides it and never replaces it. */
    public readonly storedValue: V = value,
    private readonly lockReason?: string,
  ) {}

  public static create<V>(
    name: string,
    envName: string,
    value: V,
    locked?: boolean,
  ): InstanceSetting<V> {
    return new InstanceSetting(name, envName, value, locked);
  }

  /** Forces and locks `envValue`; `undefined` (env variable unset) puts the stored value in force. */
  public withEnvOverride(envValue: V | undefined, lockReason?: string): InstanceSetting<V> {
    if (envValue === undefined) {
      return new InstanceSetting(this.name, this.envName, this.storedValue);
    }
    return new InstanceSetting(
      this.name,
      this.envName,
      envValue,
      true,
      this.storedValue,
      lockReason,
    );
  }

  /** Throws a ValueError naming the lock when `newValue` would change a locked setting. */
  public update(newValue: V | undefined): InstanceSetting<V> {
    if (this.locked && newValue !== undefined && newValue !== this.value) {
      const reason = this.lockReason ?? `${this.envName} is set`;
      throw new ValueError(`Cannot override ${this.name} when ${reason}`);
    }
    // While the environment sets the value, the stored one stays as it is
    if (this.locked || newValue === undefined) {
      return this;
    }
    return new InstanceSetting(this.name, this.envName, newValue);
  }

  public toResponse(): InstanceSettingResponse<V> {
    return { value: this.value, locked: this.locked };
  }
}
