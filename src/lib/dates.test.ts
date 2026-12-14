import { describe, expect, it } from "vitest";
import { daysAgoISO, greetingFor, hourInIndia, isoDateInIndia } from "./dates";

// 09:20 UTC is 14:50 in India: the afternoon the old server-clock greeting called "morning".
const afternoonIST = new Date("2026-12-14T09:20:00Z");
// 20:00 UTC on the 14th is already 01:30 on the 15th in India.
const pastMidnightIST = new Date("2026-12-14T20:00:00Z");

describe("India time", () => {
  it("reads the hour in India, not the server's zone", () => {
    expect(hourInIndia(afternoonIST)).toBe(14);
    expect(hourInIndia(pastMidnightIST)).toBe(1);
  });

  it("greets for the time of day in India", () => {
    expect(greetingFor(new Date("2026-12-14T02:00:00Z"))).toBe("Good morning"); // 07:30
    expect(greetingFor(afternoonIST)).toBe("Good afternoon"); // 14:50
    expect(greetingFor(new Date("2026-12-14T13:00:00Z"))).toBe("Good evening"); // 18:30
    expect(greetingFor(pastMidnightIST)).toBe("Up late"); // 01:30
  });

  it("dates things by India's calendar day", () => {
    expect(isoDateInIndia(pastMidnightIST)).toBe("2026-12-15");
    expect(daysAgoISO(0, pastMidnightIST)).toBe("2026-12-15");
    expect(daysAgoISO(15, pastMidnightIST)).toBe("2026-11-30");
  });
});
