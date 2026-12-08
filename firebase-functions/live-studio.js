const {createHash}=require('node:crypto');
const {gzipSync,gunzipSync}=require('node:zlib');
const LIMIT=8*1024*1024;
const CHUNK=512*1024;
async function saveStudio(db,root,{draft,revision},fail){
  if(typeof revision!=='string'||draft?.version!==2||!Array.isArray(draft.pages)||!draft.pages.length||
     !Array.isArray(draft.event?.variants))fail(400,'Invalid studio template.');
  const json=JSON.stringify(draft);
  if(Buffer.byteLength(json)>LIMIT)fail(413,'The template exceeds 8 MB.');
  const next=createHash('sha256').update(json).digest('hex');
  const bytes=gzipSync(json);
  const head=db.doc(root+'/studio/published');
  const parts=Math.ceil(bytes.length/CHUNK);
  return db.runTransaction(async tx=>{
    const snap=await tx.get(head);
    const current=snap.exists?snap.data():{revision:'',parts:0};
    if(current.revision===next)return {revision:next};
    if(current.revision!==revision)fail(409,'Another staff member saved a newer version. Export your edits before reopening the editor.');
    for(let i=0;i<parts;i++)tx.set(db.doc(head.path+'/parts/'+i),{data:bytes.subarray(i*CHUNK,(i+1)*CHUNK)});
    for(let i=parts;i<current.parts;i++)tx.delete(db.doc(head.path+'/parts/'+i));
    tx.set(head,{revision:next,parts});
    return {revision:next};
  });
}
async function loadStudio(db,root){
  const head=db.doc(root+'/studio/published');
  return db.runTransaction(async tx=>{
    const snap=await tx.get(head);
    if(!snap.exists)return {revision:'',draft:null};
    const {revision,parts}=snap.data();
    const chunks=await Promise.all(Array.from({length:parts},(_,i)=>tx.get(db.doc(head.path+'/parts/'+i))));
    return {revision,draft:JSON.parse(gunzipSync(Buffer.concat(chunks.map(s=>Buffer.from(s.data().data))),{maxOutputLength:LIMIT}).toString())};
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
