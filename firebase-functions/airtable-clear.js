const {exportOrdersPage} = require('./airtable-export');
const settings = require('./integration-config.json').airtable;

async function checkOrClearOrders({digest, remove, reuseIds}, config, token, send = fetch) {
  if (!/^[a-f0-9]{64}$/.test(digest)) return {current:false};
  const {snapshotDigest} = await import('./orders-snapshot.mjs');
  let offset, columns;
  const records = new Map(), cursors = new Set();
  do {
    const page = await exportOrdersPage({offset}, config, token, send);
    columns ??= page.columns;
    for (const record of page.records) {
      if (records.has(record.id)) return {current:false};
      records.set(record.id, record);
    }
    offset = page.offset;
    if (offset && cursors.has(offset)) throw Error('Repeated page');
    cursors.add(offset);
  } while (offset);
  if (digest !== await snapshotDigest(columns, records.values())) return {current:false};
  if (remove && !records.size && Array.isArray(reuseIds)) {
    const reusable=columns.filter(col=>col.studioQuestion && reuseIds.includes(col.id)).map(({id,name})=>({id,name}));
    return {current:true,count:0,reusable};
  }
  if (!remove || !records.size) return {current:true,count:records.size};
  // Delete only reviewed IDs. A later insertion can never join this batch.
  const ids = [...records.keys()].sort().slice(0,10);
  const base = process.env.AIRTABLE_BASE || settings.baseId;
  const table = process.env.AIRTABLE_TABLE || settings.tableId;
  const url = new URL('https://api.airtable.com/v0/'+encodeURIComponent(base)+'/'+encodeURIComponent(table));
  for (const id of ids) url.searchParams.append('records[]',id);
  const response = await send(url,{method:'DELETE',headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error('Clear failed');
  const result = await response.json();
  if (result.records?.length !== ids.length || !ids.every(id => result.records.some(row => row.id===id && row.deleted===true))) throw Error('Unconfirmed deletion');
  return {current:true,deleted:ids};
}
module.exports = {checkOrClearOrders};
