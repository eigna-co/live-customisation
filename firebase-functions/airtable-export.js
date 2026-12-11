const settings = require('./integration-config.json').airtable;

async function exportOrdersPage({offset}, config, token, send = fetch) {
  if (offset !== undefined && (typeof offset !== 'string' || !offset || offset.length > 1024))
    throw Error('Invalid export cursor.');
  const base = process.env.AIRTABLE_BASE || settings.baseId;
  const table = process.env.AIRTABLE_TABLE || settings.tableId;
  if (config.airtableTarget && (config.airtableTarget.baseId !== base || config.airtableTarget.tableId !== table))
    throw Error('Incorrect orders table.');
  async function read(url) {
    const response = await send(url, {headers:{Authorization:'Bearer '+token}, redirect:'error', signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('Airtable export failed.');
    return response.json();
  }
  let columns;
  if (!offset) {
    const schema = await read('https://api.airtable.com/v0/meta/bases/'+encodeURIComponent(base)+'/tables');
    columns = schema.tables.find(item => item.id === table)?.fields.map(field => ({id:field.id,name:field.name,type:field.type,...(/^\[event-studio:[^\]]+\]$/.test(field.description??'')?{studioQuestion:true}:{})}));
    if (!columns?.length) throw Error('Unable to read the orders table columns.');
  }
  const url = new URL('https://api.airtable.com/v0/'+encodeURIComponent(base)+'/'+encodeURIComponent(table));
  url.searchParams.set('pageSize','100');
  url.searchParams.set('returnFieldsByFieldId','true');
  url.searchParams.set('cellFormat','string');
  url.searchParams.set('timeZone','Asia/Singapore');
  url.searchParams.set('userLocale','en-sg');
  if (offset) url.searchParams.set('offset',offset);
  const page = await read(url);
  if (!Array.isArray(page.records)) throw Error('Incomplete Airtable response.');
  return {columns,records:page.records.map(row=>({id:row.id,fields:row.fields})),offset:page.offset};
}
module.exports = {exportOrdersPage};
