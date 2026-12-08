const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeDb } = require('./fake-db');
const { syncOrder, expectedFields } = require('../firebase-functions/airtable-mirror');
const { reconcileOrders } = require('../firebase-functions/airtable-reconciliation');
const env = { AIRTABLE_TOKEN: 'test' };
const root = 'events/nuvei/orders';
const order = { name: 'Jane', company: 'Test', email: 'jane@example.test', phone: '+6590000000', gift: 'Travel Adaptor', decoration: 'Jane', font: 'Segoe Print', ticket: 'NU·1234567890', status: 'Queued', version: 0, createdAt: 1, mirrorState: 'Pending' };
function setup() { const db = fakeDb(), ref = db.doc(`${root}/test`); db.rows.set(ref.path, { ...order }); return { db, ref }; }
test('a definite rejected creation remains recoverable instead of becoming an uncertain creation', async () => {
  const { db, ref } = setup();
  await syncOrder({ db, orderRef: ref, env, fetchImpl: async (url, options) =>
    options.method === 'POST' ? { ok: false, status: 422 } : { ok: true, json: async () => ({ records: [] }) }
  });
  const failed = db.rows.get(ref.path);
  assert.equal(failed.mirrorState, 'Error');
  assert.equal(failed.mirrorCreateAttempted, false);
  assert.equal(failed.mirrorErrorStage, 'create');
  assert.equal(failed.mirrorErrorStatus, 422);
  let posts = 0, saved;
  await reconcileOrders({ db, now: () => 1000000, sync: args => syncOrder({ ...args, env, fetchImpl: async (url, options) => {
    if (options.method === 'POST') { posts++; saved = JSON.parse(options.body).fields; }
    return { ok: true, json: async () => options.method === 'POST' ? { id: 'rec-one' } : { records: saved ? [{ id: 'rec-one', fields: saved }] : [] } };
  } }) });
  assert.equal(posts, 1);
  assert.equal(db.rows.get(ref.path).mirrorState, 'Synced');
});
test('timeout, server error and malformed creation responses never cause a second POST', async () => {
  for (const failure of ['timeout', 'server', 'malformed']) {
    const { db, ref } = setup(); let posts = 0; const logs = [];
    await syncOrder({ db, orderRef: ref, env, logError: entry => logs.push(entry), fetchImpl: async (url, options) => {
      if (options.method === 'POST') {
        posts++;
        if (failure === 'timeout') throw Object.assign(new Error('private provider text'), { name: 'TimeoutError' });
        if (failure === 'server') return { ok: false, status: 503 };
        return { ok: true, json: async () => ({}) };
      }
      return { ok: true, json: async () => ({ records: [] }) };
    } });
    assert.equal(db.rows.get(ref.path).mirrorState, 'Review');
    assert.equal(db.rows.get(ref.path).mirrorCreateAttempted, true);
    assert.equal(db.rows.get(ref.path).mirrorErrorStage, 'create');
    assert.equal(JSON.stringify(logs).includes('private provider text'), false);
    await reconcileOrders({ db, now: () => 1000000, sync: args => syncOrder({ ...args, env, fetchImpl: async (url, options) => {
      if (options.method === 'POST') posts++;
      return { ok: true, json: async () => ({ records: [] }) };
    } }) });
    assert.equal(posts, 1);
    assert.equal(db.rows.get(ref.path).mirrorState, 'Review');
  }
});
test('a remote creation that timed out is recovered by lookup without another creation', async () => {
  const { db, ref } = setup(); let posts = 0;
  await syncOrder({ db, orderRef: ref, env, logError: () => {}, fetchImpl: async (url, options) => {
    if (options.method === 'POST') { posts++; throw Object.assign(new Error(), { name: 'TimeoutError' }); }
    return { ok: true, json: async () => ({ records: [] }) };
  } });
  await reconcileOrders({ db, now: () => 1000000, sync: args => syncOrder({ ...args, env, fetchImpl: async (url, options) => {
    if (options.method === 'POST') posts++;
    return { ok: true, json: async () => ({ records: [{ id: 'rec-existing', fields: expectedFields(order) }] }) };
  } }) });
  assert.equal(posts, 1);
  const result = db.rows.get(ref.path);
  assert.equal(result.mirrorState, 'Synced');
  assert.equal(result.airtableRecordId, 'rec-existing');
  for (const [key, value] of Object.entries(order)) {
    if (key !== 'mirrorState') assert.deepEqual(result[key], value);
  }
});
test('lookup failures do not mark a creation as attempted', async () => {
  const { db, ref } = setup();
  await syncOrder({ db, orderRef: ref, env, logError: () => {}, fetchImpl: async () => ({ ok: false, status: 403 }) });
  assert.equal(db.rows.get(ref.path).mirrorState, 'Error');
  assert.equal(db.rows.get(ref.path).mirrorCreateAttempted, undefined);
  assert.equal(db.rows.get(ref.path).mirrorErrorStage, 'lookup');
});
test('read-back verifies every field, not merely the write response', async () => {
  for (const key of Object.keys(expectedFields(order))) {
    const { db, ref } = setup(); let saved;
    await syncOrder({ db, orderRef: ref, env, fetchImpl: async (url, options) => ({ ok: true, json: async () => options.method === 'POST' ? (saved = { ...JSON.parse(options.body).fields, [key]: 'wrong' }, { id: 'rec-one' }) : { records: saved ? [{ id: 'rec-one', fields: saved }] : [] } }) });
    assert.equal(db.rows.get(ref.path).mirrorState, 'Review');
    assert.equal(db.rows.get(ref.path).mirrorVerifiedVersion, undefined);
  }
});
test('duplicate output and missing output never count as verified', async () => {
  for (const copies of [0, 2]) {
    const { db, ref } = setup(); let saved;
    await syncOrder({ db, orderRef: ref, env, fetchImpl: async (url, options) => ({ ok: true, json: async () => options.method === 'POST' ? (saved = JSON.parse(options.body).fields, { id: 'rec-one' }) : { records: saved ? Array.from({ length: copies }, () => ({ id: 'rec-one', fields: saved })) : [] } }) });
    assert.equal(db.rows.get(ref.path).mirrorState, 'Review');
  }
});
test('explicit rate limiting is retried with a thirty-second delay', async () => {
  const { db, ref } = setup(); let limited = false, saved; const delays = [];
  await syncOrder({ db, orderRef: ref, env, sleepImpl: async ms => delays.push(ms), fetchImpl: async (url, options) => {
    if (!limited) { limited = true; return { ok: false, status: 429 }; }
    return { ok: true, json: async () => options.method === 'POST' ? (saved = JSON.parse(options.body).fields, { id: 'rec-one' }) : { records: saved ? [{ id: 'rec-one', fields: saved }] : [] } };
  } });
  assert.deepEqual(delays, [30000]); assert.equal(db.rows.get(ref.path).mirrorVerifiedVersion, 0);
});
test('reconciliation skips verified/recent work and caps automatic recovery attempts', async () => {
  const db = fakeDb();
  db.rows.set(`${root}/verified`, { ...order, mirrorState: 'Synced', mirrorVerifiedVersion: 0 });
  db.rows.set(`${root}/recent`, { ...order, createdAt: 950000 });
  db.rows.set(`${root}/exhausted`, { ...order, mirrorRecoveryAttempts: 3 });
  db.rows.set(`${root}/missed`, { ...order, mirrorCreateAttempted: true });
  const calls = [];
  const result = await reconcileOrders({ db, now: () => 1000000, sync: async ({ orderRef }) => calls.push(orderRef.id) });
  assert.equal(result.processed, 1); assert.deepEqual(calls, ['missed']);
  assert.equal(db.rows.get(`${root}/missed`).mirrorCreateAttempted, true);
  assert.equal(db.rows.get(`${root}/missed`).mirrorRecoveryAttempts, 1);
  assert.equal((await reconcileOrders({ db, now: () => 1000001, sync: async () => {} })).processed, 0);
});
test('staging tote recovery verifies its mapped answer after an accepted POST times out', async () => {
  const { db, ref } = setup();
  const target = { baseId: 'app00000000000001', tableId: 'tbl00000000000001' };
  await ref.update({
    gift: 'tote', airtableGiftValue: 'Canvas Tote', airtableTarget: target,
    coreAirtableValues: [{ column: 'Event mobile', value: order.phone }],
    customDetails: [{ column: 'Thread colour', value: 'Blue' }],
  });
  const testEnv = { ...env, AIRTABLE_BASE: target.baseId, AIRTABLE_TABLE: target.tableId };
  let posts = 0, row;
  async function fetchImpl(url, { method, body }) {
    assert.ok(url.includes(target.baseId + '/' + target.tableId));
    if (method === 'POST') {
      posts++;
      row = { id: 'rec-tote', fields: JSON.parse(body).fields };
      throw Object.assign(new Error('timeout after create'), { name: 'TimeoutError' });
    }
    if (method === 'PATCH') Object.assign(row.fields, JSON.parse(body).fields);
    return { ok: true, json: async () => ({ records: row ? [row] : [] }) };
  }
  const sync = args => syncOrder({ ...args, env: testEnv, fetchImpl, logError() {} });
  await sync({ db, orderRef: ref });
  assert.equal(db.rows.get(ref.path).mirrorState, 'Review');
  assert.equal(row.fields.Gift, 'Canvas Tote');
  assert.equal(row.fields['Event mobile'], order.phone);
  assert.equal(row.fields['Thread colour'], 'Blue');
  row.fields['Thread colour'] = 'Incorrect';
  await reconcileOrders({ db, now: () => 1000000, sync });
  assert.equal(db.rows.get(ref.path).mirrorCheck, 'Record mismatch');
  row.fields['Thread colour'] = 'Blue';
  await reconcileOrders({ db, now: () => 1400000, sync });
  assert.equal(db.rows.get(ref.path).mirrorState, 'Synced');
  assert.equal(posts, 1);
});
