const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createQueueHandler, paths, digest } = require('../firebase-functions/queue-service');
const { syncOrder } = require('../firebase-functions/airtable-mirror');
const { _test } = require('../firebase-functions/redemption');
const { fakeDb } = require('./fake-db');
const details = (email = 'guest@example.test') => ({ name: 'Jane Tan', company: 'Example', email, phone: '+65 9123 4567', gift: 'Travel Adaptor', decoration: 'Jane', font: 'segoe-print' });
const eventConfig = { ...require('../firebase-functions/event-config.json'), schedule: { ...require('../firebase-functions/event-config.json').schedule, year: 2026 }, trial: { enabled: true, id: 'boss-20261008', startsAt: '2026-10-08T03:00:00Z', expiresAt: '2026-10-11T16:00:00Z', capacity: 50 } };
function setup({ at = Date.parse('2026-10-20T02:00:00Z'), configOverride = eventConfig } = {}) {
  _test.resetRateLimit();
  const db = fakeDb();
  const handler = createQueueHandler({ getDb: () => db, eventConfig: configOverride, now: () => at, authFetch: async () => ({ ok: true, json: async () => ({ idToken: 'allowed', expiresIn: '3600' }) }), webApiKey: () => 'test-key', verifyToken: async token => {
    if (token === 'expired') throw new Error('Revoked');
    return { uid: 'staff-1', eventStaff: token === 'allowed' ? 'nuvei' : 'other', email_verified: token !== 'unverified' };
  } });
  const call = async (action, payload = {}, token) => {
    const result = await handler({ httpMethod: 'POST', body: JSON.stringify({ action, ...(action === 'create-redemption' ? { reviewConfirmed: true } : {}), ...payload }), clientAddress: 'test', headers: token ? { authorization: `Bearer ${token}` } : {} });
    return { ...JSON.parse(result.body), httpStatus: result.statusCode };
  };
  let phoneCounter = 1000000;
  return { db, call, setTime: value => { at = Date.parse(value); }, create: (email, requestId = randomUUID()) => call('create-redemption', { requestId, redemption: { ...details(email), phone: email ? `+659${String(phoneCounter++).padStart(7, '0')}` : '+6591234567' } }) };
}
test('legacy designs keep their presentation and show checkout dates and products in both views', async()=>{
  const {db,call,setTime,create}=setup();
  const draft={version:2,pages:[{id:'welcome',copy:{description:'Welcome to the rehearsal'}}],
    event:{start:'',end:'',variants:[{id:'sample',name:'Sample gift',daily:1,total:1}]}};
  const saved=await call('save-studio',{draft,revision:''},'allowed');
  assert.equal(saved.httpStatus,200);
  const head=db.rows.get(paths.root+'/studio/published');
  delete head.rosterPublished;
  delete head.studioDates;
  head.rules=[];
  const staff=await call('load-studio',{},'allowed');
  const guest=await call('get-live-design');
  assert.equal(staff.revision,saved.revision);
  assert.equal(staff.draft.event.start,'2026-10-20');
  assert.equal(guest.design.event.end,'2026-10-21');
  assert.deepEqual(staff.draft.event.variants.map(v=>v.name),['Travel Adaptor']);
  assert.deepEqual(guest.design.event.variants.map(v=>v.id),(await call('get-availability')).products.map(p=>p.id));
  assert.deepEqual(guest.design.pages,draft.pages);
  const edited=staff.draft;
  edited.event.start='2026-12-10';edited.event.end='2026-12-11';
  edited.event.dateFixed=false;
  edited.pages[0].copy.description='Collect your personalised gift';
  edited.event.variants[0].description='New adaptor description';
  const res=await call('save-studio',{revision:saved.revision,draft:edited},'allowed');
  assert.equal(res.httpStatus,200);
  const published=(await call('get-live-design')).design;
  assert.deepEqual(published.pages,edited.pages);
  assert.equal(published.event.start,edited.event.start);
  assert.equal(published.event.variants[0].description,edited.event.variants[0].description);
  assert.equal((await call('get-availability')).eventClosed,true);
  setTime('2026-12-10T02:00:00Z');
  const receipt=await create('studio-view@example.test');
  assert.equal(receipt.httpStatus,201);
  const order=[...db.rows.entries()].find(([path])=>path.includes('/orders/'))[1];
  const fields=require('../firebase-functions/airtable-mirror').expectedFields(order);
  assert.equal(published.event.variants[0].name,'Travel Adaptor');
  assert.equal(fields.Gift,published.event.variants[0].name.toLowerCase());
  assert.equal(fields.Ticket,receipt.ticket);
  assert.equal(order.eventDay,published.event.start);
  assert.equal(order.isTest,undefined);
});

test('unlocked Studio dates can change, invalid edits preserve the publication, and clearing dates closes checkout',async()=>{
  const {call,setTime}=setup();
  const gift={id:'tote',name:'Canvas Tote',daily:2,total:4};
  const draft={version:2,pages:[{id:'welcome'}],event:{variants:[gift],start:'2027-01-01',end:'2027-01-02'}};
  const save=revision=>call('save-studio',{draft,revision},'allowed');
  const first=await save('');
  assert.equal(first.httpStatus,200);
  draft.event.end='2026-12-31';
  assert.equal((await save(first.revision)).httpStatus,422);
  assert.equal((await call('get-live-design')).design.event.end,'2027-01-02');
  draft.event.start='2027-02-01';draft.event.end='2027-02-02';
  const second=await save(first.revision);
  assert.equal(second.httpStatus,200);
  assert.deepEqual((await call('get-availability')).dates,{start:draft.event.start,end:draft.event.end});
  assert.equal((await call('load-studio',{},'allowed')).draft.event.dateFixed,false);
  assert.equal((await call('get-live-design')).design.event.variants[0].name,'Canvas Tote');
  draft.event.start='';draft.event.end='';
  assert.equal((await save(second.revision)).httpStatus,200);
  setTime('2026-10-09T04:00:00Z');
  assert.equal((await call('get-availability')).eventClosed,true);
  assert.equal((await call('get-live-design')).design.event.start,'');
  const order=await call('create-redemption',{requestId:randomUUID(),redemption:{...details(),gift:'Canvas Tote'}});
  assert.equal(order.code,'event-closed');
});

test('simultaneous last-unit submissions produce one order and one reservation', async () => {
  const { db, create } = setup();
  db.rows.set(`${paths.root}/inventory/adaptor`, { capacity: 1, reserved: 0 });
  const results = await Promise.all([create('a@example.test'), create('b@example.test')]);
  assert.deepEqual(results.map(result => result.httpStatus).sort(), [201, 409]);
  assert.equal(results.find(result => result.httpStatus === 409).code, 'sold-out');
  assert.equal(db.rows.get(`${paths.root}/inventory/adaptor`).reserved, 1);
  assert.equal([...db.rows.keys()].filter(path => path.includes('/orders/')).length, 1);
});
test('retry after a lost response returns the same reference without consuming stock', async () => {
  const { db, call } = setup();
  const payload = { requestId: randomUUID(), redemption: details() };
  const first = await call('create-redemption', payload);
  const retry = await call('create-redemption', payload);
  assert.equal(first.httpStatus, 201); assert.equal(retry.httpStatus, 200);
  assert.equal(retry.ticket, first.ticket); assert.equal(retry.trackingToken, first.trackingToken);
  assert.equal(db.rows.get(`${paths.root}/inventory/adaptor`).reserved, 1);
  const conflict = await call('create-redemption', { ...payload, redemption: { ...payload.redemption, decoration: 'Mark' } });
  assert.equal(conflict.code, 'request-conflict');
});
test('normalised emails cannot claim another gift on day two even with a different phone', async () => {
  const { call, setTime, db } = setup();
  assert.equal((await call('create-redemption', { requestId: randomUUID(), redemption: details() })).httpStatus, 201);
  setTime('2026-10-21T02:00:00Z');
  assert.equal((await call('create-redemption', { requestId: randomUUID(), redemption: { ...details(' GUEST@EXAMPLE.TEST '), phone: '+6591234568' } })).code, 'duplicate-email');
  assert.equal(db.rows.get(`${paths.root}/inventory/adaptor`).reserved, 1);
  assert.equal(db.rows.has(`${paths.root}/inventory/adaptor-2026-10-21`), false);
});

test('concurrent submissions of the same email reserve one gift only', async () => {
  const { db, call } = setup();
  const results = await Promise.all([
    call('create-redemption', { requestId: randomUUID(), redemption: details() }),
    call('create-redemption', { requestId: randomUUID(), redemption: { ...details('GUEST@EXAMPLE.TEST'), phone: '+6591234568' } }),
  ]);
  assert.deepEqual(results.map(result => result.httpStatus).sort(), [201, 409]);
  assert.equal(results.find(result => result.httpStatus === 409).code, 'duplicate-email');
  assert.equal(db.rows.get(`${paths.root}/inventory/adaptor`).reserved, 1);
  assert.equal([...db.rows.keys()].filter(path => path.includes('/orders/')).length, 1);
});

test('bad engraving and request references never reserve stock', async () => {
  const { db, call } = setup();
  for (const payload of [{ requestId: '-'.repeat(36), redemption: details() }, { requestId: randomUUID(), redemption: { ...details(), decoration: '王明' } }]) assert.equal((await call('create-redemption', payload)).httpStatus, 422);
  assert.equal(db.rows.size, 0);
});
test('staff access requires verified, event-authorised, non-revoked identity', async () => {
  const { call } = setup();
  for (const [token, status] of [[undefined, 401], ['expired', 401], ['other', 403], ['unverified', 403], ['allowed', 200]]) assert.equal((await call('staff-list-orders', {}, token)).httpStatus, status);
  assert.equal((await call('staff-sign-in', { email: 'staff@example.test', password: 'test-only' })).idToken, 'allowed');
});
test('every staff mutation rejects missing, revoked, wrong-event and unverified accounts without database writes', async () => {
  const { db, call } = setup();
  const before = [...db.rows.entries()];
  for (const action of ['staff-update-status', 'staff-retry-sms', 'staff-retry-sync']) {
    for (const [token, expected] of [[undefined, 401], ['expired', 401], ['other', 403], ['unverified', 403]]) {
      const result = await call(action, { orderId: 'a'.repeat(64), status: 'Ready', version: 0 }, token);
      assert.equal(result.httpStatus, expected, `${action}: ${token || 'anonymous'}`);
      assert.deepEqual([...db.rows.entries()], before);
    }
  }
});
test('staff changes are ordered, conflict-checked and audited; tracking exposes no personal data', async () => {
  const { db, call, create } = setup();
  const receipt = await create();
  const id = digest('guest@example.test');
  const update = (status, version) => call('staff-update-status', { orderId: id, status, version }, 'allowed');
  assert.equal((await update('Collected', 0)).httpStatus, 422);
  assert.equal((await update('Decorating', 0)).status, 'Decorating');
  assert.equal((await update('Ready', 0)).httpStatus, 409);
  assert.equal((await update('Ready', 1)).version, 2);
  assert.equal(db.rows.get(`${paths.root}/orders/${id}`).smsState, 'Pending');
  assert.equal((await update('Ready', 1)).version, 2);
  assert.equal((await update('Collected', 2)).version, 3);
  assert.equal((await update('Collected', 2)).version, 3);
  assert.equal([...db.rows.keys()].filter(path => path.includes('/audit/')).length, 3);
  const tracked = await call('get-order-status', { trackingToken: receipt.trackingToken });
  assert.deepEqual(Object.keys(tracked).sort(), ['httpStatus', 'status', 'ticket']);
  assert.equal(tracked.status, 'Collected');
  assert.equal((await call('get-order-status', { trackingToken: receipt.ticket })).httpStatus, 404);
});
const mirrorEnv = { AIRTABLE_TOKEN: 'test', AIRTABLE_BASE: 'base', AIRTABLE_TABLE: 'table' };
test('19 October test expires at Singapore midnight and real day one opens with separate entitlement and stock', async () => {
  const current = { ...eventConfig, trial: { enabled: false, id: 'boss-20261019', startsAt: '2026-10-18T16:00:00Z', expiresAt: '2026-10-19T16:00:00Z', capacity: 50 } };
  assert.equal(current.trial.id, 'boss-20261019');
  const { db, call, create, setTime } = setup({ at: Date.parse('2026-10-19T15:59:59Z'), configOverride: { ...current, trial: { ...current.trial, enabled: true } } });
  const availability = await call('get-availability');
  assert.equal(availability.eventDay, 'trial-boss-20261019');
  assert.equal(availability.products[0].remaining, 50);
  assert.equal((await create('today@example.test')).httpStatus, 201);
  assert.equal(db.rows.get(`${paths.root}/orders/${digest('boss-20261019:today@example.test')}`).isTest, true);
  assert.equal(db.rows.has(`${paths.root}/inventory/adaptor`), false);
  setTime('2026-10-19T16:00:00Z');
  const live = await call('get-availability');
  assert.equal(live.eventDay, '2026-10-20');
  assert.equal(live.products[0].remaining, 50);
  assert.equal((await create('today@example.test')).httpStatus, 201);
  assert.equal(db.rows.get(`${paths.root}/orders/${digest('today@example.test')}`).isTest, undefined);
  assert.equal(db.rows.get(`${paths.root}/inventory/adaptor`).reserved, 1);
  assert.equal(db.rows.get(`${paths.root}/inventory/trial-boss-20261019-adaptor`).reserved, 1);
});
test('closing the current trial early blocks test orders but not the real event opening', async () => {
  const current = { ...eventConfig, trial: { enabled: false, id: 'boss-20261019', startsAt: '2026-10-18T16:00:00Z', expiresAt: '2026-10-19T16:00:00Z', capacity: 50 } };
  assert.equal(current.trial.enabled, false);
  const { db, call, create, setTime } = setup({ at: Date.parse('2026-10-19T04:00:00Z'), configOverride: current });
  assert.equal((await call('get-availability')).eventClosed, true);
  assert.equal((await create('closed@example.test')).code, 'event-closed');
  assert.equal(db.rows.size, 0);
  setTime('2026-10-19T16:00:00Z');
  assert.equal((await call('get-availability')).products[0].remaining, 50);
  assert.equal((await create('closed@example.test')).httpStatus, 201);
});
test('28 October preparation isolates stock and labels Airtable records, staying open beyond midnight until disabled', async () => {
  const current = require('../firebase-functions/event-config.json');
  const { db, create, call, setTime } = setup({ at: Date.parse('2026-10-28T04:00:00Z'), configOverride: current });
  const realStock = { capacity: 100, reserved: 60 };
  db.rows.set(`${paths.root}/inventory/adaptor`, { ...realStock });
  const realOrderPath = `${paths.root}/orders/${digest('prep@example.test')}`;
  db.rows.set(realOrderPath, { email: 'prep@example.test', status: 'Collected', isTest: false });
  assert.equal((await call('get-availability')).eventDay, 'trial-prep-20261028');
  assert.equal((await call('get-availability')).products[0].remaining, 50);
  assert.equal((await create('prep@example.test')).httpStatus, 201);
  const testRef = db.doc(`${paths.root}/orders/${digest('prep-20261028:prep@example.test')}`);
  assert.equal(db.rows.get(testRef.path).isTest, true);
  assert.equal(db.rows.get(testRef.path).trialId, 'prep-20261028');
  assert.deepEqual(db.rows.get(`${paths.root}/inventory/adaptor`), realStock);
  assert.equal(db.rows.get(realOrderPath).status, 'Collected');
  let saved;
  await syncOrder({ db, orderRef: testRef, env: mirrorEnv, fetchImpl: async (url, options) => ({ ok: true, json: async () => options.method === 'POST' ? (saved = JSON.parse(options.body).fields, { id: 'rec-prep' }) : { records: saved ? [{ id: 'rec-prep', fields: saved }] : [] } }) });
  assert.equal(saved.Name, 'Jane Tan — TEST - NOT A GIFT ORDER');
  assert.equal(db.rows.get(testRef.path).mirrorState, 'Synced');
  setTime('2026-10-28T16:00:00Z');
  assert.equal((await call('get-availability')).eventClosed, false);
  assert.equal((await create('after-midnight@example.test')).httpStatus, 201);
  setTime('2030-01-01T04:00:00Z');
  assert.equal((await call('get-availability')).eventDay, 'trial-prep-20261028');
  assert.equal((await create('future@example.test')).httpStatus, 201);
  assert.deepEqual(db.rows.get(`${paths.root}/inventory/adaptor`), realStock);
  const closed = setup({ at: Date.parse('2030-01-01T04:00:00Z'), configOverride: { ...current, trial: { ...current.trial, enabled: false } } });
  assert.equal((await closed.call('get-availability')).eventClosed, true);
  assert.equal((await closed.create('disabled@example.test')).code, 'event-closed');
  assert.equal(closed.db.rows.size, 0);
});

test('temporary customer trial saves normal orders without touching event stock or email entitlement', async () => {
  const { db, create, call, setTime } = setup({ at: Date.parse('2026-10-08T04:00:00Z') });
  assert.equal((await call('get-availability')).eventClosed, false);
  const trial = await create('boss@example.test');
  assert.equal(trial.httpStatus, 201);
  const id = digest('boss-20261008:boss@example.test');
  assert.equal(db.rows.get(`${paths.root}/orders/${id}`).isTest, true);
  assert.equal(db.rows.has(`${paths.root}/inventory/adaptor`), false);
  assert.equal(db.rows.has(`${paths.root}/inventory/adaptor-2026-10-20`), false);
  assert.equal((await create('BOSS@EXAMPLE.TEST')).code, 'duplicate-email');
  assert.equal((await call('staff-list-orders', {}, 'allowed')).orders[0].isTest, true);
  for (const [status, version] of [['Decorating', 0], ['Ready', 1], ['Collected', 2]]) {
    assert.equal((await call('staff-update-status', { orderId: id, status, version }, 'allowed')).httpStatus, 200);
  }
  assert.equal(db.rows.get(`${paths.root}/orders/${id}`).smsState, 'Pending');
  setTime('2026-10-20T02:00:00Z');
  assert.equal((await create('boss@example.test')).httpStatus, 201);
  assert.equal(db.rows.get(`${paths.root}/inventory/adaptor`).reserved, 1);
});

test('temporary trial expires automatically and replay after expiry does not reserve another unit', async () => {
  const { db, call, create, setTime } = setup({ at: Date.parse('2026-10-08T04:00:00Z') });
  const payload = { requestId: randomUUID(), redemption: details() };
  const first = await call('create-redemption', payload);
  setTime('2026-10-11T16:00:00Z');
  assert.equal((await call('get-availability')).eventClosed, true);
  assert.equal((await create('other@example.test')).code, 'event-closed');
  assert.equal((await call('create-redemption', payload)).ticket, first.ticket);
  assert.equal(db.rows.get(`${paths.root}/inventory/trial-boss-20261008-adaptor`).reserved, 1);
});

test('disabled or malformed temporary trial fails closed', async () => {
  for (const patch of [{ enabled: false }, { expiresAt: 'invalid' }, { expiresAt: undefined }, { openEnded: 'true', expiresAt: undefined }, { openEnded: true }, { openEnded: true, expiresAt: undefined, startsAt: 'invalid' }, { capacity: 1000 }, { id: '../unsafe' }]) {
    const { create, db } = setup({ at: Date.parse('2026-10-08T04:00:00Z'), configOverride: { ...eventConfig, trial: { ...eventConfig.trial, ...patch } } });
    assert.equal((await create()).code, 'event-closed');
    assert.equal(db.rows.size, 0);
  }
});

test('temporary trial mirrors into the existing Airtable test-only filter', async () => {
  const { db, create } = setup({ at: Date.parse('2026-10-08T04:00:00Z') });
  await create('boss@example.test');
  let saved;
  await syncOrder({ db, orderRef: db.doc(`${paths.root}/orders/${digest('boss-20261008:boss@example.test')}`), env: mirrorEnv,
    fetchImpl: async (url, options) => ({ ok: true, json: async () => options.method === 'POST' ? (saved = JSON.parse(options.body).fields, { id: 'rec-trial' }) : { records: saved ? [{ id: 'rec-trial', fields: saved }] : [] } }) });
  assert.equal(saved.Name, 'Jane Tan — TEST - NOT A GIFT ORDER');
  assert.equal(saved.Decoration, 'Jane');
  assert.equal(saved.Font, 'Segoe Print');
});
test('only authorised staff can requeue an SMS that has never been attempted', async () => {
  const { db, create, call } = setup(); await create();
  const id = digest('guest@example.test'); const ref = db.doc(`${paths.root}/orders/${id}`);
  await ref.update({ status: 'Ready', smsState: 'Blocked' });
  assert.equal((await call('staff-retry-sms', { orderId: id })).httpStatus, 401);
  assert.equal((await call('staff-retry-sms', { orderId: id }, 'allowed')).queued, true);
  await ref.update({ smsState: 'Review', smsAttempted: true });
  assert.equal((await call('staff-retry-sms', { orderId: id }, 'allowed')).httpStatus, 409);
  await ref.update({ smsState: 'Blocked' });
  assert.equal((await call('staff-retry-sms', { orderId: id }, 'allowed')).httpStatus, 409);
});
test('first day capped at fifty and at most one hundred total', async () => {
  const { db, create, call, setTime } = setup();
  for (let i = 0; i < 50; i++) assert.equal((await create(`day1-${i}@example.test`)).httpStatus, 201);
  assert.equal((await create('overflow1@example.test')).code, 'sold-out');
  assert.equal((await call('get-availability')).products[0].remaining, 0);
  setTime('2026-10-20T16:00:00Z'); // Midnight in Singapore starts day two.
  assert.equal((await call('get-availability')).eventDay, '2026-10-21');
  assert.equal((await call('get-availability')).products[0].remaining, 50);
  for (let i = 0; i < 50; i++) assert.equal((await create(`day2-${i}@example.test`)).httpStatus, 201);
  assert.equal((await create('overflow2@example.test')).code, 'sold-out');
  assert.equal(db.rows.get(`${paths.root}/inventory/adaptor`).reserved, 100);
});

test('a sixty-customer concurrent wave accepts exactly fifty gifts on each event day', async () => {
  const { db, create, setTime } = setup();
  for (const day of [20, 21]) {
    setTime(`2026-10-${day}T02:00:00Z`);
    const results = await Promise.all(Array.from({ length: 60 }, (_, index) => create(`wave-${day}-${index}@example.test`)));
    assert.equal(results.filter(result => result.httpStatus === 201).length, 50);
    assert.equal(results.filter(result => result.code === 'sold-out').length, 10);
    assert.equal(db.rows.get(`${paths.root}/inventory/adaptor-2026-10-${day}`).reserved, 50);
  }
  assert.equal(db.rows.get(`${paths.root}/inventory/adaptor`).reserved, 100);
});

test('fifty concurrent submissions for the same email consume exactly one gift', async () => {
  const { db, create } = setup();
  const results = await Promise.all(Array.from({ length: 50 }, () => create('wave-same@example.test')));
  assert.equal(results.filter(result => result.httpStatus === 201).length, 1);
  assert.equal(results.filter(result => result.code === 'duplicate-email').length, 49);
  assert.equal(db.rows.get(`${paths.root}/inventory/adaptor`).reserved, 1);
  assert.equal([...db.rows.keys()].filter(path => path.includes('/orders/')).length, 1);
});
test('unused first-day stock increases the second-day allocation', async () => {
  const { create, call, setTime } = setup(); await create();
  setTime('2026-10-21T02:00:00Z');
  assert.equal((await call('get-availability')).products[0].remaining, 99);
});

test('forty first-day gifts leave sixty on day two, including legacy daily stock', async () => {
  const { db, create, call, setTime } = setup();
  for (let i = 0; i < 40; i++) assert.equal((await create(`roll1-${i}@example.test`)).httpStatus, 201);
  setTime('2026-10-20T16:00:00Z');
  db.rows.set(`${paths.root}/inventory/adaptor-2026-10-21`, { capacity: 50, reserved: 0 });
  assert.equal((await call('get-availability')).products[0].remaining, 60);
  const results = await Promise.all(Array.from({ length: 65 }, (_, i) => create(`roll2-${i}@example.test`)));
  assert.equal(results.filter(r => r.httpStatus === 201).length, 60);
  assert.equal(results.filter(r => r.code === 'sold-out').length, 5);
  assert.equal(db.rows.get(`${paths.root}/inventory/adaptor`).reserved, 100);
  assert.equal((await call('get-availability')).products[0].remaining, 0);
});

test('day two can use all hundred if day one has no orders', async () => {
  const { call, setTime } = setup();
  setTime('2026-10-21T02:00:00Z');
  assert.equal((await call('get-availability')).products[0].remaining, 100);
});
test('concurrent requests for the last daily unit reserve only one gift', async () => {
  const { db, create } = setup();
  db.rows.set(`${paths.root}/inventory/adaptor-2026-10-20`, { capacity: 50, reserved: 49 });
  const results = await Promise.all([create('a@example.test'), create('b@example.test')]);
  assert.deepEqual(results.map(result => result.httpStatus).sort(), [201, 409]);
  assert.equal(db.rows.get(`${paths.root}/inventory/adaptor-2026-10-20`).reserved, 50);
});
test('unconfirmed event year fails closed; outside event dates cannot reserve stock', async () => {
  const missingYear = setup({ configOverride: { ...eventConfig, schedule: { ...eventConfig.schedule, year: null } } });
  assert.equal((await missingYear.create()).code, 'event-unconfigured');
  assert.equal((await missingYear.call('get-availability')).httpStatus, 503);
  assert.equal(missingYear.db.rows.size, 0);
  const outside = setup({ at: Date.parse('2026-10-19T15:59:59Z') });
  assert.equal((await outside.create()).code, 'event-closed');
  assert.equal((await outside.call('get-availability')).eventClosed, true);
  assert.equal(outside.db.rows.size, 0);
});
test('an old successful request can be retried on another day without using more stock', async () => {
  const { call, setTime, db } = setup();
  const payload = { requestId: randomUUID(), redemption: details() };
  const first = await call('create-redemption', payload);
  setTime('2026-10-22T02:00:00Z');
  const retry = await call('create-redemption', payload);
  assert.equal(retry.ticket, first.ticket); assert.equal(retry.httpStatus, 200);
  assert.equal(db.rows.get(`${paths.root}/inventory/adaptor`).reserved, 1);
});
test('different emails with the same contact number are allowed; unchecked review is rejected', async () => {
  const { call, db } = setup();
  assert.equal((await call('create-redemption', { requestId: randomUUID(), redemption: details(), reviewConfirmed: false })).code, 'review-required');
  assert.equal(db.rows.size, 0);
  assert.equal((await call('create-redemption', { requestId: randomUUID(), redemption: details() })).httpStatus, 201);
  assert.equal((await call('create-redemption', { requestId: randomUUID(), redemption: details('other@example.test') })).httpStatus, 201);
});
test('top-only engraving accepts longer names and saves the full customer text', async () => {
  const { db, call } = setup();
  const result = await call('create-redemption', { requestId: randomUUID(), redemption: { ...details(), decoration: 'Catherine' } });
  assert.equal(result.httpStatus, 201);
  const order = db.rows.get(`${paths.root}/orders/${digest('guest@example.test')}`);
  assert.equal(order.decorationBottom, undefined);
  assert.equal(order.decoration, 'Catherine');
});
test('any submitted bottom engraving is rejected before reserving stock', async () => {
  const { db, call } = setup();
  for (const bottom of [null, '', 'ABCDE', 'ABCDEF', '123', 'A B']) {
    assert.equal((await call('create-redemption', { requestId: randomUUID(), redemption: { ...details(), decorationBottom: bottom } })).httpStatus, 422);
  }
  assert.equal(db.rows.size, 0);
});
test('duplicate mirror deliveries create only one Airtable copy', async () => {
  const { db, create } = setup(); await create();
  const orderRef = db.doc(`${paths.root}/orders/${digest('guest@example.test')}`);
  let posts = 0;
  let saved;
  const fetchImpl = async (url, options) => ({ ok: true, json: async () => options.method === 'POST' ? (posts++, saved = JSON.parse(options.body).fields, { id: 'rec-test' }) : { records: saved ? [{ id: 'rec-test', fields: saved }] : [] } });
  await Promise.all([syncOrder({ db, orderRef, fetchImpl, env: mirrorEnv }), syncOrder({ db, orderRef, fetchImpl, env: mirrorEnv })]);
  assert.equal(posts, 1); assert.equal(db.rows.get(orderRef.path).mirrorState, 'Synced');
});
test('Airtable creation and updates use Engraving for the internal Decorating status', async () => {
  const { db, create } = setup(); await create();
  const orderRef = db.doc(`${paths.root}/orders/${digest('guest@example.test')}`);
  await orderRef.update({ status: 'Decorating' });
  const sent = [];
  let saved;
  const fetchImpl = async (url, options) => {
    if (options.body) sent.push({ method: options.method, fields: JSON.parse(options.body).fields });
    if (options.method === 'POST') saved = JSON.parse(options.body).fields;
    if (options.method === 'PATCH') saved = { ...saved, ...JSON.parse(options.body).fields };
    return { ok: true, json: async () => options.method === 'POST' ? { id: 'rec-test' } : { records: saved ? [{ id: 'rec-test', fields: saved }] : [] } };
  };
  await syncOrder({ db, orderRef, fetchImpl, env: mirrorEnv });
  await orderRef.update({ mirrorState: 'Pending', version: 1 });
  await syncOrder({ db, orderRef, fetchImpl, env: mirrorEnv });
  assert.equal(sent[0].fields.Status, 'Engraving');
  assert.equal(sent[1].method, 'PATCH');
  assert.deepEqual(sent[1].fields, { Status: 'Engraving' });
  assert.equal(db.rows.get(orderRef.path).status, 'Decorating');
});

test('uncertain Airtable writes enter review and recheck without posting twice', async () => {
  const { db, call, create } = setup(); await create();
  const orderRef = db.doc(`${paths.root}/orders/${digest('guest@example.test')}`);
  let posts = 0;
  const fetchImpl = async (url, options) => { if (options.method === 'POST') { posts++; throw new Error('Lost response'); } return { ok: true, json: async () => ({ records: [] }) }; };
  await syncOrder({ db, orderRef, fetchImpl, env: mirrorEnv });
  assert.equal(db.rows.get(orderRef.path).mirrorState, 'Review');
  await call('staff-retry-sync', { orderId: orderRef.id }, 'allowed');
  await syncOrder({ db, orderRef, fetchImpl, env: mirrorEnv });
  assert.equal(posts, 1); assert.equal(db.rows.get(orderRef.path).mirrorState, 'Review');
});
test('stalled sync recovery waits two minutes and preserves uncertain-create guard', async () => {
  const { db, call, create } = setup(); await create();
  const ref = db.doc(`${paths.root}/orders/${digest('guest@example.test')}`);
  const at = Date.parse('2026-10-20T02:00:00Z');
  await ref.update({ mirrorState: 'Processing', mirrorStartedAt: at, mirrorCreateAttempted: true });
  assert.equal((await call('staff-retry-sync', { orderId: ref.id }, 'allowed')).httpStatus, 409);
  await ref.update({ mirrorStartedAt: at - 121000 });
  assert.equal((await call('staff-retry-sync', { orderId: ref.id }, 'allowed')).queued, true);
  assert.equal(db.rows.get(ref.path).mirrorCreateAttempted, true);
});

test('added guest questions flow to mapped Airtable columns; removed ones disappear only on new orders',async()=>{
  const address={id:'department',label:'Department?',airtableColumn:'Department',required:true};
  const optional={id:'shirt',label:'Shirt size',airtableColumn:'Shirt size',required:false};
  const {db,call}=setup({configOverride:{...eventConfig,detailFields:[address,optional]}});
  const submit={requestId:randomUUID(),redemption:details(),customDetails:{department:'  Retail  ',shirt:''}};
  assert.equal((await call('create-redemption',submit)).httpStatus,201);
  assert.equal((await call('create-redemption',submit)).httpStatus,200);
  assert.equal((await call('create-redemption',{...submit,customDetails:{department:'Corporate'}})).code,'request-conflict');
  assert.equal((await call('create-redemption',{...submit,requestId:randomUUID(),customDetails:{department:'Retail',status:'Ready'}})).code,'invalid-custom-details');
  assert.equal((await call('create-redemption',{...submit,requestId:randomUUID(),customDetails:{department:''}})).code,'invalid-custom-details');
  const captured=[];
  const rows=new Map();
  const fetchImpl=async (url,options)=>{
    if(!options.method){
      const formula=new URL(url).searchParams.get('filterByFormula');
      const records=[...rows.values()].filter(row=>formula===`{Ticket}="${row.fields.Ticket}"`);
      return {ok:true,json:async()=>({records})};
    }
    const fields=JSON.parse(options.body).fields;
    captured.push([options.method,fields]);
    const id=options.method==='POST'?'rec'+(rows.size+1):new URL(url).pathname.split('/').at(-1);
    if(options.method==='PATCH')assert.ok(rows.has(id));
    rows.set(id,{id,fields:{...rows.get(id)?.fields,...fields}});
    return {ok:true,json:async()=>({id})};
  };
  const env={AIRTABLE_TOKEN:'sample-only',AIRTABLE_BASE:'fake-base',AIRTABLE_TABLE:'fake-table'};
  const mirror=email=>syncOrder({db,orderRef:db.doc(`${paths.root}/orders/${digest(email)}`),fetchImpl,env});
  await mirror('guest@example.test');
  assert.equal(captured[0][1].Department,'Retail');
  assert.equal(captured[0][1]['Shirt size'],undefined);

  const removedHandler=createQueueHandler({getDb:()=>db,authFetch:async()=>{throw Error('No network');},now:()=>Date.parse('2026-10-20T02:00:00Z'),
    eventConfig:{...eventConfig,detailFields:[optional]}});
  const email='guest-after-removal@example.test';
  const result=await removedHandler({httpMethod:'POST',clientAddress:'test-removed',
    body:JSON.stringify({action:'create-redemption',reviewConfirmed:true,requestId:randomUUID(),redemption:details(email),customDetails:{shirt:'M'}})});
  assert.equal(result.statusCode,201);
  await mirror(email);
  assert.equal(captured[1][1].Department,undefined);
  assert.equal(captured[1][1]['Shirt size'],'M');
  assert.equal(db.rows.get(`${paths.root}/orders/${digest('guest@example.test')}`).customDetails[0].value,'Retail');
  await call('staff-update-status',{orderId:digest('guest@example.test'),version:0,status:'Decorating'},'allowed');
  await mirror('guest@example.test');
  assert.deepEqual(captured[2],['PATCH',{Status:'Engraving'}]);
  assert.equal(rows.size,2);
  assert.equal(db.rows.get(paths.root+'/orders/'+digest('guest@example.test')).mirrorState,'Synced');
  assert.ok(captured.every(([method])=>['POST','PATCH'].includes(method)));
});

test('operational details cannot reuse a core Airtable field or share a column',()=>{
  const {approvedDetailFields,publicDetailFields}=require('../firebase-functions/detail-fields');
  const field={id:'dietary',label:'Dietary preference',airtableColumn:'Notes'};
  assert.throws(()=>approvedDetailFields([{...field,airtableColumn:'Status'}]));
  assert.throws(()=>approvedDetailFields([field,{...field,id:'extra',airtableColumn:'notes'}]));
  assert.deepEqual(publicDetailFields([field]),[{id:'dietary',label:'Dietary preference',required:false}]);
});

test('a confirmed gift list retains its identity while live edits change checkout', async()=>{
  const cfg=structuredClone(eventConfig);
  cfg.products[0].detailFields=[{id:'thread',label:'Thread',airtableColumn:'Thread colour'}];
  const {call}=setup({configOverride:cfg});
  const gift={id:'adaptor',name:'Travel Adaptor',total:1,daily:1,fontNames:['Georgia'],
    detailFields:[{id:'thread',label:'Choose thread',required:true,airtableColumn:'Thread colour'}]};
  const draft={version:2,pages:[{id:'welcome'}],event:{dateFixed:true,start:'2026-10-20',end:'2026-10-21',variants:[gift]}};
  const save=revision=>call('save-studio',{revision,draft},'allowed');
  const first=await save('');
  assert.equal(first.httpStatus,200);
  const order=(email,answers)=>call('create-redemption',{requestId:randomUUID(),redemption:{...details(email),font:'georgia'},customDetails:answers});
  assert.equal((await order('one@example.test',{})).httpStatus,422);
  assert.equal((await order('one@example.test',{thread:'Gold'})).httpStatus,201);
  assert.equal((await call('get-availability')).products[0].remaining,0);
  gift.total=3;gift.daily=2;
  const next=await save(first.revision);
  assert.equal(next.httpStatus,200);
  assert.equal((await call('get-availability')).products[0].remaining,1);
  assert.equal((await order('two@example.test',{thread:'Silver'})).httpStatus,201);
  draft.event.dateFixed=false;draft.event.variants=[];
  assert.equal((await save(next.revision)).httpStatus,409);
});

test('confirmed dates control real orders, roster and cumulative allocations', async()=>{
  const cfg=structuredClone(eventConfig);
  cfg.trial={...cfg.trial,openEnded:true,expiresAt:null};
  cfg.products.push({...cfg.products[0],id:'retired',name:'Retired gift'});
  const {db,call,setTime,create}=setup({configOverride:cfg});
  const gift={id:'adaptor',name:'Travel Adaptor',total:30,daily:10};
  const draft={version:2,pages:[{id:'welcome'}],event:{dateFixed:true,start:'2026-12-31',end:'2027-01-02',variants:[gift,{id:'tote',name:'Tote',daily:4,total:8}]}};
  assert.equal((await call('save-studio',{draft,revision:''},'allowed')).httpStatus,200);
  setTime('2026-12-30T15:59:59Z');
  assert.equal((await create('early@example.test')).code,'event-closed');
  setTime('2026-12-30T16:00:00Z');
  const availability=()=>call('get-availability');
  assert.deepEqual((await availability()).products,[{id:'adaptor',remaining:10},{id:'tote',remaining:4}]);
  const removed=await call('create-redemption',{requestId:randomUUID(),redemption:{...details(),gift:'Retired gift'}});
  assert.equal(removed.code,'gift-removed');
  for(let i=0;i<6;i++) assert.equal((await create('guest'+i+'@example.test')).httpStatus,201);
  const order=[...db.rows].find(([key])=>key.includes('/orders/'))[1];
  assert.equal(order.eventDay,'2026-12-31');
  assert.ok(!order.isTest);
  setTime('2026-12-31T16:00:00Z');
  assert.deepEqual((await availability()).products,[{id:'adaptor',remaining:14},{id:'tote',remaining:8}]);
  const tote=await call('create-redemption',{requestId:randomUUID(),redemption:{...details('tote@example.test'),gift:'Tote'}});
  assert.equal(tote.httpStatus,201);
  setTime('2027-01-02T16:00:00Z');
  assert.equal((await availability()).eventClosed,true);
  assert.equal((await create('late@example.test')).code,'event-closed');
});
