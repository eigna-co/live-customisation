const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {fakeDb}=require('./fake-db');
const {createQueueHandler,paths}=require('../firebase-functions/queue-service');
const {exportOrdersPage}=require('../firebase-functions/airtable-export');
const {checkOrClearOrders}=require('../firebase-functions/airtable-clear');
const {reconcileOrders}=require('../firebase-functions/airtable-reconciliation');
const {checkStudioSchema}=require('../firebase-functions/studio-schema');
const {syncOrder}=require('../firebase-functions/airtable-mirror');
const {cleanDraft}=require('../src/template-model');
const config=require('../firebase-functions/event-config.json');
const table=process.env.AIRTABLE_TABLE||require('../firebase-functions/integration-config.json').airtable.tableId;

test('verified export closes the old event, unlocks Studio, and starts separate claims and stock',async()=>{
  const {snapshotDigest}=await import('../firebase-functions/orders-snapshot.mjs');
  const db=fakeDb(),rows=new Map();
  let at=Date.parse('2026-12-11T04:00:00Z');
  const names=['Name','Company','Email','Phone','Gift','Decoration','Font','Ticket','Status','Guest - Tote Colour','Guest - Tumbler Colour'];
  const columns=names.map((name,i)=>({name,id:'fld'+i,type:'singleLineText'}));
  columns[9].description="[event-studio:bag-colour]";
  const json=body=>({ok:true,json:async()=>body});
  async function send(target,options={}){
    const url=new URL(target);
    if(url.pathname.includes('/meta/')){
      if(options.method==='PATCH'){
        const col=columns.find(c=>c.id===url.pathname.split('/').at(-1));
        Object.assign(col,JSON.parse(options.body));return json(col);
      }
      if(options.method==='POST'){
        const col={id:'fld'+columns.length,...JSON.parse(options.body)};columns.push(col);return json(col);
      }
      return json({tables:[{id:table,fields:structuredClone(columns)}]});
    }
    if(options.method==='DELETE'){
      const ids=url.searchParams.getAll('records[]');
      return json({records:ids.map(id=>({id,deleted:rows.delete(id)}))});
    }
    if(options.method==='POST'){
      const {fields}=JSON.parse(options.body),id='rec'+randomUUID();rows.set(id,fields);return json({id});
    }
    const ticket=url.searchParams.get('filterByFormula')?.match(/="([^"]+)"/)?.[1];
    const records=[...rows].filter(([,f])=>!ticket||f.Ticket===ticket).map(([id,fields])=>({
      id,fields:url.searchParams.has('returnFieldsByFieldId')?Object.fromEntries(columns.filter(c=>c.name in fields).map(c=>[c.id,fields[c.name]])):fields}));
    return json({records});
  }
  let publishPool;
  const options={checkStudioSchema:async(rules,config,previous,reusable,onSpareColumns)=>{publishPool=structuredClone(reusable);return checkStudioSchema(rules,config,previous,{reusable,onSpareColumns,fetchImpl:send,env:{AIRTABLE_TOKEN:'test',AIRTABLE_TABLE:table}});},getDb:()=>db,now:()=>at,verifyToken:async()=>({eventStaff:config.id,email_verified:true}),
    exportAirtable:(p,c)=>exportOrdersPage(p,c,'test',send),checkOrClearAirtable:(p,c)=>checkOrClearOrders(p,c,'test',send)};
  const guest=createQueueHandler({...options,studioEndpoint:'guest'}),staff=createQueueHandler({...options,studioEndpoint:'staff-save'});
  async function call(action,p={}){
    const handler=action==='save-studio'||['staff-export-airtable','staff-reset-event','staff-check-export'].includes(action)?staff:guest;
    const res=await handler({httpMethod:'POST',headers:{authorization:'Bearer test'},body:JSON.stringify({action,...p})});
    return {httpStatus:res.statusCode,...JSON.parse(res.body)};
  }
  const variants=['Tumbler','Tote'].map(name=>({id:name.toLowerCase(),name,total:50,daily:50,colour:'#224466',method:'Print',description:name+' design',
    inputLabel:'Your text',detailFields:[{id:name==='Tote'?'bag-colour':'colour',label:'Colour',required:true,airtableColumn:'Guest - '+name+' Colour'}]}));
  const draft={version:2,pages:[{id:'welcome',copy:{description:'Choose one gift'}}],event:{dateFixed:true,start:'2026-12-10',end:'2026-12-12',variants}};
  const save=(revision)=>call('save-studio',{draft,revision});
  assert.equal((await save('')).httpStatus,200);
  const order=(gift,email)=>call('create-redemption',{requestId:randomUUID(),reviewConfirmed:true,customDetails:{[variants.find(v=>v.name===gift).detailFields[0].id]:gift==='Tote'?'Green':'Blue'},
    redemption:{gift,email,name:'Rehearsal',company:'QA',phone:'+6591234567',decoration:'TEST',font:'segoe-print'}});
  const mirror=async()=>{
    const result=await reconcileOrders({db,now:()=>at+180000,sync:args=>syncOrder({...args,env:{AIRTABLE_TOKEN:'test'},fetchImpl:send})});return result.processed;
  };
  const backup=async()=>{
    const sheet=await call('staff-export-airtable');
    return {stamp:sheet.stamp,digest:await snapshotDigest(sheet.columns,sheet.records)};
  };
  const check=b=>call('staff-check-export',b);
  const clear=b=>call('staff-reset-event',{...b,confirmed:true,reuseIds:['fld9','fld0']});
  const first=await order('Tumbler','one@example.test');assert.equal(first.httpStatus,201);
  assert.equal(await mirror(),1);
  const old=await backup();assert.equal((await check(old)).current,true);
  const second=await order('Tote','two@example.test');assert.equal(second.httpStatus,201);
  assert.equal((await check(old)).current,false);assert.equal((await clear(old)).current,false);
  assert.equal(await mirror(),1);
  const fields=[...rows.values()];
  for(const [i,gift] of ['Tumbler','Tote'].entries()){
    const row=fields.find(f=>f.Ticket===[first,second][i].ticket);
    assert.equal(row.Gift,gift.toLowerCase());assert.equal(row.Email,['one@example.test','two@example.test'][i]);
    assert.equal(row['Guest - '+gift+' Colour'],gift==='Tote'?'Green':'Blue');
  }
  assert.ok((await call('staff-list-orders')).orders.every(o=>o.airtableVerified));
  const fresh=await backup();rows.set('manual',{Name:'New Airtable entry'});
  assert.equal((await check(fresh)).current,false);assert.equal((await clear(fresh)).current,false);
  assert.equal(rows.size,3);
  const latest=await backup();
  assert.equal((await call('staff-reset-event',{...latest,confirmed:false})).httpStatus,400);
  assert.equal(rows.size,3);
  assert.equal((await clear(latest)).deleted.length,3);
  assert.equal((await call('load-studio')).event.dateFixed,true);
  assert.equal((await call('get-availability')).eventClosed,true);
  assert.equal((await save((await call('load-studio')).revision)).httpStatus,409);
  const empty={...await backup(),stamp:latest.stamp};
  assert.equal((await check(empty)).current,true);
  assert.equal((await clear(empty)).unlocked,true);
  const unlocked=await call('load-studio');assert.equal(unlocked.event.dateFixed,false);assert.equal(unlocked.event.start,'');assert.equal(unlocked.draft,null);assert.equal((await call('get-live-design')).design,null);
  assert.equal((await call('get-availability')).eventClosed,true);
  draft.event={...draft.event,variants:[],start:'',end:'',dateFixed:false};
  draft.pages[0].copy.description='December gift collection';
  const designSave=await save(unlocked.revision);assert.equal(designSave.httpStatus,200);
  assert.equal((await call('get-live-design')).design.pages[0].copy.description,'December gift collection');
  variants[1].detailFields=[{id:'strap',label:'Strap colour',required:true,airtableColumn:'Guest - Tote Strap'}];
  draft.event.variants=variants;draft.event.dateFixed=true;
  draft.event.start='2026-12-13';draft.event.end='2026-12-15';
  assert.equal((await save(designSave.revision)).httpStatus,200);
  assert.deepEqual(publishPool,[{id:'fld9',name:'Guest - Tote Colour'}]);
  assert.equal((await clear(empty)).current,false);
  const design=cleanDraft((await call('get-live-design')).design);
  assert.deepEqual(design.event.variants.map(v=>[v.name,v.colour,v.inputLabel]),variants.map(v=>[v.name,v.colour,v.inputLabel]));
  assert.equal(design.event.start,'2026-12-13');assert.equal(design.event.end,'2026-12-15');
  at=Date.parse('2026-12-13T02:00:00Z');
  assert.deepEqual((await call('get-availability')).products.map(v=>v.remaining),[50,50]);
  assert.equal((await call('staff-list-orders')).orders.length,0);
  const nextT=await order('Tumbler','one@example.test');assert.equal(nextT.httpStatus,201);
  assert.equal((await order('Tote',' ONE@EXAMPLE.TEST ')).code,'duplicate-email');
  const nextB=await order('Tote','two@example.test');assert.equal(nextB.httpStatus,201);
  assert.equal(await mirror(),2);assert.equal(rows.size,2);
  assert.deepEqual(new Set([...rows.values()].map(r=>r.Ticket)),new Set([nextT.ticket,nextB.ticket]));
  assert.equal(columns.find(c=>c.id==='fld9').name,'Guest - Tote Strap');
  assert.equal(columns.length,names.length);
  for(const row of rows.values()){
    assert.equal(row['Guest - Tote Strap'],row.Gift==='tote'?'Green':undefined);
    assert.equal(row['Guest - Tumbler Colour'],row.Gift==='tumbler'?'Blue':undefined);
  }
  assert.deepEqual((await call('get-availability')).products.map(v=>v.remaining),[49,49]);
  const queue=await call('staff-list-orders');assert.equal(queue.orders.length,2);assert.ok(queue.orders.every(o=>o.airtableVerified));
});
