const {stagingOnly}=require('./airtable-template-setup');
const {mirrorDetailValues,validColumn}=require('./detail-fields');
const settings = require('./integration-config.json').airtable;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function expectedFields(order) {
    const mappedCore=order.airtableTarget&&Array.isArray(order.coreAirtableValues)?Object.fromEntries(order.coreAirtableValues.slice(0,4)
      .filter(v=>validColumn(v?.column)&&typeof v.value==='string'&&v.value.length<=254).map(v=>[v.column,v.value])):{};
    return { ...mappedCore, ...mirrorDetailValues(order), Name: order.isTest ? `${order.name} — TEST - NOT A GIFT ORDER` : order.name, ...(order.company?{Company:order.company}:{}), Email: order.email, Phone: order.phone, Gift: order.airtableTarget?order.airtableGiftValue:order.gift, Decoration: order.decoration, Font: order.font, Ticket: order.ticket, Status: order.status === 'Decorating' ? 'Engraving' : order.status };
}
async function syncOrder({ db, orderRef, fetchImpl = fetch, env = process.env, sleepImpl = sleep, logError = entry => console.warn(JSON.stringify(entry)) }) {
  let createStarted = false;
  let recordId;
  let stage = 'configuration';
  const order = await db.runTransaction(async tx => {
    const snap = await tx.get(orderRef);
    if (!snap.exists || snap.data().mirrorState !== 'Pending') return null;
    tx.update(orderRef, { mirrorState: 'Processing', mirrorStartedAt: Date.now() });
    return snap.data();
  });
  if (!order) return;
  try {
    if (!env.AIRTABLE_TOKEN) throw new Error('Missing configuration');
    if (order.airtableTarget) {
      stagingOnly(order.airtableTarget.baseId,order.airtableTarget.tableId);
      if(env.AIRTABLE_BASE!==order.airtableTarget.baseId||env.AIRTABLE_TABLE!==order.airtableTarget.tableId)
        throw Error('Staging order target does not match the configured mirror.');
    }
    const url = `https://api.airtable.com/v0/${encodeURIComponent(env.AIRTABLE_BASE || settings.baseId)}/${encodeURIComponent(env.AIRTABLE_TABLE || settings.tableId)}`;
    const headers = { Authorization: `Bearer ${env.AIRTABLE_TOKEN}`, 'Content-Type': 'application/json' };
    const request = async (target, options = {}) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const result = await fetchImpl(target, { ...options, headers, redirect: 'error', signal: AbortSignal.timeout(8000) });
        // Explicit throttling means no write was accepted. Timeouts are NOT retried.
        if (result.status === 429 && attempt === 0) { await sleepImpl(30000); continue; }
        if (!result.ok) {
          const error = new Error('Airtable request failed');
          error.airtableStatus = result.status;
          // Only definite request rejections release the create guard.
          // Server errors and network failures can occur after a remote write.
          error.creationRejected = options.method === 'POST' &&
            [400, 401, 403, 404, 413, 422, 429].includes(result.status);
          throw error;
        }
        return result.json();
      }
    };
    recordId = order.airtableRecordId;
    if (!recordId) {
      stage = 'lookup';
      const params = new URLSearchParams({ maxRecords: '2', filterByFormula: `{Ticket}="${order.ticket}"` });
      const found = await request(`${url}?${params}`);
      if (!Array.isArray(found.records)) throw new Error('Invalid mirror result');
      if (found.records.length > 1) { await orderRef.update({ mirrorState: 'Review', mirrorCheck: 'Duplicate records' }); return; }
      recordId = found.records[0]?.id;
      if (!recordId && order.mirrorCreateAttempted) { await orderRef.update({ mirrorState: 'Review', mirrorCheck: 'Unconfirmed creation attempt' }); return; }
    }
    const airtableStatus = order.status === 'Decorating' ? 'Engraving' : order.status;
    const fields = expectedFields(order);
    if (!recordId) {
      // A timed-out POST may have succeeded remotely. Never blindly repeat it.
      await orderRef.update({ mirrorCreateAttempted: true });
      createStarted = true;
      stage = 'create';
      const typecast=(typeof order.pendingGiftChoice==='string' && order.pendingGiftChoice===fields.Gift) ||
        order.airtableTarget?.giftMode==='singleSelect'&&order.airtableTarget.pendingGiftChoices?.includes(order.airtableGiftValue);
      const created = await request(url, { method: 'POST', body: JSON.stringify({ fields,...(typecast?{typecast:true}:{}) }) });
      if (typeof created.id !== 'string') throw new Error('Missing record reference');
      recordId = created.id;
      // Preserve the returned ID even if the subsequent verification fails.
      await orderRef.update({ airtableRecordId: recordId });
    } else {
      stage = 'update';
      await request(`${url}/${encodeURIComponent(recordId)}`, { method: 'PATCH', body: JSON.stringify({ fields: { Status: airtableStatus } }) });
    }
    stage = 'verify';
    const check = await request(`${url}?${new URLSearchParams({ maxRecords: '2', filterByFormula: `{Ticket}="${order.ticket}"` })}`);
    const matching = check.records?.length === 1 && check.records[0].id === recordId &&
      Object.entries(fields).every(([key, value]) => (check.records[0].fields?.[key] ?? '') === (value ?? ''));
    if (!matching) { await orderRef.update({ mirrorState: 'Review', mirrorCheck: 'Record mismatch' }); return; }
    await db.runTransaction(async tx => {
      const current = await tx.get(orderRef);
      tx.update(orderRef, { airtableRecordId: recordId, syncedVersion: order.version, mirrorVerifiedVersion: order.version, mirrorVerifiedAt: Date.now(), mirrorRecoveryAttempts: 0, mirrorCheck: 'Verified', mirrorState: current.data().version === order.version ? 'Synced' : 'Pending' });
    });
  } catch (error) {
    const rejected = createStarted && !recordId && error.creationRejected === true;
    const uncertain = createStarted && !recordId && !rejected;
    // Persist only safe diagnostic categories, never provider bodies, tokens,
    // URLs, exception messages or customer fields.
    const diagnostic = {
      mirrorErrorStage: stage,
      mirrorErrorStatus: Number.isInteger(error.airtableStatus) ? error.airtableStatus : null,
      mirrorErrorKind: error.airtableStatus ? 'http' :
        ['TimeoutError', 'AbortError'].includes(error.name) ? 'timeout' : 'request_or_processing',
      mirrorErrorAt: Date.now(),
    };
    await orderRef.update({
      ...diagnostic, mirrorState: uncertain ? 'Review' : 'Error',
      mirrorCheck: uncertain ? 'Unconfirmed creation attempt' : 'Sync failed',
      ...(rejected ? { mirrorCreateAttempted: false } : {}),
    });
    logError({ event: 'airtable_sync_failed', ...diagnostic, uncertainCreation: uncertain, confirmedRejection: rejected });
  }
}
module.exports = { syncOrder, expectedFields };
