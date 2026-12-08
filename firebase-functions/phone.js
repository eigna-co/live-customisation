const { parsePhoneNumberFromString } = require('libphonenumber-js/max');

// Use the same country numbering rules in the form, order API and SMS recipient checks.
function normalisePhone(value) {
  if (typeof value !== 'string') return null;
  const phone = value.replace(/[\s()-]/g, '');
  if (phone.startsWith('+65')) return /^\+65[89]\d{7}$/.test(phone) ? phone : null;
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) return null;
  const parsed = parsePhoneNumberFromString(phone);
  return parsed?.isValid() ? parsed.number : null;
}
module.exports = { normalisePhone };
