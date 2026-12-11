const test=require('node:test');
const assert=require('node:assert/strict');
const {exportOrdersPage}=require('../firebase-functions/airtable-export');
const {createQueueHandler}=require('../firebase-functions/queue-service');

test('Excel export needs staff authentication and rejects the guest endpoint',async()=>{
  const request={httpMethod:'POST',headers:{},body:JSON.stringify({action:'staff-export-airtable'})};
  const options={getDb(){throw Error('unexpected DB read')},authFetch:async()=>{},exportAirtable(){throw Error('unexpected export')}};
  for(const [endpoint,expected] of [['guest',404],['staff-save',401]]){
    const handler=createQueueHandler({...options,studioEndpoint:endpoint});
    assert.equal((await handler(request)).statusCode,expected);
  }
});

test('Excel export reads schema and paginated records by field ID',async()=>{
  const table=process.env.AIRTABLE_TABLE || require('../firebase-functions/integration-config.json').airtable.tableId;
  const calls=[];
  const send=async(target,opts)=>{
    const url=new URL(target);
    calls.push(url);
    assert.equal(opts.headers.Authorization,'Bearer rehearsal');
    const body=url.pathname.includes('/meta/')?{tables:[{id:table,fields:[{id:'f',name:'Gift',type:'singleLineText'}]}]}:
      url.searchParams.has('offset')?{records:[]}:{records:[{id:'r',fields:{f:'Tote'}}],offset:'next/page'};
    return {ok:true,json:async()=>body};
  };
  const first=await exportOrdersPage({}, {}, 'rehearsal',send);
  const last=await exportOrdersPage({offset:first.offset},{},'rehearsal',send);
  assert.equal(first.columns[0].name,'Gift');
  assert.equal(first.records[0].fields.f,'Tote');
  assert.equal(last.offset,undefined);
  assert.equal(calls.length,3);
  assert.equal(calls[2].searchParams.get('offset'),'next/page');
  assert.equal(calls[2].searchParams.get('returnFieldsByFieldId'),'true');
  await assert.rejects(exportOrdersPage({}, {}, 'rehearsal',async()=>({ok:false,status:403})));
});
