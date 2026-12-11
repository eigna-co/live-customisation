function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const instant = new Date(value + 'T00:00:00Z');
  return Number.isFinite(instant.getTime()) && instant.toISOString().slice(0, 10) === value;
}

function confirmedDates(start, end) {
  if (!validDate(start) || !validDate(end) || start > end) throw Error('Choose valid start and end dates in chronological order.');
  return {start, end};
}

function publishedDates(head) {
  if (head?.studioDates !== undefined) {
    if (head.studioDates === null) return null;
    return confirmedDates(head.studioDates.start, head.studioDates.end);
  }
  if (!head?.fixedDates) return null;
  const [start, end] = JSON.parse(head.fixedDates);
  return confirmedDates(start, end);
}

function confirmedWindow(at, dates, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone, year:'numeric', month:'2-digit', day:'2-digit'
  }).formatToParts(new Date(at)).map(part => [part.type, part.value]));
  const day = [parts.year, parts.month, parts.day].join('-');
  if (day < dates.start || day > dates.end) return null;
  return {day, isTest:false, dayNumber:inclusiveDays(dates.start, day)};
}

function inclusiveDays(start, end) {
  if (!validDate(start) || !validDate(end) || start > end) return 0;
  return 1 + (Date.parse(end) - Date.parse(start)) / 86400000;
}

function remainingStock(plan, inventory, daily) {
  const totalLeft = Math.min(inventory.capacity, plan.total) - inventory.reserved;
  if (plan.dayNumber) {
    const released = Math.min(plan.total, plan.daily * plan.dayNumber);
    return Math.max(0, Math.min(totalLeft, released - inventory.reserved));
  }
  return Math.max(0, Math.min(totalLeft, Math.min(daily.capacity, plan.daily) - daily.reserved));
}

function offeredProducts(products, publication) {
  if (!publication?.rosterPublished) return products;
  const byId = new Map(products.map(product => [product.id, product]));
  return publication.rules.map(rule => {
    const product = byId.get(rule.id);
    if (product && (!rule.name || rule.name===product.name)) return product;
    if (!rule.name) throw Error('A published gift is missing its name.');
    return {id:rule.id,name:rule.name,code:rule.code || '',airtableGiftValue:rule.name.toLowerCase(),
      personalisation:{...products[0].personalisation,fonts:rule.fonts},quantity:rule.quantity,dailyQuantity:rule.dailyQuantity};
  });
}

module.exports = {confirmedDates, publishedDates, confirmedWindow, inclusiveDays, remainingStock, offeredProducts};
