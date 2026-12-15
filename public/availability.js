const TENNIS = 'bd745b6e-1dd6-43e2-a69f-06f094808a96';
const REC = 'https://api.rec.us/v1';
const sfFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function sfNow() {
  const [date, time] = sfFormatter.format(new Date()).split(' ');
  return { date, minute: toMinutes(time) };
}

export function addDays(date, days) {
  const next = new Date(date + 'T12:00:00Z');
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

export function toMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function timeLabel(minute) {
  const hour = Math.floor(minute / 60);
  return (hour % 12 || 12) + ':' + String(minute % 60).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
}

export function walkupCapacityAtTime(court, minute) {
  const [opens, closes] = court.parkHours ?? ['05:00', '24:00'];
  return minute >= toMinutes(opens) && minute < toMinutes(closes) ? court.walkup : 0;
}

export function normalizeSchedule(payload) {
  if (!payload?.dates || Array.isArray(payload.dates) || typeof payload.dates !== 'object') {
    throw new Error('Unexpected schedule format');
  }

  const dates = new Map();
  for (const [key, courts] of Object.entries(payload.dates)) {
    if (!/^\d{8}$/.test(key) || !Array.isArray(courts)) continue;
    const date = key.slice(0, 4) + '-' + key.slice(4, 6) + '-' + key.slice(6);
    const tennisCourts = new Map();
    for (const court of courts) {
      if (!court.sports?.some(sport => sport.id === TENNIS)) continue;
      if (!court.courtNumber || !court.schedule || Array.isArray(court.schedule)) continue;
      const spans = tennisCourts.get(court.courtNumber) ?? [];
      for (const [range, entry] of Object.entries(court.schedule)) {
        const times = range.split(',').map(time => time.trim());
        if (times.length !== 2 || !times.every(time => /^\d{1,2}:\d{2}$/.test(time))) continue;
        const [start, end] = times.map(toMinutes);
        if (start < end && end <= 1440) spans.push({ start, end, type: entry?.referenceType });
      }
      tennisCourts.set(court.courtNumber, spans);
    }
    if (tennisCourts.size) dates.set(date, tennisCourts);
  }
  return dates;
}

async function fetchRec(path) {
  const response = await fetch(REC + path, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error('Rec request failed (' + response.status + ')');
  return response.json();
}

export async function fetchSchedule(locationId, startDate, endDate) {
  const query = new URLSearchParams({ startDate, endDate });
  return normalizeSchedule(await fetchRec('/locations/' + locationId + '/schedule?' + query));
}

export function normalizeBookingPolicies(payload) {
  if (!Array.isArray(payload)) throw new Error('Unexpected Rec locations format');
  const locations = new Map();
  for (const { location } of payload) {
    if (!location?.id || !Array.isArray(location.courts)) continue;
    const policies = new Map();
    for (const court of location.courts) {
      if (!court.courtNumber || !court.sports?.some(sport => sport.sportId === TENNIS)) continue;
      if ('isInstantBookable' in court && court.isInstantBookable !== true) {
        policies.set(court.courtNumber, { instantBookable: false });
        continue;
      }
      if (court.isInstantBookable !== true) continue;

      // The public window takes precedence over the older court and location defaults.
      const publicWindow = court.reservationWindows?.find(window => window.groupId === null);
      const days = publicWindow?.maxHours != null ? publicWindow.maxHours / 24
        : court.defaultReservationWindowDays ?? location.defaultReservationWindow;
      const releaseTime = publicWindow?.releaseTimeLocal
        ?? court.reservationReleaseTimeLocal ?? location.reservationReleaseTimeLocal;
      if (!Number.isInteger(days) || days < 0 || !/^\d{2}:\d{2}(?::\d{2})?$/.test(releaseTime)) continue;
      policies.set(court.courtNumber, { instantBookable: true, days, minute: toMinutes(releaseTime) });
    }
    if (policies.size) locations.set(location.id, policies);
  }
  return locations;
}

export async function fetchBookingPolicies() {
  return normalizeBookingPolicies(await fetchRec('/locations/availability?publishedSites=true&organizationSlug=san-francisco-rec-park'));
}

function compareTimes(a, b) {
  return a.date.localeCompare(b.date) || a.minute - b.minute;
}

export function countAtTime(day, time, designatedWalkup, policies) {
  const { date, minute, now } = time;
  let bookable = 0;
  let booked = 0;
  let scheduledWalkup = 0;
  let walkupCourtsInSchedule = 0;
  let unknown = false;
  let nextRelease;
  for (const [courtNumber, spans] of day) {
    const atTime = spans.filter(span => span.start <= minute && minute < span.end);
    if (atTime.some(span => span.type === 'RESERVATION')) {
      booked++;
    } else if (atTime.some(span => span.start === minute && span.type === 'RESERVABLE')) {
      const policy = policies?.get(courtNumber);
      if (!policy) {
        unknown = true;
      } else if (policy.instantBookable) {
        const release = { date: addDays(date, -policy.days), minute: policy.minute };
        if (compareTimes(release, now) <= 0) bookable++;
        else if (!nextRelease || compareTimes(release, nextRelease) < 0) nextRelease = release;
      }
    }
    if (spans.some(span => span.type === 'OPEN')) walkupCourtsInSchedule++;
    if (atTime.some(span => span.type === 'OPEN')) scheduledWalkup++;
  }
  const hasWalkupSchedule = designatedWalkup > 0 && walkupCourtsInSchedule === designatedWalkup;
  return {
    bookable: unknown ? null : bookable,
    booked,
    walkup: hasWalkupSchedule ? scheduledWalkup : designatedWalkup,
    hasWalkupSchedule,
    nextRelease,
  };
}
