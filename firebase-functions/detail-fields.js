const MAX_DETAIL_FIELDS=10;
const MAX_VALUE=160;
const reserved=new Set(['name','company','email','phone','gift','decoration','font','ticket','status','constructor','prototype','__proto__']);
const fieldKey=v=>typeof v==='string'&&/^[a-z][a-z0-9-]{0,59}$/.test(v)&&!reserved.has(v);
const validColumn=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9 ._/-]{0,59}$/i.test(v)&&!reserved.has(v.toLowerCase());
function draftDetailFields(raw){
  if(!Array.isArray(raw))return [];
  const seen=new Set();
  return raw.slice(0,MAX_DETAIL_FIELDS).flatMap((v,i)=>{
    let id=fieldKey(v?.id)?v.id:'detail-'+(i+1);
    while(seen.has(id))id+='-x';
    seen.add(id);
    return [{id,label:typeof v?.label==='string'?v.label.trim().slice(0,60):'',
      airtableColumn:typeof v?.airtableColumn==='string'?v.airtableColumn.trim().slice(0,60):'',required:v?.required===true}];
  });
}
function generatedColumn(label,id){
  const value=String(label??'').normalize('NFKD').replace(/[̀-ͯ]/g,'').replace(/[^a-zA-Z0-9 ./_-]/g,' ').replace(/\s+/g,' ').trim();
  return value?'Guest - '+value.slice(0,52).trim():fieldKey(id)?'Guest - '+id.slice(0,52):null;
}
function approvedDetailFields(raw){
  if(raw==null)return [];
  if(!Array.isArray(raw)||raw.length>MAX_DETAIL_FIELDS)throw Error('Invalid event details configuration.');
  const fields=draftDetailFields(raw).map(f=>({...f,airtableColumn:f.airtableColumn||generatedColumn(f.label,f.id)||''}));
  const ids=new Set(),columns=new Set();
  for(const [i,f] of fields.entries()){
    if(raw[i]?.id!==f.id||!f.label||!validColumn(f.airtableColumn)||ids.has(f.id)||columns.has(f.airtableColumn.toLowerCase()))
      throw Error('Every extra guest field needs a distinct, approved Airtable text column.');
    ids.add(f.id);columns.add(f.airtableColumn.toLowerCase());
  }
  return fields;
}
function publicDetailFields(raw){
  return approvedDetailFields(raw).map(({id,label,required})=>({id,label,required}));
}
function guestDetailValues(fields,raw){
  const input=raw??{};
  if(typeof input!=='object'||Array.isArray(input))return null;
  if(Object.keys(input).some(k=>!fields.some(f=>f.id===k)))return null;
  const values=[];
  for(const f of fields){
    const rawValue=Object.hasOwn(input,f.id)?input[f.id]:'';
    if(typeof rawValue!=='string')return null;
    const value=rawValue.trim().normalize('NFC');
    if(value.length>MAX_VALUE||(!value&&f.required)||/[\u0000-\u001f\u007f]/u.test(value))return null;
    if(value)values.push({id:f.id,column:f.airtableColumn,value});
  }
  return values;
}
const CORE_COLUMNS=Object.freeze({name:'Name',company:'Company',email:'Email',phone:'Phone'});
// Contact fields are permanent. Older templates may contain wording or reporting aliases.
const fixedContactSlot=slot=>/^(name|phone|email)-(label|placeholder|hint)$/.test(slot);
function draftCoreDetails(raw){
  return Object.fromEntries(Object.keys(CORE_COLUMNS).flatMap(key=>{
    if(key!=='company')return [];
    const v=raw?.[key];if(!v||typeof v!=='object')return [];
    return [[key,{label:typeof v.label==='string'?v.label.trim().slice(0,60):'',
      airtableColumn:typeof v.airtableColumn==='string'?v.airtableColumn.trim().slice(0,60):'',
      hidden:key==='company'&&v.hidden===true}]];
  }));
}
function approvedCoreDetails(raw){
  const fields=draftCoreDetails(raw);
  for(const [key,v] of Object.entries(fields)){
    if(v.airtableColumn.toLowerCase()===CORE_COLUMNS[key].toLowerCase())v.airtableColumn='';
    if(v.airtableColumn&&!validColumn(v.airtableColumn))throw Error('Choose a separate Airtable text column for '+CORE_COLUMNS[key]+'.');
    if(v.hidden)v.airtableColumn='';
  }
  return fields;
}
function mirrorDetailValues(order){
  const fields=Object.create(null);
  for(const row of (Array.isArray(order.customDetails)?order.customDetails:[]).slice(0,MAX_DETAIL_FIELDS*2)){
    if(validColumn(row?.column)&&typeof row.value==='string'&&row.value.length<=MAX_VALUE&&row.value.trim())fields[row.column]=row.value;
  }
  return fields;
}
module.exports={fixedContactSlot,CORE_COLUMNS,draftCoreDetails,approvedCoreDetails,validColumn,MAX_DETAIL_FIELDS,MAX_VALUE,draftDetailFields,approvedDetailFields,publicDetailFields,guestDetailValues,mirrorDetailValues,generatedColumn};
