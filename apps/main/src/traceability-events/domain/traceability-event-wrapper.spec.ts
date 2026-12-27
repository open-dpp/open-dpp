import { describe, expect, it } from "vitest";
import { TraceabilityEventType } from "./traceability-event-type.enum";
import { TraceabilityEventWrapper } from "./traceability-event-wrapper";

describe("TraceabilityEventWrapper.withoutIp", () => {
  const event = TraceabilityEventWrapper.loadFromDb({
    _id: "event-1",
    createdAt: new Date("2023-01-01"),
    updatedAt: new Date("2023-01-02"),
    ip: "203.0.113.7",
    userId: "user-1",
    itemId: "item-1",
    chargeId: "charge-1",
    organizationId: "organization-1",
    geolocation: { latitude: "52.5200", longitude: "13.4050" },
    type: TraceabilityEventType.OPENEPCIS,
    data: { type: TraceabilityEventType.OPENEPCIS },
  });

  it("returns the event without its ip and with everything else as it was", () => {
    const withoutIp = event.withoutIp();

    expect(withoutIp).toBeInstanceOf(TraceabilityEventWrapper);
    expect(withoutIp).toEqual({ ...event, ip: null });
  });

  it("leaves the event it was called on as it is", () => {
    event.withoutIp();

    expect(event.ip).toBe("203.0.113.7");
  });
});
