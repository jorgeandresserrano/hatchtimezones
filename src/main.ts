import { Temporal } from "@js-temporal/polyfill";
import "./styles.css";
import { officeCountries, officeRegionOrder, offices, sourceUrls } from "./data/offices";
import type { Office, OfficeRegion } from "./data/offices";
import {
  evaluateMeeting,
  formatClock,
  formatDate,
  formatPlainDate,
  formatZonedRange,
  getOfficeSnapshot,
  getUserTimeZone,
  localInputToInstant,
} from "./lib/timezones";

const STORAGE_KEY = "hatch-timezones:selected-offices";
const appRoot = document.querySelector<HTMLDivElement>("#app");
const initialMeetingDate = getDefaultMeetingDate();

interface AppState {
  selectedOfficeIds: string[];
  search: string;
  region: "all" | OfficeRegion;
  country: "all" | string;
  meetingDate: string;
  meetingTime: string;
  durationMinutes: number;
  now: Temporal.Instant;
}

const state: AppState = {
  selectedOfficeIds: loadSelectedOfficeIds(),
  search: "",
  region: "all",
  country: "all",
  meetingDate: dateInputValue(initialMeetingDate),
  meetingTime: timeInputValue(initialMeetingDate),
  durationMinutes: 60,
  now: Temporal.Now.instant(),
};

if (!appRoot) {
  throw new Error("App root was not found.");
}

const app = appRoot;

render();

window.setInterval(() => {
  state.now = Temporal.Now.instant();
  refreshLiveTimes();
}, 1_000);

function render(focusId?: string): void {
  const filteredOffices = getFilteredOffices();
  const selectedSet = new Set(state.selectedOfficeIds);
  const selectedOffices = offices.filter((office) => selectedSet.has(office.id));
  const meetingInstant = getMeetingInstant();
  const meetingResults = meetingInstant
    ? evaluateMeeting({
        instant: meetingInstant,
        durationMinutes: state.durationMinutes,
        officeIds: state.selectedOfficeIds,
      })
    : [];
  const reasonableCount = meetingResults.filter((result) => result.isReasonable).length;
  const currentSnapshots = offices.map((office) => getOfficeSnapshot(office, state.now));
  const workingNowCount = currentSnapshots.filter((snapshot) => snapshot.isWorkingNow).length;

  app.innerHTML = `
    <main class="shell">
      <header class="topbar">
        <div>
          <p class="eyebrow">Hatch scheduling</p>
          <h1>Office timezones</h1>
        </div>
        <div class="topbar__meta">
          <span>${offices.length} offices</span>
          <span>Local planner: ${escapeHtml(getUserTimeZone())}</span>
        </div>
      </header>

      <section class="summary" aria-label="Current status">
        <div class="summary__item">
          <span class="summary__label">Working now</span>
          <strong data-summary-working>${workingNowCount}</strong>
          <span>of ${offices.length} offices</span>
        </div>
        <div class="summary__item">
          <span class="summary__label">Selected invitees</span>
          <strong>${selectedOffices.length}</strong>
          <span>${selectedOffices.length === 1 ? "office" : "offices"}</span>
        </div>
        <div class="summary__item">
          <span class="summary__label">Meeting fit</span>
          <strong>${selectedOffices.length === 0 ? "--" : reasonableCount}</strong>
          <span>${selectedOffices.length === 0 ? "select offices" : `of ${selectedOffices.length} reasonable`}</span>
        </div>
        <div class="summary__item">
          <span class="summary__label">Rule</span>
          <strong>9-5</strong>
          <span>weekday local time</span>
        </div>
      </section>

      <section class="planner" aria-labelledby="planner-heading">
        <div class="section-heading">
          <div>
            <h2 id="planner-heading">Meeting checker</h2>
            <p>Pick a meeting time in your local timezone, then select invitee offices below.</p>
          </div>
          <div class="planner__actions">
            <button class="button" type="button" id="select-filtered">Select visible</button>
            <button class="button button--ghost" type="button" id="clear-selected">Clear selected</button>
          </div>
        </div>

        <div class="meeting-form" aria-label="Meeting inputs">
          <label>
            <span>Date</span>
            <input id="meeting-date" type="date" value="${escapeHtml(state.meetingDate)}" />
          </label>
          <label>
            <span>Start time</span>
            <input id="meeting-time" type="time" value="${escapeHtml(state.meetingTime)}" />
          </label>
          <label>
            <span>Duration</span>
            <select id="meeting-duration">
              ${durationOptions(state.durationMinutes)}
            </select>
          </label>
        </div>

        <div class="results" aria-live="polite">
          ${renderMeetingResults(selectedOffices, meetingResults)}
        </div>
      </section>

      <section class="directory" aria-labelledby="directory-heading">
        <div class="section-heading">
          <div>
            <h2 id="directory-heading">Office directory</h2>
            <p>Search by city, country, region, timezone, or address note.</p>
          </div>
          <span class="muted">${filteredOffices.length} visible</span>
        </div>

        <div class="filters" aria-label="Office filters">
          <label class="search-field">
            <span>Search offices</span>
            <input
              id="office-search"
              type="search"
              autocomplete="off"
              placeholder="City, country, timezone..."
              value="${escapeHtml(state.search)}"
            />
          </label>
          <label>
            <span>Region</span>
            <select id="region-filter">
              <option value="all">All regions</option>
              ${officeRegionOrder
                .map(
                  (region) =>
                    `<option value="${escapeHtml(region)}" ${state.region === region ? "selected" : ""}>${escapeHtml(region)}</option>`,
                )
                .join("")}
            </select>
          </label>
          <label>
            <span>Country</span>
            <select id="country-filter">
              <option value="all">All countries</option>
              ${officeCountries
                .map(
                  (country) =>
                    `<option value="${escapeHtml(country)}" ${state.country === country ? "selected" : ""}>${escapeHtml(country)}</option>`,
                )
                .join("")}
            </select>
          </label>
          <button class="button button--ghost" type="button" id="clear-filters">Clear filters</button>
        </div>

        <div class="office-list" role="list">
          ${filteredOffices.map((office) => renderOfficeRow(office, selectedSet)).join("")}
        </div>
      </section>

      <footer class="footer">
        <span>Office list sourced from Hatch.com office location pages.</span>
        <a href="${sourceUrls.canada.replace("/Canada", "")}" target="_blank" rel="noreferrer">Open Hatch office locations</a>
      </footer>
    </main>
  `;

  bindEvents();

  if (focusId) {
    const focusTarget = document.getElementById(focusId) as HTMLInputElement | HTMLSelectElement | null;
    focusTarget?.focus();

    if (focusTarget instanceof HTMLInputElement && supportsTextSelection(focusTarget)) {
      const valueLength = focusTarget.value.length;
      focusTarget.setSelectionRange(valueLength, valueLength);
    }
  }
}

function renderOfficeRow(office: Office, selectedSet: Set<string>): string {
  const snapshot = getOfficeSnapshot(office, state.now);
  const selected = selectedSet.has(office.id);
  const selectedClass = selected ? " office-row--selected" : "";
  const statusClass = snapshot.isWorkingNow ? "status--good" : "status--quiet";

  return `
    <label class="office-row${selectedClass}" role="listitem">
      <input
        type="checkbox"
        data-office-select
        value="${escapeHtml(office.id)}"
        ${selected ? "checked" : ""}
      />
      <span class="office-row__identity">
        <strong>${escapeHtml(office.city)}</strong>
        <span>${escapeHtml([office.subdivision, office.country].filter(Boolean).join(", "))}</span>
        ${office.note ? `<small>${escapeHtml(office.note)}</small>` : ""}
      </span>
      <span class="office-row__region">${escapeHtml(office.region)}</span>
      <span class="office-row__time">
        <strong data-office-clock="${escapeHtml(office.id)}">${escapeHtml(formatClock(state.now, office.timeZone))}</strong>
        <span data-office-date="${escapeHtml(office.id)}">${escapeHtml(formatDate(state.now, office.timeZone))}</span>
      </span>
      <span class="office-row__zone">${escapeHtml(office.timeZone)}</span>
      <span class="status ${statusClass}" data-office-status="${escapeHtml(office.id)}">
        ${snapshot.isWorkingNow ? "Working" : "Outside hours"}
      </span>
      <a class="source-link" href="${escapeHtml(office.sourceUrl)}" target="_blank" rel="noreferrer">Source</a>
    </label>
  `;
}

function renderMeetingResults(
  selectedOffices: Office[],
  meetingResults: ReturnType<typeof evaluateMeeting>,
): string {
  if (selectedOffices.length === 0) {
    return `
      <div class="empty-state">
        <strong>No invitee offices selected</strong>
        <span>Select offices from the directory to compare local meeting times.</span>
      </div>
    `;
  }

  return `
    <div class="result-list">
      ${meetingResults
        .map((result) => {
          const statusClass = result.isReasonable ? "status--good" : "status--bad";
          const timeline = timelineStyle(result.startMinutes, result.endMinutes);

          return `
            <article class="result-row">
              <div class="result-row__city">
                <strong>${escapeHtml(result.office.city)}</strong>
                <span>${escapeHtml(result.office.country)}</span>
              </div>
              <div class="result-row__local">
                <strong>${escapeHtml(formatZonedRange(result.localStart, result.localEnd))}</strong>
                <span>${escapeHtml(formatPlainDate(result.localDate))}</span>
              </div>
              <div class="timeline" aria-hidden="true">
                <span class="timeline__workday"></span>
                <span class="timeline__meeting ${result.isReasonable ? "timeline__meeting--good" : "timeline__meeting--bad"}" style="${timeline}"></span>
              </div>
              <span class="status ${statusClass}">${escapeHtml(result.reason)}</span>
            </article>
          `;
        })
        .join("")}
    </div>
  `;
}

function bindEvents(): void {
  document.getElementById("office-search")?.addEventListener("input", (event) => {
    state.search = (event.target as HTMLInputElement).value;
    render("office-search");
  });

  document.getElementById("region-filter")?.addEventListener("change", (event) => {
    state.region = (event.target as HTMLSelectElement).value as AppState["region"];
    render("region-filter");
  });

  document.getElementById("country-filter")?.addEventListener("change", (event) => {
    state.country = (event.target as HTMLSelectElement).value;
    render("country-filter");
  });

  document.getElementById("meeting-date")?.addEventListener("change", (event) => {
    state.meetingDate = (event.target as HTMLInputElement).value;
    render("meeting-date");
  });

  document.getElementById("meeting-time")?.addEventListener("change", (event) => {
    state.meetingTime = (event.target as HTMLInputElement).value;
    render("meeting-time");
  });

  document.getElementById("meeting-duration")?.addEventListener("change", (event) => {
    state.durationMinutes = Number((event.target as HTMLSelectElement).value);
    render("meeting-duration");
  });

  document.getElementById("clear-filters")?.addEventListener("click", () => {
    state.search = "";
    state.region = "all";
    state.country = "all";
    render();
  });

  document.getElementById("clear-selected")?.addEventListener("click", () => {
    state.selectedOfficeIds = [];
    saveSelectedOfficeIds();
    render();
  });

  document.getElementById("select-filtered")?.addEventListener("click", () => {
    const selected = new Set(state.selectedOfficeIds);
    getFilteredOffices().forEach((office) => selected.add(office.id));
    state.selectedOfficeIds = offices.filter((office) => selected.has(office.id)).map((office) => office.id);
    saveSelectedOfficeIds();
    render();
  });

  document.querySelectorAll<HTMLInputElement>("[data-office-select]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const selected = new Set(state.selectedOfficeIds);

      if (checkbox.checked) {
        selected.add(checkbox.value);
      } else {
        selected.delete(checkbox.value);
      }

      state.selectedOfficeIds = offices.filter((office) => selected.has(office.id)).map((office) => office.id);
      saveSelectedOfficeIds();
      render();
    });
  });
}

function refreshLiveTimes(): void {
  const workingNowCount = offices.filter((office) => getOfficeSnapshot(office, state.now).isWorkingNow)
    .length;
  const summaryWorking = document.querySelector<HTMLElement>("[data-summary-working]");

  if (summaryWorking) {
    summaryWorking.textContent = String(workingNowCount);
  }

  offices.forEach((office) => {
    const snapshot = getOfficeSnapshot(office, state.now);
    const clock = document.querySelector<HTMLElement>(`[data-office-clock="${office.id}"]`);
    const date = document.querySelector<HTMLElement>(`[data-office-date="${office.id}"]`);
    const status = document.querySelector<HTMLElement>(`[data-office-status="${office.id}"]`);

    if (clock) {
      clock.textContent = formatClock(state.now, office.timeZone);
    }

    if (date) {
      date.textContent = formatDate(state.now, office.timeZone);
    }

    if (status) {
      status.textContent = snapshot.isWorkingNow ? "Working" : "Outside hours";
      status.classList.toggle("status--good", snapshot.isWorkingNow);
      status.classList.toggle("status--quiet", !snapshot.isWorkingNow);
    }
  });
}

function getFilteredOffices(): Office[] {
  const query = state.search.trim().toLocaleLowerCase();

  return offices.filter((office) => {
    if (state.region !== "all" && office.region !== state.region) {
      return false;
    }

    if (state.country !== "all" && office.country !== state.country) {
      return false;
    }

    if (!query) {
      return true;
    }

    return [office.city, office.subdivision, office.country, office.region, office.timeZone, office.note]
      .filter(Boolean)
      .some((value) => value!.toLocaleLowerCase().includes(query));
  });
}

function getMeetingInstant(): Temporal.Instant | null {
  try {
    return localInputToInstant(state.meetingDate, state.meetingTime);
  } catch {
    return null;
  }
}

function durationOptions(selectedDuration: number): string {
  return [15, 30, 45, 60, 90, 120, 180]
    .map(
      (duration) =>
        `<option value="${duration}" ${selectedDuration === duration ? "selected" : ""}>${duration} min</option>`,
    )
    .join("");
}

function timelineStyle(startMinutes: number, endMinutes: number): string {
  const visibleStart = Math.min(Math.max(startMinutes, 0), 24 * 60);
  const visibleEnd = Math.min(Math.max(endMinutes, visibleStart), 24 * 60);
  const left = (visibleStart / (24 * 60)) * 100;
  const width = Math.max(((visibleEnd - visibleStart) / (24 * 60)) * 100, 0.8);

  return `left: ${left.toFixed(3)}%; width: ${width.toFixed(3)}%;`;
}

function getDefaultMeetingDate(): Date {
  const date = new Date(Date.now() + 60 * 60 * 1_000);
  const minutesToNextHalfHour = (30 - (date.getMinutes() % 30)) % 30;

  date.setMinutes(date.getMinutes() + minutesToNextHalfHour, 0, 0);

  return date;
}

function dateInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function timeInputValue(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function supportsTextSelection(input: HTMLInputElement): boolean {
  return ["email", "password", "search", "tel", "text", "url"].includes(input.type);
}

function loadSelectedOfficeIds(): string[] {
  try {
    const rawValue = window.localStorage.getItem(STORAGE_KEY);

    if (!rawValue) {
      return [];
    }

    const parsedValue = JSON.parse(rawValue);

    if (!Array.isArray(parsedValue)) {
      return [];
    }

    const validOfficeIds = new Set(offices.map((office) => office.id));
    return parsedValue.filter((value): value is string => typeof value === "string" && validOfficeIds.has(value));
  } catch {
    return [];
  }
}

function saveSelectedOfficeIds(): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.selectedOfficeIds));
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
