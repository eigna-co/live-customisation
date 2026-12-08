const assert=require('node:assert/strict');
const test=require('node:test');
const {randomUUID}=require('node:crypto');
const {setupAirtableTemplate}=require('../firebase-functions/airtable-template-setup');
const {createQueueHandler,paths,digest}=require('../firebase-functions/queue-service');
const {syncOrder}=require('../firebase-functions/airtable-mirror');
const {fakeDb}=require('./fake-db');
const live=require('../firebase-functions/event-config.json');
const {airtable}=require('../firebase-functions/integration-config.json');
const baseId='app'+'T'.repeat(14),tableId='tbl'+'T'.repeat(14);
const product={...live.products[0],id:'tote',name:'Canvas tote',airtableGiftValue:'Canvas tote'};
const config={...live,products:[...live.products,product]};
const draft={detailFields:[{id:'team',label:'Which team?',required:true}],event:{variants:[{name:'Canvas tote',daily:10,total:20}]}};
function stub(fieldType='singleSelect'){
  const calls=[];
  const fields=[{name:'Gift',type:fieldType,options:{choices:[{name:'Travel adaptor'}]}}];
  const fetchImpl=async (url,options)=>{
    calls.push([url,options.method??'GET']);
    if(!options.method)return {ok:true,json:async()=>({tables:[{id:tableId,fields}]})};
    assert.match(url,/\/fields$/);
    const field=JSON.parse(options.body);
    assert.equal(field.type,'singleLineText');
    fields.push(field);
    return {ok:true,json:async()=>field};
  };
  return {fields,fetchImpl,calls};
}
test('staging dry run plans new columns; apply creates once and preserves renamed or removed question history',async()=>{
  const wire=stub();
  const options={draft,config,baseId,tableId,token:'test-only',...wire};
  const dry=await setupAirtableTemplate(options);
  assert.deepEqual(dry.gift.newChoices,['Canvas tote']);
  assert.deepEqual(dry.products.map(x=>[x.id,x.dailyQuantity,x.quantity]),[['tote',10,20]]);
  assert.equal(dry.plan[0].airtableColumn,'Guest - Which team');
  assert.equal(dry.plan[0].action,'create');
  assert.deepEqual(wire.calls.map(x=>x[1]),['GET']);
  await setupAirtableTemplate({...options,apply:true});
  assert.deepEqual(wire.calls.map(x=>x[1]),['GET','GET','POST']);
  const renamed=await setupAirtableTemplate({...options,apply:true,draft:{...draft,detailFields:[{id:'team',label:'What is your department?'}]}});
  assert.equal(renamed.plan[0].action,'reuse');
  assert.equal(renamed.detailFields[0].airtableColumn,'Guest - Which team');
  const removed=await setupAirtableTemplate({...options,apply:true,draft:{...draft,detailFields:[]}});
  assert.deepEqual(removed.detailFields,[]);
  assert.equal(wire.fields[1].name,'Guest - Which team');
  assert.equal(wire.calls.filter(x=>x[1]!=='GET').length,1);
  await assert.rejects(()=>setupAirtableTemplate({...options,baseId:airtable.baseId,apply:true}),/never the live event/);
});
test('gift needs approval; mismatched columns block writes',async()=>{
  const wire=stub('singleLineText');
  const opt={draft,baseId,tableId,token:'test-only',...wire};
  const pending=await setupAirtableTemplate({...opt,config:live});
  assert.deepEqual(pending.gift.needsProductApproval,['Canvas tote']);
  await assert.rejects(()=>setupAirtableTemplate({...opt,config:live,apply:true}),/Approve the new products/);
  wire.fields.push({name:'Guest - Which team',type:'formula'});
  await assert.rejects(()=>setupAirtableTemplate({...opt,config,apply:true}),/different text column/);
  assert.ok(wire.calls.every(x=>x[1]==='GET'));
});
test('approved additional gift and new guest answer reach the staging order in one write',async()=>{
  const schema=stub();
  schema.fields.push({name:'Font',type:'singleLineText'});
  const edited={...draft,event:{variants:[{...draft.event.variants[0],fontNames:['Garamond']}]}};
  const setup=await setupAirtableTemplate({draft:edited,config,baseId,tableId,token:'test-only',...schema,apply:true});
  const db=fakeDb();
  const handler=createQueueHandler({getDb:()=>db,now:()=>Date.parse('2026-10-20T02:00:00Z'),
    authFetch:async()=>{throw Error('No external network');},
    eventConfig:{...config,products:setup.products,detailFields:setup.detailFields,airtableTarget:setup.airtableTarget}});
  const email='airtable-rehearsal@example.test';
  const request={action:'create-redemption',reviewConfirmed:true,requestId:randomUUID(),customDetails:{team:'Logistics'},
    redemption:{name:'Sample Guest',company:'Sample Co',email,phone:'+6598888777',gift:'Canvas tote',decoration:'Alex',font:product.personalisation.fonts[0].id}};
  const invalid=await handler({httpMethod:'POST',clientAddress:'airtable-test',body:JSON.stringify(request)});
  assert.ok(invalid.statusCode>=400);
  request.redemption.font='garamond';
  const result=await handler({httpMethod:'POST',clientAddress:'airtable-test',body:JSON.stringify(request)});
  assert.equal(result.statusCode,201);
  const orderRef=db.doc(paths.root+'/orders/'+digest(email));
  const captured=[];
  const run=(env)=>syncOrder({db,orderRef,env,fetchImpl:async (url,opts)=>{
    assert.ok(url.includes(baseId+'/'+tableId));
    if(!opts.method)return {ok:true,json:async()=>({records:[]})};
    captured.push(JSON.parse(opts.body));
    return {ok:true,json:async()=>({id:'recDemo'})};
  }});
  await run({AIRTABLE_TOKEN:'test-only'});
  assert.equal(captured.length,0);
  await orderRef.update({mirrorState:'Pending'});
  await run({AIRTABLE_TOKEN:'test-only',AIRTABLE_BASE:baseId,AIRTABLE_TABLE:tableId});
  assert.equal(captured.length,1);
  assert.equal(captured[0].fields['Guest - Which team'],'Logistics');
  assert.equal(captured[0].fields.Gift,'Canvas tote');
  assert.equal(captured[0].fields.Font,'Garamond');
  assert.equal(captured[0].typecast,true);
  assert.equal(db.rows.get(paths.root+'/inventory/tote').reserved,1);
  assert.equal(db.rows.get(paths.root+'/inventory/adaptor'),undefined);
});

test('legacy contact aliases are ignored and Company can be hidden without deleting history',async()=>{
  const schema=stub('singleLineText');
  schema.fields.push({name:'Phone',type:'phoneNumber'},{name:'Company',type:'singleLineText'});
  const changed={...draft,coreDetails:{name:{label:'Alias',airtableColumn:'Guest alias',hidden:true},email:{label:'Work contact',airtableColumn:'Email alias',hidden:true},phone:{label:'WhatsApp number',airtableColumn:'Event WhatsApp'},company:{hidden:true}}};
  const prepared=await setupAirtableTemplate({draft:changed,config,baseId,tableId,token:'test-only',...schema,apply:true});
  assert.deepEqual(prepared.plan.filter(f=>['phone','email','name'].includes(f.coreKey)),[]);
  assert.ok(!schema.fields.some(x=>x.name==='Event WhatsApp'));
  assert.ok(schema.fields.some(x=>x.name==='Phone'));
  assert.ok(schema.fields.some(x=>x.name==='Company'));
  const db=fakeDb();
  const handler=createQueueHandler({getDb:()=>db,now:()=>Date.parse('2026-10-20T02:00:00Z'),
    authFetch:async()=>{throw Error('No external network');},
    eventConfig:{...config,products:prepared.products,detailFields:prepared.detailFields,coreDetails:prepared.coreDetails,airtableTarget:prepared.airtableTarget}});
  const email='mapped-phone@example.test',phone='+6598877665';
  const request={action:'create-redemption',reviewConfirmed:true,requestId:randomUUID(),customDetails:{team:'Logistics'},
    redemption:{name:'Sample Guest',email,phone,gift:'Canvas tote',decoration:'Alex',font:product.personalisation.fonts[0].id}};
  const result=await handler({httpMethod:'POST',clientAddress:'airtable-rehearsal-core',body:JSON.stringify(request)});
  assert.equal(result.statusCode,201);
  const orderRef=db.doc(paths.root+'/orders/'+digest(email));let posted;
  await syncOrder({db,orderRef,env:{AIRTABLE_TOKEN:'test-only',AIRTABLE_BASE:baseId,AIRTABLE_TABLE:tableId},
    fetchImpl:async(_,opts)=>{if(!opts.method)return {ok:true,json:async()=>({records:[]})};
      posted=JSON.parse(opts.body).fields;return {ok:true,json:async()=>({id:'recTestCore'})};}});
  assert.equal(posted.Phone,phone);
  assert.equal(posted['Event WhatsApp'],undefined);
  assert.equal(posted.Name,'Sample Guest');
  assert.equal(posted.Email,email);
  assert.equal(posted['Guest alias'],undefined);
  assert.equal(posted['Email alias'],undefined);
  assert.equal(posted.Company,undefined);
  assert.equal(posted['Guest - Which team'],'Logistics');
  assert.ok(!(await orderRef.get()).data().company);
  const blocked=await handler({httpMethod:'POST',clientAddress:'airtable-rehearsal-core',body:JSON.stringify({...request,redemption:{...request.redemption,phone:'not a number'}})});
  assert.equal(blocked.statusCode,422);
});

test('an explicit new destination wins over a previously generated custom column; old columns remain',async()=>{
  const schema=stub('singleLineText'),opts={draft,config,baseId,tableId,token:'test-only',...schema,apply:true};
  const old=await setupAirtableTemplate(opts);
  const changed={...draft,detailFields:[{id:'team',label:'Crew',airtableColumn:'Event crew'}]};
  const fresh=await setupAirtableTemplate({...opts,draft:changed,config:{...config,detailFields:old.detailFields}});
  assert.equal(fresh.detailFields[0].airtableColumn,'Event crew');
  assert.deepEqual(schema.fields.map(f=>f.name),['Gift','Guest - Which team','Event crew']);
  const unchanged=await setupAirtableTemplate({...opts,draft:changed,config:{...config,detailFields:fresh.detailFields}});
  assert.equal(unchanged.plan[0].action,'reuse');
  const collision={...changed,coreDetails:{company:{label:'Company',airtableColumn:'Event crew'}}};
  await assert.rejects(()=>setupAirtableTemplate({...opts,draft:collision}),/Pick a different text column|Multiple guest questions/);
});

test('gift-specific fields validate only against that gift and mirror the chosen gift with its extra answers',async()=>{
  const schema=stub('singleLineText');
  const differentiated={...draft,detailFields:[],event:{variants:[
    {name:'Travel Adaptor',daily:10,total:20,inputLabel:'Initials to engrave'},
    {name:'Canvas tote',daily:10,total:20,inputLabel:'Name to print',inputPlaceholder:'Alex',engravingPlacement:{x:66,y:72,size:8,rotation:10},photo:'data:image/png;base64,AAAA',
      detailFields:[{id:'tote-thread',label:'Thread colour',airtableColumn:'Tote thread colour',required:true}]},
  ]}};
  const reviewed=await setupAirtableTemplate({draft:differentiated,config,baseId,tableId,token:'test-only',...schema,apply:true});
  assert.equal(reviewed.detailFields.length,0);
  assert.deepEqual(reviewed.products[1].engravingPlacement,{x:66,y:72,size:8,rotation:10});
  assert.equal(reviewed.products[1].engravingPreviewPhoto,'data:image/png;base64,AAAA');
  assert.equal(reviewed.products[0].engravingPlacement,undefined);
  assert.deepEqual(reviewed.products.map(p=>[p.inputLabel,p.detailFields.length]),[['Initials to engrave',0],['Name to print',1]]);
  assert.ok(schema.fields.some(f=>f.name==='Tote thread colour'));
  const db=fakeDb();
  const handler=createQueueHandler({getDb:()=>db,now:()=>Date.parse('2026-10-20T02:00:00Z'),
    authFetch:async()=>{throw Error('No external network');},eventConfig:{...config,products:reviewed.products,coreDetails:reviewed.coreDetails,
      detailFields:reviewed.detailFields,airtableTarget:reviewed.airtableTarget}});
  const email='gift-fields@example.test';
  const payload={action:'create-redemption',reviewConfirmed:true,redemption:{name:'Sample Guest',company:'Sample Co',email,phone:'+6598187623',decoration:'Alex',
    font:product.personalisation.fonts[0].id}};
  const submit=(gift,customDetails)=>handler({httpMethod:'POST',clientAddress:'gift-field-check',
    body:JSON.stringify({...payload,requestId:randomUUID(),redemption:{...payload.redemption,gift},customDetails})});
  assert.equal((await submit('Canvas tote',{})).statusCode,422);
  assert.equal((await submit('Travel Adaptor',{'tote-thread':'Red'})).statusCode,422);
  assert.equal((await submit('Canvas tote',{'tote-thread':'Red'})).statusCode,201);
  let posted;
  await syncOrder({db,orderRef:db.doc(paths.root+'/orders/'+digest(email)),
    env:{AIRTABLE_TOKEN:'test-only',AIRTABLE_BASE:baseId,AIRTABLE_TABLE:tableId},fetchImpl:async(_,opts)=>{
      if(!opts.method)return {ok:true,json:async()=>({records:[]})};
      posted=JSON.parse(opts.body).fields;
      return {ok:true,json:async()=>({id:'recGiftField'})};
    }});
  assert.equal(posted.Gift,'Canvas tote');
  assert.equal(posted.Decoration,'Alex');
  assert.equal(posted['Tote thread colour'],'Red');
});

test('staging plans missing font choices and preserves previously used choices',async()=>{
  const wire=stub();
  const field={name:'Font',type:'singleSelect',options:{choices:[{name:'Retired font'}]}};
  wire.fields.push(field);
  const input={draft:{...draft,event:{variants:[{...draft.event.variants[0],fontNames:['Georgia']}]}},config,baseId,tableId,token:'test-only',...wire};
  assert.deepEqual((await setupAirtableTemplate(input)).missingFonts,['Georgia']);
  await assert.rejects(setupAirtableTemplate({...input,apply:true}),/Register these Font choices/);
  field.options.choices.push({name:'Georgia'});
  const ready=await setupAirtableTemplate({...input,apply:true});
  assert.deepEqual(ready.missingFonts,[]);
  assert.deepEqual(ready.products[0].personalisation.fonts.map(f=>f.name),['Georgia']);
  assert.equal(field.options.choices[0].name,'Retired font');
});
