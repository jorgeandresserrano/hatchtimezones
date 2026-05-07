import { Temporal } from "@js-temporal/polyfill";
import type { Office } from "../data/offices";
import { offices } from "../data/offices";

export const WORKDAY_START_MINUTES = 9 * 60;
export const WORKDAY_END_MINUTES = 17 * 60;

export interface MeetingInput {
  instant: Temporal.Instant;
  durationMinutes: number;
  officeIds: string[];
}

export interface MeetingResult {
  office: Office;
  localStart: Temporal.ZonedDateTime;
  localEnd: Temporal.ZonedDateTime;
  localDate: Temporal.PlainDate;
  isWeekday: boolean;
  isReasonable: boolean;
  reason: string;
  startMinutes: number;
  endMinutes: number;
}

export interface OfficeSnapshot {
  office: Office;
  localDateTime: Temporal.ZonedDateTime;
  isWeekday: boolean;
  isWorkingNow: boolean;
}

export function getUserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

export function localInputToInstant(date: string, time: string): Temporal.Instant {
  const localDate = new Date(`${date}T${time}`);

  if (Number.isNaN(localDate.getTime())) {
    throw new Error("Meeting date and time are invalid.");
  }

  return Temporal.Instant.fromEpochMilliseconds(localDate.getTime());
}

export function instantFromOfficeLocalTime(
  office: Office,
  date: string,
  time: string,
): Temporal.Instant {
  return Temporal.ZonedDateTime.from(`${date}T${time}[${office.timeZone}]`).toInstant();
}

export function evaluateMeeting(
  input: MeetingInput,
  officeList: Office[] = offices,
): MeetingResult[] {
  const officeById = new Map(officeList.map((office) => [office.id, office]));

  return input.officeIds
    .map((officeId) => officeById.get(officeId))
    .filter((office): office is Office => Boolean(office))
    .map((office) => evaluateOfficeMeeting(office, input.instant, input.durationMinutes));
}

export function evaluateOfficeMeeting(
  office: Office,
  instant: Temporal.Instant,
  durationMinutes: number,
): MeetingResult {
  const localStart = instant.toZonedDateTimeISO(office.timeZone);
  const localEnd = instant.add({ minutes: durationMinutes }).toZonedDateTimeISO(office.timeZone);
  const localDate = localStart.toPlainDate();
  const isWeekday = isBusinessWeekday(localStart);
  const startMinutes = minutesSinceMidnight(localStart);
  const endMinutes = minutesSinceMidnight(localEnd);
  const isSameLocalDate = Temporal.PlainDate.compare(localDate, localEnd.toPlainDate()) === 0;
  const isInsideWorkday =
    startMinutes >= WORKDAY_START_MINUTES && endMinutes <= WORKDAY_END_MINUTES;
  const isReasonable = isWeekday && isSameLocalDate && isInsideWorkday;

  return {
    office,
    localStart,
    localEnd,
    localDate,
    isWeekday,
    isReasonable,
    reason: meetingReason({
      isReasonable,
      isWeekday,
      isSameLocalDate,
      startMinutes,
      endMinutes,
    }),
    startMinutes,
    endMinutes: isSameLocalDate ? endMinutes : endMinutes + 24 * 60,
  };
}

export function getOfficeSnapshot(
  office: Office,
  instant: Temporal.Instant = Temporal.Now.instant(),
): OfficeSnapshot {
  const localDateTime = instant.toZonedDateTimeISO(office.timeZone);
  const minute = minutesSinceMidnight(localDateTime);

  return {
    office,
    localDateTime,
    isWeekday: isBusinessWeekday(localDateTime),
    isWorkingNow:
      isBusinessWeekday(localDateTime) &&
      minute >= WORKDAY_START_MINUTES &&
      minute < WORKDAY_END_MINUTES,
  };
}

export function formatClock(
  instant: Temporal.Instant,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = {},
): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    ...options,
  }).format(new Date(instant.epochMilliseconds));
}

export function formatDate(instant: Temporal.Instant, timeZone: string): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(instant.epochMilliseconds));
}

export function formatZonedRange(start: Temporal.ZonedDateTime, end: Temporal.ZonedDateTime): string {
  const startText = formatPlainTime(start);
  const endText = formatPlainTime(end);
  const zoneName = formatClock(start.toInstant(), start.timeZoneId, { timeZoneName: "short" })
    .split(" ")
    .at(-1);

  return `${startText} - ${endText}${zoneName ? ` ${zoneName}` : ""}`;
}

export function formatPlainDate(date: Temporal.PlainDate): string {
  return `${weekdayName(date.dayOfWeek)}, ${monthName(date.month)} ${date.day}`;
}

export function minutesSinceMidnight(value: Temporal.ZonedDateTime): number {
  return value.hour * 60 + value.minute + value.second / 60 + value.millisecond / 60000;
}

function isBusinessWeekday(value: Temporal.ZonedDateTime): boolean {
  return value.dayOfWeek >= 1 && value.dayOfWeek <= 5;
}

function meetingReason(input: {
  isReasonable: boolean;
  isWeekday: boolean;
  isSameLocalDate: boolean;
  startMinutes: number;
  endMinutes: number;
}): string {
  if (input.isReasonable) {
    return "Inside 9:00 AM - 5:00 PM";
  }

  if (!input.isWeekday) {
    return "Weekend locally";
  }

  if (!input.isSameLocalDate) {
    return "Crosses local day";
  }

  if (input.startMinutes < WORKDAY_START_MINUTES) {
    return "Starts before 9:00 AM";
  }

  if (input.endMinutes > WORKDAY_END_MINUTES) {
    return "Ends after 5:00 PM";
  }

  return "Outside local workday";
}

function formatPlainTime(value: Temporal.ZonedDateTime): string {
  const hour24 = value.hour;
  const suffix = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 || 12;
  const minute = String(value.minute).padStart(2, "0");

  return `${hour12}:${minute} ${suffix}`;
}

function weekdayName(day: number): string {
  return ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][
    day - 1
  ];
}

function monthName(month: number): string {
  return [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ][month - 1];
}
