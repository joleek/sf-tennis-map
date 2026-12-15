import assert from 'node:assert/strict';
import test from 'node:test';
import { countAtTime, normalizeBookingPolicies, walkupCapacityAtTime } from '../public/availability.js';

const tennis = 'bd745b6e-1dd6-43e2-a69f-06f094808a96';
const court = (courtNumber, settings = {}) => ({
  courtNumber,
  sports: [{ sportId: tennis }],
  isInstantBookable: true,
  ...settings,
});
const policies = normalizeBookingPolicies([{
  location: {
    id: 'dolores',
    defaultReservationWindow: 7,
    reservationReleaseTimeLocal: '08:00:00',
    courts: [
      court('Court 1'),
      court('Court 2'),
      court('Court 3', { defaultReservationWindowDays: 2, reservationReleaseTimeLocal: '12:00:00' }),
      court('Court 4', { isInstantBookable: false }),
      court('Court 5', {
        reservationWindows: [{ groupId: null, maxHours: 48, releaseTimeLocal: '12:00:00' }],
      }),
    ],
  },
}]).get('dolores');

const evening = { start: 1200, end: 1260, type: 'RESERVABLE' };
const schedule = new Map([
  ['Court 1', [{ start: 1170, end: 1260, type: 'RESERVATION' }]],
  ['Court 2', [{ start: 1170, end: 1260, type: 'RESERVATION' }]],
  ['Court 3', [evening]],
  ['Court 4', [{ start: 420, end: 1320, type: 'OPEN' }]],
]);
const at = (date, minute) => ({ date: '2026-12-15', minute: 1200, now: { date, minute } });

test('Dolores Court 3 opens at noon two calendar days before play', () => {
  const early = countAtTime(schedule, at('2026-12-12', 1200), 1, policies);
  assert.equal(early.bookable, 0);
  assert.equal(early.booked, 2);
  assert.equal(early.walkup, 1);
  assert.deepEqual(early.nextRelease, { date: '2026-12-13', minute: 720 });
  assert.equal(countAtTime(schedule, at('2026-12-13', 719), 1, policies).bookable, 0);
  assert.equal(countAtTime(schedule, at('2026-12-13', 720), 1, policies).bookable, 1);
});

test('public booking rules override location defaults and keep unavailable courts out', () => {
  const otherwiseOpen = new Map([
    ['Court 1', [evening]],
    ['Court 4', [evening]],
    ['Court 5', [evening]],
  ]);
  assert.equal(countAtTime(otherwiseOpen, at('2026-12-08', 479), 0, policies).bookable, 0);
  assert.equal(countAtTime(otherwiseOpen, at('2026-12-08', 480), 0, policies).bookable, 1);
  assert.equal(countAtTime(otherwiseOpen, at('2026-12-13', 720), 0, policies).bookable, 2);
  assert.equal(countAtTime(otherwiseOpen, at('2026-12-13', 720), 0).bookable, null);
});

test('walk-up capacity is zero before opening and at the published closing time', () => {
  const missionCreek = { walkup: 1, parkHours: ['06:00', '22:00'] };
  assert.equal(walkupCapacityAtTime(missionCreek, 359), 0);
  assert.equal(walkupCapacityAtTime(missionCreek, 360), 1);
  assert.equal(walkupCapacityAtTime(missionCreek, 1319), 1);
  assert.equal(walkupCapacityAtTime(missionCreek, 1320), 0);
});

test('the park closure takes precedence over a Rec walk-up block', () => {
  const location = { walkup: 1, parkHours: ['06:00', '21:00'] };
  const time = { ...at('2026-12-13', 720), minute: 1260 };
  assert.equal(countAtTime(schedule, time, location.walkup, policies).walkup, 1);
  assert.equal(countAtTime(schedule, time, walkupCapacityAtTime(location, time.minute), policies).walkup, 0);
});

test('walk-up courts without posted park hours use the citywide hours', () => {
  const eurekaValley = { walkup: 1 };
  assert.equal(walkupCapacityAtTime(eurekaValley, 299), 0);
  assert.equal(walkupCapacityAtTime(eurekaValley, 300), 1);
  assert.equal(walkupCapacityAtTime(eurekaValley, 1439), 1);
  assert.equal(walkupCapacityAtTime(eurekaValley, 1440), 0);
});
