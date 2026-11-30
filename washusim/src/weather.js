const LATITUDE = 38.648;
const LONGITUDE = -90.306;
const DEG = Math.PI / 180;
const MINUTE = 60000;
const STATIONS = ["KSTL", "KCPS"];
const CACHE_KEY = "washu-simulator.nws-observation.v1";
const FRESH = 2 * 60 * MINUTE;
const EXPIRES = 6 * 60 * MINUTE;
const localClock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});
export const campusTime = (date) => localClock.format(date);

// Solar coordinates in the campus world frame. UTC and longitude determine the
// hour angle independently of the viewer's time zone and of daylight saving time.
export function solarPosition(date) {
  const days = date.getTime() / 86400000 - 10957.5; // Days since J2000 noon.
  const anomaly = (357.528 + 0.9856003 * days) * DEG;
  const longitude =
    (280.46 +
      0.9856474 * days +
      1.915 * Math.sin(anomaly) +
      0.02 * Math.sin(2 * anomaly)) *
    DEG;
  const obliquity = (23.439 - 0.0000004 * days) * DEG;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(longitude));
  const rightAscension = Math.atan2(
    Math.cos(obliquity) * Math.sin(longitude),
    Math.cos(longitude),
  );
  const angle =
    (280.46061837 + 360.98564736629 * days + LONGITUDE) * DEG - rightAscension;
  const latitude = LATITUDE * DEG;
  const meridian = Math.cos(declination) * Math.cos(angle);
  const east = -Math.cos(declination) * Math.sin(angle);
  const north =
    Math.cos(latitude) * Math.sin(declination) - Math.sin(latitude) * meridian;
  const up =
    Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * meridian;
  return { direction: [east, up, -north], altitude: Math.asin(up) / DEG };
}

const cloudAmounts = {
  CLR: 0,
  SKC: 0,
  NSC: 0,
  FEW: 0.19,
  SCT: 0.44,
  BKN: 0.77,
  OVC: 1,
  VV: 1,
};
function measurement(quantity, units) {
  if (!Number.isFinite(quantity?.value)) return null;
  const factor = units[quantity.unitCode?.split(":").pop()];
  return factor === undefined ? null : quantity.value * factor;
}
export function readObservation(data) {
  const p = data?.properties;
  if (!p) return null;
  const observedAt = Date.parse(p.timestamp);
  const temperature = measurement(p.temperature, { degC: 1 });
  if (
    !Number.isFinite(observedAt) ||
    typeof p.textDescription !== "string" ||
    (!p.textDescription && temperature === null)
  )
    return null;
  const weather = (p.presentWeather || [])
    .map((w) => `${w.intensity || ""} ${w.modifier || ""} ${w.weather || ""}`)
    .join(" ");
  const description = p.textDescription.trim();
  const text = `${description} ${weather}`.toLowerCase();
  let mode = "clear";
  if (/snow|flurr|ice pellet|sleet|snow_grain/.test(text)) mode = "snow";
  else if (/rain|shower|drizzle|thunder/.test(text)) mode = "rain";
  else if (/fog|mist|haze|smoke|dust/.test(text)) mode = "fog";
  const layers = (p.cloudLayers || [])
    .map((l) => cloudAmounts[l.amount])
    .filter(Number.isFinite);
  const inferred = /overcast|^cloudy/.test(text)
    ? 1
    : /mostly cloudy/.test(text)
      ? 0.76
      : /partly|scattered/.test(text)
        ? 0.43
        : /fair|clear|sunny/.test(text)
          ? 0
          : 0.4;
  const clouds = layers.length ? Math.max(...layers) : inferred;
  const station = p.stationId || p.station?.split("/").pop();
  if (!STATIONS.includes(station)) return null;
  return {
    station,
    observedAt,
    temperature,
    description: description || "Conditions unreported",
    mode,
    cloud: Math.max(clouds, mode === "rain" || mode === "snow" ? 0.76 : 0),
    visibility: measurement(p.visibility, { m: 1, km: 1000 }),
    windSpeed:
      measurement(p.windSpeed, {
        "km_h-1": 1 / 3.6,
        "m_s-1": 1,
        kt: 0.514444,
      }) ?? 0,
    windDirection: p.windDirection?.value ?? 0,
    intensity: /heavy/.test(text) ? 1 : /light/.test(text) ? 0.32 : 0.62,
  };
}
function ageOf(report, now) {
  return report && report.observedAt <= now + 10 * MINUTE
    ? Math.max(0, now - report.observedAt)
    : Infinity;
}
async function fetchStation(station) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(
      `https://api.weather.gov/stations/${station}/observations/latest`,
      {
        signal: controller.signal,
        headers: { Accept: "application/geo+json" },
      },
    );
    if (!response.ok) return null;
    const data = await response.json();
    const report = readObservation(data);
    return report ? { data, report } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
export function watchCampusConditions(onChange) {
  let report = null,
    inFlight = false,
    lastAttempt = -Infinity,
    attempted = false;
  let anchor;
  const campusNow = () =>
    anchor ? anchor.utc + performance.now() - anchor.received : Date.now();
  async function syncTime() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const sent = performance.now();
    try {
      // A same-origin HEAD supplies UTC even when the visitor's clock is wrong.
      const response = await fetch(new URL("../index.html", import.meta.url), {
        method: "HEAD",
        cache: "no-store",
        signal: controller.signal,
      });
      const utc = Date.parse(response.headers.get("Date"));
      const age = Number(response.headers.get("Age") || 0);
      if (response.ok && Number.isFinite(utc) && Number.isFinite(age)) {
        const received = performance.now();
        anchor = { received, utc: utc + age * 1000 + (received - sent) / 2 };
      }
    } catch {
      // Continue on the last synchronized instant or the device clock.
    } finally {
      clearTimeout(timeout);
    }
  }
  try {
    report = readObservation(JSON.parse(localStorage.getItem(CACHE_KEY)));
  } catch {
    /* Storage is optional. */
  }
  function publish() {
    const now = new Date(campusNow());
    const age = ageOf(report, +now);
    onChange({
      now,
      solar: solarPosition(now),
      report: age <= EXPIRES ? report : null,
      stale: age > FRESH,
      loading: !attempted && age > EXPIRES,
    });
  }
  async function refresh() {
    if (inFlight) return;
    inFlight = true;
    lastAttempt = Date.now();
    try {
      await syncTime();
      publish();
      for (const station of STATIONS) {
        const result = await fetchStation(station);
        const now = campusNow();
        const age = ageOf(result?.report, now);
        if (result && age <= EXPIRES && age <= ageOf(report, now)) {
          report = result.report;
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify(result.data));
          } catch {
            /* Private browsing. */
          }
        }
        if (age <= FRESH) break;
      }
    } finally {
      inFlight = false;
      attempted = true;
      publish();
    }
  }
  function tick() {
    publish();
    const interval = ageOf(report, campusNow()) > FRESH ? MINUTE : 10 * MINUTE;
    if (!document.hidden && Math.abs(Date.now() - lastAttempt) >= interval)
      void refresh();
  }
  tick();
  setInterval(tick, 10000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) tick();
  });
  window.addEventListener("online", refresh);
}
