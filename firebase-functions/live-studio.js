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
  if(fixed&&(!/^\d{4}-\d{2}-\d{2}$/.test(draft.event.start)||!draft.event.end||draft.event.end<draft.event.start))
    fail(422,'Choose the event dates before fixing the gift list.');
  if(fixed){try{confirmedDates(draft.event.start,draft.event.end);}catch(error){fail(422,error.message);}}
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
  if(prior.revision!==revision && prior.revision!==next)fail(409,'Reload the latest saved event before publishing.');
  if(prior.fixedRoster && (!fixed||prior.fixedRoster!==roster||prior.fixedDates!==JSON.stringify([draft.event.start,draft.event.end])))fail(409,'The confirmed dates and gift list are locked.');
  let warnings=[];
  if(checkStudioSchema){
    try{warnings=await checkStudioSchema(rules,config,prior.rules??[]);}catch(error){fail(422,error.message);}
  }
  const response={revision:next,...(warnings.length?{warnings}:{})};
  return db.runTransaction(async tx=>{
    const snap=await tx.get(head);
    const current=snap.exists?snap.data():{revision:'',parts:0};
    if(current.fixedRoster&&(!fixed||current.fixedRoster!==roster||current.fixedDates!==JSON.stringify([draft.event.start,draft.event.end])))
      fail(409,'The confirmed dates and gift list are locked.');
    if(current.revision===next&&current.rosterPublished&&JSON.stringify(current.rules)===JSON.stringify(rules))return response;
    if(current.revision!==revision&&current.revision!==next)fail(409,'Another staff member saved a newer version. Export your edits before reopening the editor.');
    for(let i=0;i<parts;i++)tx.set(db.doc(head.path+'/parts/'+i),{data:bytes.subarray(i*CHUNK,(i+1)*CHUNK)});
    for(let i=parts;i<current.parts;i++)tx.delete(db.doc(head.path+'/parts/'+i));
    tx.set(head,{revision:next,parts,rules,rosterPublished:true,...(fixed?{fixedRoster:roster,fixedDates:JSON.stringify([draft.event.start,draft.event.end])}:{})});
    return response;
  });
}
async function loadStudio(db,root,includeRules=false){
  const head=db.doc(root+'/studio/published');
  return db.runTransaction(async tx=>{
    const snap=await tx.get(head);
    if(!snap.exists)return {revision:'',draft:null};
    const {revision,parts}=snap.data();
    const chunks=await Promise.all(Array.from({length:parts},(_,i)=>tx.get(db.doc(head.path+'/parts/'+i))));
    return {revision,...(includeRules?{rules:snap.data().rules??[],rosterPublished:snap.data().rosterPublished===true}:{}),draft:JSON.parse(gunzipSync(Buffer.concat(chunks.map(s=>Buffer.from(s.data().data))),{maxOutputLength:LIMIT}).toString())};
  });
}
function guestDesign(d){
  if(!d)return null;
  const {name,start,end,variants}=d.event;
  return {version:2,pages:d.pages,guestTheme:d.guestTheme,wallpaper:d.wallpaper,event:{name,start,end,
    variants:variants.map(({id,name,code,photo,imageFit,photoBackdrop,engravingPlacement,description,inputLabel,inputPlaceholder})=>
      ({id,name,code,photo,imageFit,photoBackdrop,engravingPlacement,description,inputLabel,inputPlaceholder}))}};
}
module.exports={loadStudio,saveStudio,guestDesign};
