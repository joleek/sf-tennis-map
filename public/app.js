import { addDays, countAtTime, fetchBookingPolicies, fetchSchedule, sfNow, timeLabel } from './availability.js';

const element = id => document.getElementById(id);
const dateInput = element('date');
const timeInput = element('time');
const timeSlider = element('time-slider');
const searchInput = element('search');
const list = element('court-list');
const refreshButton = element('refresh');
const clearTimeButton = element('clear-time');
const locationRules = 'https://recpark.sf.gov/1887/Walk-Up-Tennis-Court-Rules';
const goldmanBooking = 'https://app.courtreserve.com/Online/Reservations/Bookings/12465?sId=16819';
const leaflet = window.L;
const map = leaflet.map('map', {
  zoomControl: false,
  minZoom: 10,
  maxZoom: 19,
  zoomSnap: 0.25,
  wheelDebounceTime: 100,
  zoomAnimation: false,
});
map.attributionControl.setPrefix(false);
leaflet.control.zoom({ position: 'bottomright' }).addTo(map);

const tiles = leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  className: 'basemap-tiles',
  maxZoom: 19,
  updateWhenIdle: true,
  updateWhenZooming: false,
}).addTo(map);
let tileFailures = 0;
tiles.on('loading', () => { tileFailures = 0; });
tiles.on('tileerror', () => { tileFailures++; });
tiles.on('load', () => { element('map-error').hidden = tileFailures === 0; });

const markers = new Map();
const schedules = new Map();
let bookingPolicies;
let courts = [];
let activeCourt = null;
let scheduleWindow;
let pendingRefresh = false;
let refreshedAt;
const checkedTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit',
});
let pendingFrame;
let visibleListKey;

const firstStart = Number(timeSlider.min);
const lastStart = Number(timeSlider.max);
const timeStep = Number(timeSlider.step);
dateInput.min = sfNow().date;
for (let minute = firstStart; minute <= lastStart; minute += timeStep) {
  timeInput.add(new Option(timeLabel(minute), String(minute)));
}
syncTimeControls(null);

function syncTimeControls(minute) {
  timeInput.value = minute === null ? '' : String(minute);
  timeSlider.value = String(minute ?? firstStart);
  timeSlider.classList.toggle('unselected', minute === null);
  timeSlider.setAttribute('aria-valuetext', minute === null ? 'Any time' : timeLabel(minute) + ' Pacific');
}

function selectedTime() {
  if (!dateInput.value || !timeInput.value || !dateInput.validity.valid) return null;
  const current = sfNow();
  const date = dateInput.value;
  const minute = timeSlider.valueAsNumber;
  return {
    date, minute, now: current,
    past: date < current.date || (date === current.date && minute < current.minute),
    outsideWindow: date > addDays(current.date, 7),
  };
}

function availability(court, time) {
  const { walkup, reservable } = court;
  if (!time) return { bookable: reservable, walkup };
  if (!reservable) return { bookable: 0, walkup };
  if (time.past) return { bookable: 0, walkup, note: 'This start time has passed.' };
  if (!court.recId) return { bookable: null, walkup, note: 'Sign in to CourtReserve to see Goldman’s availability.' };
  if (time.outsideWindow) return { bookable: null, walkup, note: 'This date is outside the Rec booking window.' };

  const schedule = schedules.get(court.id);
  const day = schedule?.days?.get(time.date);
  if (day) {
    const counts = countAtTime(day, time, walkup, bookingPolicies?.get(court.recId));
    if (counts.bookable === null) {
      counts.note = pendingRefresh ? 'Checking Rec booking rules…' : 'Rec booking rules are unavailable for this start time.';
    } else if (counts.bookable === 0 && counts.nextRelease) {
      const { date, minute } = counts.nextRelease;
      counts.note = 'Booking for this start time opens ' + displayDate(date) + ' at ' + timeLabel(minute) + ' Pacific.';
    }
    return counts;
  }
  return {
    bookable: null,
    walkup,
    note: pendingRefresh && schedule?.state !== 'error'
      ? 'Checking Rec availability…'
      : 'Rec availability is unavailable for this date.',
  };
}

function create(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function countBadge(value, type) {
  return create('span', 'count ' + type, value ?? '–');
}

function countLabel(counts, time) {
  const label = time ? 'bookable' : 'reservable';
  return (counts.bookable === null ? 'Booking availability unknown' : counts.bookable + ' ' + label)
    + ', ' + counts.walkup + ' walk-up';
}

function badges(counts, compact, time) {
  const node = create('span', 'counts');
  node.setAttribute('aria-label', countLabel(counts, time));
  if (!compact || counts.bookable !== 0 || counts.walkup === 0) {
    node.append(countBadge(counts.bookable, counts.bookable > 0 ? 'bookable' : 'unknown'));
  }
  if (!compact || counts.walkup > 0) {
    node.append(countBadge(counts.walkup, counts.walkup > 0 ? 'walkup' : 'unknown'));
  }
  return node;
}

function popupLink(url, label) {
  const anchor = create('a', 'popup-action', label + ' ↗');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener';
  anchor.setAttribute('aria-label', label + ' (opens in a new tab)');
  return anchor;
}

function displayDate(date) {
  return new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', {
    timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric',
  });
}

function popupContent(court, counts, time) {
  const content = create('div');
  const heading = create('div', 'popup-heading');
  heading.append(create('h3', '', court.name), popupLink(court.facilityUrl, 'Details'));
  content.append(heading, create('p', '', court.address + ' · ' + court.neighborhood));
  if (time) {
    content.append(create('p', '', displayDate(time.date) + ' · ' + timeLabel(time.minute) + ' Pacific'));
  }

  const stats = create('div', 'popup-stats');
  const bookable = create('div');
  const bookingCount = time ? (counts.bookable ?? '–') + '/' + court.reservable : counts.bookable;
  bookable.append(countBadge(bookingCount, counts.bookable > 0 ? 'bookable' : 'unknown'),
    time ? ' Bookable at this start time' : ' Reservable courts');
  if (court.bookingUrl) {
    bookable.append(' ', popupLink(court.recId ? court.bookingUrl : goldmanBooking, 'Reserve'));
  }
  const walkup = create('div');
  walkup.append(countBadge(counts.walkup, counts.walkup > 0 ? 'walkup' : 'unknown'),
    counts.hasWalkupSchedule ? ' Scheduled for walk-up' : ' Designated walk-up');
  if (court.walkup) walkup.append(' ', popupLink(locationRules, 'Rules'));
  stats.append(bookable, walkup);
  content.append(stats);

  if (counts.booked > 0) content.append(create('p', '', counts.booked + ' already reserved at this time.'));
  if (counts.note) content.append(create('p', '', counts.note));
  const amenities = create('p', 'popup-amenities');
  for (const [label, available] of [['Lights', court.lights], ['Restrooms', court.restrooms]]) {
    const row = create('span');
    const icon = create('span', '', available ? '✅' : '❌');
    icon.setAttribute('role', 'img');
    icon.setAttribute('aria-label', available ? 'Available' : 'Unavailable');
    row.append(icon, ' ' + label);
    amenities.append(row);
  }
  content.append(amenities);

  return content;
}

function fit(courtSet) {
  if (!courtSet.length) return;
  if (courtSet.length === 1) {
    map.setView([courtSet[0].lat, courtSet[0].lng], 15);
    return;
  }
  const compact = map.getSize().x < 600;
  map.fitBounds(courtSet.map(court => [court.lat, court.lng]), {
    paddingTopLeft: compact ? [27, 33] : [48, 32],
    paddingBottomRight: compact ? [26, 58] : [48, 56],
    maxZoom: 15,
  });
}

function matchesSearch(court) {
  const query = searchInput.value.trim().toLowerCase();
  return [court.name, court.address, court.neighborhood].some(field => field.toLowerCase().includes(query));
}

function showCourt(court) {
  const marker = markers.get(court.id).marker;
  if (map.getZoom() < 15) map.setView(marker.getLatLng(), 15);
  else map.panTo(marker.getLatLng());
  marker.openPopup();
  if (map.getSize().x < 600) element('map').scrollIntoView({ block: 'nearest' });
}

function renderStatus(time) {
  clearTimeButton.hidden = !dateInput.value && !timeInput.value;
  refreshButton.hidden = !time;
  let message = 'Times are Pacific.';
  if (dateInput.validity.rangeUnderflow) message = 'Choose today or a future date.';
  else if (!time) message = 'Times are Pacific.';
  else if (time.past) message = 'This start time has passed.';
  else if (time.outsideWindow) message = 'Outside the seven-day Rec booking window.';
  else if (pendingRefresh) message = 'Checking Rec schedules…';
  else if (!bookingPolicies) message = 'Rec booking rules unavailable. Refresh to retry.';
  else if (refreshedAt) {
    const failed = courts.filter(court => court.recId && !schedules.get(court.id)?.days?.has(time.date)).length;
    const stamp = checkedTime.format(refreshedAt);
    message = failed ? 'Rec schedules unavailable at ' + failed + ' locations.' : 'Rec checked at ' + stamp + ' Pacific.';
  }
  if (element('status').textContent !== message) element('status').textContent = message;
}

function render() {
  pendingFrame = undefined;
  const time = selectedTime();
  const bounds = map.getBounds();
  const visible = [];
  for (const court of courts) {
    const record = markers.get(court.id);
    const { marker } = record;
    const isOnMap = map.hasLayer(marker);
    if (!matchesSearch(court)) {
      if (isOnMap) marker.remove();
      continue;
    }
    const counts = availability(court, time);
    const key = [counts.bookable, counts.walkup, Boolean(time), court.id === activeCourt].join('/');
    const iconChanged = record.key !== key;
    if (iconChanged) {
      record.key = key;
      const markerBadges = badges(counts, true, time);
      const pinWidth = 4 + markerBadges.childElementCount * 22 + (counts.bookable >= 10 ? 3 : 0);
      marker.setIcon(leaflet.divIcon({
        className: 'court-pin' + (activeCourt === court.id ? ' selected' : ''),
        html: markerBadges,
        iconSize: [pinWidth, 28],
        iconAnchor: [pinWidth / 2, 27],
        popupAnchor: [0, -27],
      }));
    }
    if (!isOnMap) marker.addTo(map);
    if (iconChanged || !isOnMap) {
      marker.getElement()?.setAttribute('aria-label', court.name + ', ' + countLabel(counts, time));
    }
    if (marker.isPopupOpen()) {
      const popupKey = [key, counts.booked, counts.note, counts.hasWalkupSchedule, time?.date, time?.minute].join('/');
      if (record.popupKey !== popupKey) {
        record.popupKey = popupKey;
        marker.setPopupContent(popupContent(court, counts, time));
      }
    }
    if (bounds.contains(marker.getLatLng())) visible.push({ court, counts });
  }

  if (time) visible.sort((a, b) => (b.counts.bookable ?? 0) - (a.counts.bookable ?? 0)
    || b.counts.walkup - a.counts.walkup || a.court.name.localeCompare(b.court.name));
  renderCourtList(visible, time);

  const siteCount = visible.length;
  const total = visible.reduce((sum, { court }) => sum + court.total, 0);
  const siteLabel = siteCount + (siteCount === 1 ? ' location' : ' locations');
  element('results-heading').textContent = time ? siteLabel + ' on map' : 'Courts on map';
  if (time) {
    const bookable = visible.reduce((sum, { counts }) => sum + (counts.bookable ?? 0), 0);
    const walkup = visible.reduce((sum, { counts }) => sum + counts.walkup, 0);
    element('result-count').textContent = bookable + ' bookable · ' + walkup + ' walk-up';
  } else {
    element('result-count').textContent = siteLabel + ' · ' + total + (total === 1 ? ' court' : ' courts');
  }
  element('empty').hidden = siteCount > 0;
  if (!siteCount) element('empty').textContent = searchInput.value.trim() ? 'No matches in this view.' : 'Pan or zoom out to see courts.';
  element('booking-legend').textContent = time ? 'Bookable' : 'Reservable';
  element('unknown-legend').hidden = !time;
  element('legend-note').textContent = time
    ? 'Walk-up uses published hours where available. First come, first served.'
    : 'Walk-up counts show designated courts. First come, first served.';
  renderStatus(time);
}

function renderCourtList(visible, time) {
  const key = visible.map(({ court }) => court.id + ':' + markers.get(court.id).key).join('|');
  if (key === visibleListKey) return;
  visibleListKey = key;
  const focusedId = list.contains(document.activeElement) ? document.activeElement.dataset.court : null;
  list.replaceChildren(...visible.map(({ court, counts }) => {
    const button = create('button', 'court-row');
    button.type = 'button';
    button.dataset.court = court.id;
    button.setAttribute('aria-label', court.name + ', ' + countLabel(counts, time));
    if (court.id === activeCourt) button.setAttribute('aria-current', 'true');
    const details = create('span');
    details.append(create('span', 'court-name', court.name), create('span', 'court-area', court.neighborhood));
    button.append(details, badges(counts, false, time));
    const row = create('li');
    row.append(button);
    return row;
  }));
  if (focusedId) list.querySelector('[data-court="' + focusedId + '"]')?.focus({ preventScroll: true });
}

function queueRender() {
  if (pendingFrame === undefined) pendingFrame = requestAnimationFrame(render);
}

async function refreshSchedules(force = false) {
  const startDate = sfNow().date;
  if (pendingRefresh || (!force && scheduleWindow === startDate)) return;
  const endDate = addDays(startDate, 7);
  if (scheduleWindow !== startDate) schedules.clear();
  scheduleWindow = startDate;
  pendingRefresh = true;
  bookingPolicies = undefined;
  refreshButton.disabled = true;
  queueRender();

  const locations = courts.filter(court => court.recId);
  let next = 0;
  async function load() {
    while (next < locations.length) {
      const court = locations[next++];
      try {
        schedules.set(court.id, { days: await fetchSchedule(court.recId, startDate, endDate) });
      } catch {
        schedules.set(court.id, { state: 'error' });
      }
      if (timeInput.value) queueRender();
    }
  }

  async function loadPolicies() {
    try {
      bookingPolicies = await fetchBookingPolicies();
    } catch {
      bookingPolicies = undefined;
    }
    if (timeInput.value) queueRender();
  }

  await Promise.all([loadPolicies(), ...Array.from({ length: Math.min(6, locations.length) }, load)]);
  refreshedAt = new Date();
  pendingRefresh = false;
  refreshButton.disabled = false;
  queueRender();
}

function updateTimeFilter() {
  queueRender();
  const time = selectedTime();
  if (time && !time.outsideWindow) refreshSchedules();
}

function clearTimeFilter() {
  dateInput.value = '';
  syncTimeControls(null);
  queueRender();
}

function selectDate() {
  if (!dateInput.value) {
    clearTimeFilter();
    return;
  }
  const now = sfNow();
  dateInput.min = now.date;
  if (!timeInput.value && dateInput.validity.valid) {
    const nextStart = Math.ceil(now.minute / timeStep) * timeStep;
    syncTimeControls(dateInput.value === now.date
      ? Math.min(lastStart, Math.max(firstStart, nextStart))
      : firstStart);
  }
  updateTimeFilter();
}

function selectStartTime(minute) {
  const now = sfNow();
  const previousMinimum = dateInput.min;
  dateInput.min = now.date;
  if (!dateInput.value || (previousMinimum !== now.date && dateInput.value < now.date)) {
    dateInput.value = minute < now.minute ? addDays(now.date, 1) : now.date;
  }
  syncTimeControls(minute);
  updateTimeFilter();
}

try {
  const response = await fetch(new URL('./courts.json', import.meta.url));
  if (!response.ok) throw new Error('Could not load the city directory.');
  courts = await response.json();
  fit(courts);
  for (const court of courts) {
    const marker = leaflet.marker([court.lat, court.lng], { title: court.name, riseOnHover: true });
    const record = { marker, key: null, popupKey: null };
    markers.set(court.id, record);
    marker.bindPopup(() => popupContent(court, availability(court, selectedTime()), selectedTime()), { maxWidth: 280 });
    marker.on('popupopen', () => {
      activeCourt = court.id;
      marker.setZIndexOffset(1000);
      queueRender();
    });
    marker.on('popupclose', () => {
      if (activeCourt === court.id) activeCourt = null;
      marker.setZIndexOffset(0);
      record.popupKey = null;
      queueRender();
    });
  }

  map.on('moveend', queueRender);
  dateInput.addEventListener('change', selectDate);
  timeInput.addEventListener('change', () => {
    if (timeInput.value) selectStartTime(Number(timeInput.value));
    else clearTimeFilter();
  });
  timeSlider.addEventListener('input', () => {
    selectStartTime(timeSlider.valueAsNumber);
  });
  timeSlider.addEventListener('click', () => {
    if (!timeInput.value) selectStartTime(timeSlider.valueAsNumber);
  });
  clearTimeButton.addEventListener('click', () => {
    clearTimeFilter();
    dateInput.focus({ preventScroll: true });
  });
  refreshButton.addEventListener('click', () => refreshSchedules(true));
  searchInput.addEventListener('input', () => {
    const matches = courts.filter(matchesSearch);
    if (matches.length && searchInput.value.trim() && !matches.some(court => map.getBounds().contains([court.lat, court.lng]))) {
      fit(matches);
    }
    queueRender();
  });
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-court]');
    if (button) showCourt(courts.find(court => court.id === button.dataset.court));
  });
  element('reset-map').addEventListener('click', () => {
    map.closePopup();
    fit(courts);
  });

  render();
  refreshSchedules();
} catch (error) {
  console.error(error);
  map.setView([37.76, -122.45], 12);
  element('empty').textContent = 'The court directory could not load. Reload the page to retry.';
  element('empty').hidden = false;
}
