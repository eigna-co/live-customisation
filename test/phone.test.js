const test = require('node:test');
const assert = require('node:assert/strict');
const { normalisePhone } = require('../firebase-functions/phone');
test('Singapore mobiles keep fixed country code and strict local length', () => {
  assert.equal(normalisePhone('+65 9123 4567'), '+6591234567');
  for (const phone of ['+6512345678', '+659123', '+659123456789', '91234567']) assert.equal(normalisePhone(phone), null);
});
test('international contacts accept country code and reject malformed numbers', () => {
  assert.equal(normalisePhone('+44 7400 123456'), '+447400123456');
  assert.equal(normalisePhone('+1 (202) 555-0123'), '+12025550123');
  for (const phone of ['+0123456789', '+44abc123', '+123', '+1234567890123456', '447700900123']) assert.equal(normalisePhone(phone), null);
});
test('US numbers require the correct national length and numbering pattern', () => {
  assert.equal(normalisePhone('+12025550123'), '+12025550123');
  for (const phone of ['+1202555012', '+120255501234', '+11235550123', '+12021550123', '+999123456789']) {
    assert.equal(normalisePhone(phone), null, phone);
  }
});
test('every listed country accepts its documented example mobile format', () => {
  const { getExampleNumber } = require('../firebase-functions/node_modules/libphonenumber-js/max');
  const examples = require('../firebase-functions/node_modules/libphonenumber-js/examples.mobile.json');
  for (const country of ['SG', 'MY', 'ID', 'PH', 'TH', 'VN', 'CN', 'HK', 'TW', 'JP', 'KR', 'IN', 'AU', 'NZ', 'GB', 'US', 'CA', 'DE', 'FR', 'AE']) {
    const number = getExampleNumber(country, examples).number;
    assert.equal(normalisePhone(number), number, country);
    assert.equal(normalisePhone(number + '123456789'), null, country);
  }
});
test('order validation also rejects invalid US formats and saves valid canonical numbers', () => {
  const { validateRedemption } = require('../firebase-functions/redemption')._test;
  const details = { name: 'Example', company: 'Example', email: 'example@example.test', gift: 'Travel Adaptor', decoration: 'Jane', font: 'segoe-print' };
  assert.equal(validateRedemption({ ...details, phone: '+1202555012' }), null);
  assert.equal(validateRedemption({ ...details, phone: '+11235550123' }), null);
  assert.equal(validateRedemption({ ...details, phone: '+1 (202) 555-0123' }).phone, '+12025550123');
});
