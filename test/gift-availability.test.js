const test = require('node:test');
const assert = require('node:assert/strict');
const { unavailableReason } = require('../src/gift-availability');
const schedule = { year: 2026, month: 10, days: [20, 21], timeZone: 'Asia/Singapore' };
test('closed event before Singapore opening explains not started rather than sold out', () => {
  assert.equal(unavailableReason({ eventClosed: true, remaining: 0 }, schedule, Date.parse('2026-10-19T15:59:59Z')), 'Event has not started yet.');
});
test('open event with zero stock explains the reached limit', () => {
  assert.equal(unavailableReason({ eventClosed: false, remaining: 0 }, schedule), 'Today’s limit has been reached.');
});
test('available gift clears the warning and is selectable regardless of client date', () => {
  assert.equal(unavailableReason({ eventClosed: false, remaining: 50 }, schedule, Date.parse('2026-10-19T04:00:00Z')), '');
});
test('unknown stock never claims the limit was reached', () => {
  assert.match(unavailableReason({ eventClosed: false }, schedule), /cannot be confirmed/);
});
test('event end and a temporarily closed event have accurate reasons', () => {
  assert.equal(unavailableReason({ eventClosed: true, remaining: 0 }, schedule, Date.parse('2026-10-21T16:00:00Z')), 'The event has ended.');
  assert.equal(unavailableReason({ eventClosed: true, remaining: 0 }, schedule, Date.parse('2026-10-19T16:00:00Z')), 'Orders are not open right now.');
});
