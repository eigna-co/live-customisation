// The server decides availability; the schedule only explains a closed event.
function unavailableReason(gift, schedule, now = Date.now()) {
  if (gift.eventClosed) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: schedule.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date(now)).map(part => [part.type, part.value]));
    const today = `${parts.year}-${parts.month}-${parts.day}`;
    const eventDate = day => `${schedule.year}-${String(schedule.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (today < (schedule.start ?? eventDate(Math.min(...schedule.days)))) return 'Event has not started yet.';
    if (today > (schedule.end ?? eventDate(Math.max(...schedule.days)))) return 'The event has ended.';
    return 'Orders are not open right now.';
  }
  if (!Number.isSafeInteger(gift.remaining)) return 'Availability cannot be confirmed yet. Please try again.';
  if (gift.remaining <= 0) return 'Today’s limit has been reached.';
  return '';
}
module.exports = { unavailableReason };
