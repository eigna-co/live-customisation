const {stagingOnly}=require('./airtable-template-setup');
const {mirrorDetailValues,validColumn}=require('./detail-fields');
const settings = require('./integration-config.json').airtable;
async function syncOrder({ db, orderRef, fetchImpl = fetch, env = process.env }) {
  let createStarted = false;
  let recordId;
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
      const result = await fetchImpl(target, { ...options, headers, signal: AbortSignal.timeout(8000) });
      if (!result.ok) throw new Error('Airtable request failed');
      return result.json();
    };
    recordId = order.airtableRecordId;
    if (!recordId) {
      const params = new URLSearchParams({ maxRecords: '2', filterByFormula: `{Ticket}="${order.ticket}"` });
      const found = await request(`${url}?${params}`);
      if (!Array.isArray(found.records)) throw new Error('Invalid mirror result');
      if (found.records.length > 1) { await orderRef.update({ mirrorState: 'Review' }); return; }
      recordId = found.records[0]?.id;
      if (!recordId && order.mirrorCreateAttempted) { await orderRef.update({ mirrorState: 'Review' }); return; }
    }
    const airtableStatus = order.status === 'Decorating' ? 'Engraving' : order.status;
    const mappedCore=order.airtableTarget&&Array.isArray(order.coreAirtableValues)?Object.fromEntries(order.coreAirtableValues.slice(0,4)
      .filter(v=>validColumn(v?.column)&&typeof v.value==='string'&&v.value.length<=254).map(v=>[v.column,v.value])):{};
    const fields = { ...mappedCore, ...mirrorDetailValues(order), Name: order.isTest ? `${order.name} — TEST - NOT A GIFT ORDER` : order.name, ...(order.company?{Company:order.company}:{}), Email: order.email, Phone: order.phone, Gift: order.airtableTarget?order.airtableGiftValue:order.gift, Decoration: order.decoration, Font: order.font, Ticket: order.ticket, Status: airtableStatus };
    if (!recordId) {
      // A timed-out POST may have succeeded remotely. Never blindly repeat it.
      await orderRef.update({ mirrorCreateAttempted: true });
      createStarted = true;
      const typecast=order.airtableTarget?.giftMode==='singleSelect'&&order.airtableTarget.pendingGiftChoices?.includes(order.airtableGiftValue);
      const created = await request(url, { method: 'POST', body: JSON.stringify({ fields,...(typecast?{typecast:true}:{}) }) });
      if (typeof created.id !== 'string') throw new Error('Missing record reference');
      recordId = created.id;
    } else {
      await request(`${url}/${encodeURIComponent(recordId)}`, { method: 'PATCH', body: JSON.stringify({ fields: { Status: airtableStatus } }) });
    }
    await db.runTransaction(async tx => {
      const current = await tx.get(orderRef);
      tx.update(orderRef, { airtableRecordId: recordId, syncedVersion: order.version, mirrorState: current.data().version === order.version ? 'Synced' : 'Pending' });
    });
  } catch {
    await orderRef.update({ mirrorState: createStarted && !recordId ? 'Review' : 'Error' });
  }
}
module.exports = { syncOrder };
