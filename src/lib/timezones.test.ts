import { Temporal } from "@js-temporal/polyfill";
import { describe, expect, it } from "vitest";
import { offices } from "../data/offices";
import {
  evaluateMeeting,
  evaluateOfficeMeeting,
  instantFromOfficeLocalTime,
} from "./timezones";

function office(id: string) {
  const foundOffice = offices.find((entry) => entry.id === id);

  if (!foundOffice) {
    throw new Error(`Office ${id} was not found.`);
  }

  return foundOffice;
}

describe("office timezone conversion", () => {
  it("keeps Arizona on non-DST Mountain time while Denver observes daylight time", () => {
    const instant = Temporal.Instant.from("2026-07-15T16:00:00Z");

    expect(instant.toZonedDateTimeISO(office("us-tucson").timeZone).hour).toBe(9);
    expect(instant.toZonedDateTimeISO(office("us-denver").timeZone).hour).toBe(10);
  });

  it("supports Newfoundland half-hour offsets", () => {
    const instant = Temporal.Instant.from("2026-01-15T14:30:00Z");
    const stJohns = instant.toZonedDateTimeISO(office("ca-st-johns").timeZone);

    expect(stJohns.hour).toBe(11);
    expect(stJohns.minute).toBe(0);
  });

  it("supports Adelaide half-hour offsets", () => {
    const instant = Temporal.Instant.from("2026-01-15T00:00:00Z");
    const adelaide = instant.toZonedDateTimeISO(office("au-adelaide").timeZone);

    expect(adelaide.hour).toBe(10);
    expect(adelaide.minute).toBe(30);
  });

  it("handles India half-hour offsets", () => {
    const instant = Temporal.Instant.from("2026-05-15T03:30:00Z");
    const gurugram = instant.toZonedDateTimeISO(office("in-gurugram").timeZone);

    expect(gurugram.hour).toBe(9);
    expect(gurugram.minute).toBe(0);
  });

  it("shows Australia and the Americas can be on different local dates", () => {
    const instant = Temporal.Instant.from("2026-05-15T23:30:00Z");
    const losAngeles = instant.toZonedDateTimeISO(office("us-los-angeles").timeZone);
    const sydney = instant.toZonedDateTimeISO(office("au-sydney").timeZone);

    expect(losAngeles.day).toBe(15);
    expect(sydney.day).toBe(16);
  });
});

describe("meeting reasonability", () => {
  it("allows a meeting that starts exactly at 9:00 AM local time", () => {
    const mississauga = office("ca-mississauga");
    const instant = instantFromOfficeLocalTime(mississauga, "2026-05-13", "09:00");

    expect(evaluateOfficeMeeting(mississauga, instant, 30).isReasonable).toBe(true);
  });

  it("allows a meeting that ends exactly at 5:00 PM local time", () => {
    const mississauga = office("ca-mississauga");
    const instant = instantFromOfficeLocalTime(mississauga, "2026-05-13", "16:30");

    expect(evaluateOfficeMeeting(mississauga, instant, 30).isReasonable).toBe(true);
  });

  it("rejects meetings before 9:00 AM local time", () => {
    const mississauga = office("ca-mississauga");
    const instant = instantFromOfficeLocalTime(mississauga, "2026-05-13", "08:59");
    const result = evaluateOfficeMeeting(mississauga, instant, 30);

    expect(result.isReasonable).toBe(false);
    expect(result.reason).toBe("Starts before 9:00 AM");
  });

  it("rejects meetings ending after 5:00 PM local time", () => {
    const mississauga = office("ca-mississauga");
    const instant = instantFromOfficeLocalTime(mississauga, "2026-05-13", "16:45");
    const result = evaluateOfficeMeeting(mississauga, instant, 30);

    expect(result.isReasonable).toBe(false);
    expect(result.reason).toBe("Ends after 5:00 PM");
  });

  it("rejects weekend meetings", () => {
    const mississauga = office("ca-mississauga");
    const instant = instantFromOfficeLocalTime(mississauga, "2026-05-16", "10:00");
    const result = evaluateOfficeMeeting(mississauga, instant, 30);

    expect(result.isReasonable).toBe(false);
    expect(result.reason).toBe("Weekend locally");
  });

  it("evaluates mixed selected offices independently", () => {
    const mississauga = office("ca-mississauga");
    const instant = instantFromOfficeLocalTime(mississauga, "2026-05-13", "09:00");
    const results = evaluateMeeting({
      instant,
      durationMinutes: 60,
      officeIds: ["ca-mississauga", "gb-london", "au-brisbane"],
    });

    expect(results).toHaveLength(3);
    expect(results.find((result) => result.office.id === "ca-mississauga")?.isReasonable).toBe(
      true,
    );
    expect(results.find((result) => result.office.id === "gb-london")?.isReasonable).toBe(true);
    expect(results.find((result) => result.office.id === "au-brisbane")?.isReasonable).toBe(
      false,
    );
  });
});
