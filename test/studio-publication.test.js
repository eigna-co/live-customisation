const test=require('node:test');
const assert=require('node:assert/strict');
const {checkStudioSchema}=require('../firebase-functions/studio-schema');
const {inclusiveDays,confirmedDates,confirmedWindow,remainingStock}=require('../firebase-functions/event-dates');

test('stock accrues across Singapore dates without exceeding total',()=>{
  const dates=confirmedDates('2026-12-31','2027-01-02');
  assert.equal(inclusiveDays(dates.start,dates.end),3);
  assert.equal(confirmedWindow(Date.parse('2026-12-30T15:59:59Z'),dates,'Asia/Singapore'),null);
  assert.deepEqual(confirmedWindow(Date.parse('2026-12-31T16:00:00Z'),dates,'Asia/Singapore'),{day:'2027-01-01',dayNumber:2,isTest:false});
  assert.equal(remainingStock({total:30,daily:10,dayNumber:2},{capacity:30,reserved:6},{}),14);
  assert.equal(remainingStock({total:21,daily:10,dayNumber:3},{capacity:21,reserved:6},{}),15);
  assert.equal(remainingStock({total:100,daily:10,dayNumber:3},{capacity:100,reserved:20},{}),10);
  assert.throws(()=>confirmedDates('2026-02-30','2026-03-01'));
});
test('saving a gift creates its answer column, rechecks it, and preserves its mapping on rename',async()=>{
  const env={AIRTABLE_BASE:'appT',AIRTABLE_TABLE:'tblT',AIRTABLE_TOKEN:'stub'};
  const fields=['Name','Company','Email','Phone','Gift','Decoration','Font','Ticket','Status'].map(name=>({name,type:'singleLineText'}));
  const calls=[];
  let allow=true;
  const fetchImpl=async(url,opt)=>{
    calls.push(opt.method);
    if(opt.method==='POST'){
      if(!allow)return {ok:false,status:403};
      fields.push(JSON.parse(opt.body));
    }
    return {ok:true,json:async()=>({tables:[{id:'tblT',fields:fields.map(f=>({...f}))}]})};
  };
  const field={id:'tote-notes',label:'Notes',airtableColumn:'Guest - Tote Notes'};
  const rule={id:'tote',name:'Tote',fonts:[{name:'Georgia'}],detailFields:[field]};
  const config={products:[]},options={env,fetchImpl};
  assert.deepEqual(await checkStudioSchema([rule],config,[],options),[]);
  assert.deepEqual(calls,['GET','POST','GET']);
  field.label='Special instructions';
  field.airtableColumn='Guest - New label';
  await checkStudioSchema([rule],config,[],options);
  assert.equal(field.airtableColumn,'Guest - Tote Notes');
  assert.equal(calls.filter(c=>c==='POST').length,1);
  allow=false;
  rule.detailFields.push({id:'tote-size',label:'Size',airtableColumn:'Guest - Tote Size'});
  await assert.rejects(checkStudioSchema([rule],config,[],options),/Guest - Tote Size/);
  assert.equal(rule.detailFields.length,2);
  allow=true;
  const gift=fields.find(f=>f.name==='Gift');
  gift.type='singleSelect';
  gift.options={choices:[]};
  await checkStudioSchema([rule],config,[],options);
  assert.equal(rule.pendingGiftChoice,'tote');
  fields.find(f=>f.name==='Gift').type='formula';
  await assert.rejects(checkStudioSchema([rule],config,[],options),/Gift needs a writable/);
});

test('verified reset pool recycles Tote colour for Tumbler engraving by ID and preserves reserved fields',async()=>{
  const env={AIRTABLE_BASE:'appT',AIRTABLE_TABLE:'tblT',AIRTABLE_TOKEN:'stub'};
  const fields=['Name','Company','Email','Phone','Gift','Decoration','Font','Ticket','Status'].map(name=>({name,type:'singleLineText'}));
  const tote={id:'fldTote',name:'Bag colour',description:'[event-studio:bag-colour]',type:'singleLineText'};
  const reserved={...tote,id:'fldReserved',name:'Automation input',description:'[event-studio:automation]'};
  fields.push(reserved,tote);
  const field={id:'engraving',label:'Engraving',airtableColumn:'Engraving text'};
  const rule={id:'tumbler',name:'Tumbler',fonts:[],detailFields:[field]};
  let populated=true,patches=0;
  const options={env,reusable:[{id:tote.id,name:tote.name}],fetchImpl:async(url,req)=>{
    let result;
    if(url.includes('maxRecords'))result={records:populated?[{}]:[]};
    else if(req.method==='PATCH'){
      assert.ok(url.endsWith('/fields/fldTote'));
      Object.assign(tote,JSON.parse(req.body));patches++;result=tote;
    }else{
      assert.equal(req.method,'GET');
      result={tables:[{id:'tblT',fields:structuredClone(fields)}]};
    }
    return {ok:true,json:async()=>result};
  }};
  await assert.rejects(checkStudioSchema([rule],{products:[]},[],options),/empty/);
  assert.equal(patches,0);
  populated=false;
  await checkStudioSchema([rule],{products:[]},[],options);
  await checkStudioSchema([rule],{products:[]},[],options);
  assert.equal(patches,1);
  assert.equal(tote.name,'Engraving text');assert.equal(tote.description,'[event-studio:engraving]');
  assert.equal(reserved.name,'Automation input');
});
