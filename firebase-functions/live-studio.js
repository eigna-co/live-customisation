const {createHash}=require('node:crypto');
const {gzipSync,gunzipSync}=require('node:zlib');
const {compileRules}=require('./studio-rules');
const defaultConfig=require('./event-config.json');
const {confirmedDates}=require('./event-dates');
const LIMIT=8*1024*1024;
const CHUNK=512*1024;
async function saveStudio(db,root,{draft,revision},fail,config=defaultConfig,checkStudioSchema){
  if(typeof revision!=='string'||draft?.version!==2||!Array.isArray(draft.pages)||!draft.pages.length||
     !Array.isArray(draft.event?.variants))fail(400,'Invalid studio template.');
  const fixed=draft.event.dateFixed===true;
  const roster=JSON.stringify(draft.event.variants.map(v=>[v.id,v.name,v.code??'']));
  let rules;
  try{rules=compileRules(draft.event.variants,config);}catch(error){fail(422,error.message);}
  let studioDates=null;
  if(fixed || draft.event.start || draft.event.end){
    try{studioDates=confirmedDates(draft.event.start,draft.event.end);}
    catch(error){fail(422,error.message);}
  }
  if(fixed&&(!rules.length||rules.length!==draft.event.variants.length))
    fail(422,'Match the gift list to the approved live catalogue before fixing the event date.');
  const json=JSON.stringify(draft);
  if(Buffer.byteLength(json)>LIMIT)fail(413,'The template exceeds 8 MB.');
  const next=createHash('sha256').update(json).digest('hex');
  const bytes=gzipSync(json);
  const head=db.doc(root+'/studio/published');
  const parts=Math.ceil(bytes.length/CHUNK);
  const before=await head.get();
  const prior=before.data()??{revision:''};
  if(prior.resetting)fail(409,'Finish the event reset before publishing.');
  if(prior.revision!==revision && prior.revision!==next)fail(409,'Reload the latest saved event before publishing.');
  if(prior.fixedRoster && (!fixed||prior.fixedRoster!==roster||prior.fixedDates!==JSON.stringify([draft.event.start,draft.event.end])))fail(409,'The confirmed dates and gift list are locked.');
  const reusable=prior.reusable??[];
  const leaseId=reusable.length?require('node:crypto').randomUUID():null;
  if(leaseId)await db.runTransaction(async tx=>{
    const current=(await tx.get(head)).data();
    if(current?.resetting || current?.revision!==prior.revision || current.schemaLease?.expires>Date.now())
      fail(409,'Another event change is in progress. Reload Studio and try again.');
    tx.update(head,{schemaLease:{id:leaseId,expires:Date.now()+180000}});
  });
  try {
  let warnings=[], spareColumns=[];
  if(checkStudioSchema){
    try{warnings=await checkStudioSchema(rules,config,prior.rules??[],reusable,columns=>{spareColumns=columns;});}catch(error){fail(422,error.message);}
  }
  const response={revision:next,...(warnings.length?{warnings}:{})};
  return await db.runTransaction(async tx=>{
    const snap=await tx.get(head);
    const current=snap.exists?snap.data():{revision:'',parts:0};
    if(leaseId && current.schemaLease?.id!==leaseId)fail(409,'Reload the current event before publishing.');
    if(current.resetting)fail(409,'Finish the event reset before publishing.');
    if(current.fixedRoster&&(!fixed||current.fixedRoster!==roster||current.fixedDates!==JSON.stringify([draft.event.start,draft.event.end])))
      fail(409,'The confirmed dates and gift list are locked.');
    if(current.revision===next&&current.studioDates!==undefined&&current.rosterPublished&&JSON.stringify(current.rules)===JSON.stringify(rules))return response;
    if(current.revision!==revision&&current.revision!==next)fail(409,'Another staff member saved a newer version. Export your edits before reopening the editor.');
    for(let i=0;i<parts;i++)tx.set(db.doc(head.path+'/parts/'+i),{data:bytes.subarray(i*CHUNK,(i+1)*CHUNK)});
    for(let i=parts;i<current.parts;i++)tx.delete(db.doc(head.path+'/parts/'+i));
    tx.set(head,{...(current.roundId?{roundId:current.roundId}:{}),...(!fixed && spareColumns.length?{reusable:spareColumns}:{}),orderSequence:current.orderSequence??0,revision:next,parts,rules,studioDates,rosterPublished:true,...(fixed?{fixedRoster:roster,fixedDates:JSON.stringify([draft.event.start,draft.event.end])}:{})});
    return response;
  });
  } finally {
    if(leaseId)await db.runTransaction(async tx=>{
      const current=(await tx.get(head)).data();
      if(current?.schemaLease?.id===leaseId)tx.update(head,{schemaLease:null});
    });
  }
}
async function loadStudio(db,root,includeRules=false){
  const head=db.doc(root+'/studio/published');
  return db.runTransaction(async tx=>{
    const snap=await tx.get(head);
    if(!snap.exists)return {revision:'',draft:null};
    const {revision,parts}=snap.data();
    if(!parts)return {revision:revision??'',draft:null,studioDates:snap.data().studioDates};
    const chunks=await Promise.all(Array.from({length:parts},(_,i)=>tx.get(db.doc(head.path+'/parts/'+i))));
    return {revision,...(includeRules?{studioDates:snap.data().studioDates,fixedDates:snap.data().fixedDates,rules:snap.data().rules??[],rosterPublished:snap.data().rosterPublished===true}:{}),draft:JSON.parse(gunzipSync(Buffer.concat(chunks.map(s=>Buffer.from(s.data().data))),{maxOutputLength:LIMIT}).toString())};
  });
}
function guestDesign(d){
  if(!d)return null;
  const {name,start,end,variants}=d.event;
  return {version:2,pages:d.pages,guestTheme:d.guestTheme,wallpaper:d.wallpaper,event:{name,start,end,
    variants:variants.map(({id,name,code,photo,colour,method,imageFit,photoBackdrop,engravingPlacement,description,inputLabel,inputPlaceholder})=>
      ({id,name,code,photo,colour,method,imageFit,photoBackdrop,engravingPlacement,description,inputLabel,inputPlaceholder}))}};
}
module.exports={loadStudio,saveStudio,guestDesign};
