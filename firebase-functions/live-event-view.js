// Resolve the event shown by Studio and guests against the catalogue checkout uses.
const {offeredProducts, publishedDates} = require('./event-dates');
const {applyRule} = require('./studio-rules');

function scheduleRange(schedule) {
  if (!Number.isInteger(schedule?.year) || !Number.isInteger(schedule.month) || !schedule.days?.length) return {};
  const prefix = schedule.year + '-' + String(schedule.month).padStart(2, '0') + '-';
  return {
    start: prefix + String(Math.min(...schedule.days)).padStart(2, '0'),
    end: prefix + String(Math.max(...schedule.days)).padStart(2, '0')
  };
}

function liveEvent(publication, config) {
  const event = publication.draft?.event ?? {};
  const dates = publishedDates(publication) ?? (publication.studioDates === null ? {start:'', end:''} : scheduleRange(config.schedule));
  const variants = offeredProducts(config.products, publication).map(base => {
    const product = applyRule(base, publication.rules);
    const design = event.variants?.find(v => v.id === product.id) ??
      event.variants?.find(v => v.name.trim().toLowerCase() === product.name.trim().toLowerCase());
    return {
      description: product.blurb ?? '', inputLabel: product.inputLabel ?? '',
      inputPlaceholder: product.inputPlaceholder ?? '', ...design,
      id: product.id, name: product.name, code: product.code ?? '',
      daily: product.dailyQuantity, total: product.quantity,
      fontNames: product.personalisation.fonts.map(f => f.name),
      detailFields: product.detailFields ?? []
    };
  });
  return {...event, ...dates, dateFixed: Boolean(publication.fixedDates), variants};
}

module.exports = {liveEvent, scheduleRange};
