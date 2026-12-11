const test=require('node:test');
const assert=require('node:assert/strict');
const {checkOrClearOrders}=require('../firebase-functions/airtable-clear');
const table=require('../firebase-functions/integration-config.json').airtable.tableId;
test('a stale export cannot clear rows and later inserts are outside the delete batch',async()=>{
  const columns=[{id:'fld',name:'Name',type:'singleLineText'}];
  const rows=[{id:'rec1',fields:{fld:'One'}}];
  let deletes=0;
  async function send(url,options){
    let body;
    if(String(url).includes('/meta/'))body={tables:[{id:process.env.AIRTABLE_TABLE || table,fields:columns}]};
    else if(options.method==='DELETE'){
      deletes++;
      const ids=url.searchParams.getAll('records[]');
      assert.deepEqual(ids,['rec1']);
      rows.push({id:'rec2',fields:{fld:'Late order'}});
      rows.shift();body={records:ids.map(id=>({id,deleted:true}))};
    }else body={records:rows};
    return {ok:true,json:async()=>body};
  }
  const {snapshotDigest}=await import('../firebase-functions/orders-snapshot.mjs');
  const digest=await snapshotDigest(columns,rows);
  const run=(remove)=>checkOrClearOrders({digest,remove},{},'test',send);
  assert.deepEqual(await run(false),{current:true,count:1});
  rows[0].fields.fld='Edited';
  assert.deepEqual(await run(true),{current:false});
  assert.equal(deletes,0);
  rows[0].fields.fld='One';
  assert.deepEqual(await run(true),{current:true,deleted:['rec1']});
  assert.deepEqual(await run(true),{current:false});
  assert.equal(rows[0].id,'rec2');
});
