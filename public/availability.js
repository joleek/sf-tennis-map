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

export async function fetchSchedule(locationId, startDate, endDate) {
  const query = new URLSearchParams({ startDate, endDate });
  const response = await fetch(REC + '/locations/' + locationId + '/schedule?' + query, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error('Schedule request failed (' + response.status + ')');
  return normalizeSchedule(await response.json());
}

export function countAtTime(day, minute, designatedWalkup) {
  let bookable = 0;
  let booked = 0;
  let scheduledWalkup = 0;
  let walkupCourtsInSchedule = 0;
  for (const spans of day.values()) {
    const atTime = spans.filter(span => span.start <= minute && minute < span.end);
    if (atTime.some(span => span.type === 'RESERVATION')) {
      booked++;
    } else if (atTime.some(span => span.start === minute && span.type === 'RESERVABLE')) {
      bookable++;
    }
    if (spans.some(span => span.type === 'OPEN')) walkupCourtsInSchedule++;
    if (atTime.some(span => span.type === 'OPEN')) scheduledWalkup++;
  }
  const hasWalkupSchedule = designatedWalkup > 0 && walkupCourtsInSchedule === designatedWalkup;
  return { bookable, booked, walkup: hasWalkupSchedule ? scheduledWalkup : designatedWalkup, hasWalkupSchedule };
}
