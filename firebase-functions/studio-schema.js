const settings = require('./integration-config.json').airtable;
const {approvedDetailFields,approvedCoreDetails}=require('./detail-fields');
const textTypes=['singleLineText','multilineText'];
const basic={
  Name:textTypes,Company:textTypes,Email:[...textTypes,'email'],Phone:[...textTypes,'phoneNumber'],
  Gift:[...textTypes,'singleSelect'],Decoration:textTypes,Font:[...textTypes,'singleSelect'],
  Ticket:textTypes,Status:[...textTypes,'singleSelect']
};

async function checkStudioSchema(rules,config,previous=[],options={}) {
  const env=options.env??process.env;
  const send=options.fetchImpl??fetch;
  const base=env.AIRTABLE_BASE||settings.baseId, table=env.AIRTABLE_TABLE||settings.tableId;
  if(config.airtableTarget && (config.airtableTarget.baseId!==base||config.airtableTarget.tableId!==table))
    throw Error('The event and order sync point to different Airtable tables.');
  if(!env.AIRTABLE_TOKEN)throw Error('Connect Airtable before saving live.');
  const url='https://api.airtable.com/v0/meta/bases/'+encodeURIComponent(base)+'/tables';
  async function request(target,body,method=body?'POST':'GET'){
    const response=await send(target,{method,redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{Authorization:'Bearer '+env.AIRTABLE_TOKEN,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    if(!response.ok)throw Error('Airtable schema check returned HTTP '+response.status+'. Check the event table and Airtable permissions.');
    return response.json();
  }
  async function readFields(){
    const schema=await request(url);
    const fields=schema.tables?.find(t=>t.id===table)?.fields;
    if(!Array.isArray(fields))throw Error('The connected Airtable orders table could not be found.');
    return fields;
  }
  const initial=await readFields();
  const byName=(fields,name)=>fields.find(f=>f.name.toLowerCase()===name.toLowerCase());
  const required=new Map(Object.entries(basic));
  for(const field of approvedDetailFields(config.detailFields))required.set(field.airtableColumn,textTypes);
  for(const field of Object.values(approvedCoreDetails(config.coreDetails)))if(field.airtableColumn)required.set(field.airtableColumn,textTypes);
  const choices={
    Gift:rules.map(r=>config.airtableTarget?(config.products.find(p=>p.id===r.id&&p.name===r.name)?.airtableGiftValue||r.name.toLowerCase()):r.name.toLowerCase()),
    Font:[...new Set(rules.flatMap(r=>r.fonts.map(f=>f.name)))],
    Status:['Queued','Engraving','Ready','Collected']
  };
  const reusable=(options.reusable??[]).flatMap(saved=>{
    const col=initial.find(f=>f.id===saved.id && f.name===saved.name && textTypes.includes(f.type)
      && /^\[event-studio:[a-z][a-z0-9-]*\]$/.test(f.description??''));
    return col?[col]:[];
  });
  const wants=[];
  const seen=new Set([...required.keys()].map(n=>n.toLowerCase()));
  for(const rule of rules){
    const prior=previous.find(p=>p.id===rule.id);
    for(const f of rule.detailFields){
      const tag='[event-studio:'+f.id+']';
      const owned=initial.filter(col=>col.description?.includes(tag));
      const old=prior?.detailFields?.find(col=>col.id===f.id);
      if(owned.length>1)throw Error('Multiple Airtable columns match '+f.label+'. Review their mapping.');
      f.airtableColumn=(reusable.includes(owned[0])?null:owned[0]?.name)||old?.airtableColumn||f.airtableColumn;
      const key=f.airtableColumn.toLowerCase();
      if(seen.has(key))throw Error('Multiple answers use the Airtable column '+f.airtableColumn+'. Give them distinct destinations.');
      seen.add(key);
      wants.push({rule,field:f,tag});
    }
  }
  const missing=[];
  for(const name of required.keys())if(!byName(initial,name))missing.push({name,type:'singleLineText'});
  const spare=reusable.filter(col=>!seen.has(col.name.toLowerCase()));
  const renames=[];
  for(const item of wants){
    const name=item.field.airtableColumn;
    const existing=byName(initial,name);
    const source=existing?(reusable.includes(existing)&&existing.description!==item.tag?existing:null):spare.shift();
    if(source){
      renames.push({item,source});
    }else if(!existing){
      missing.push({name,type:'singleLineText',description:item.tag});
    }
  }
  if(renames.length){
    const rows=await request('https://api.airtable.com/v0/'+encodeURIComponent(base)+'/'+encodeURIComponent(table)+'?maxRecords=1');
    if(!Array.isArray(rows.records)||rows.records.length)throw Error('The orders table must be empty to reassign a question column.');
    for(const {item,source} of renames){
      await request(url+'/'+encodeURIComponent(table)+'/fields/'+encodeURIComponent(source.id),
        {name:item.field.airtableColumn,description:item.tag},'PATCH');
    }
  }
  const deadline=Date.now()+75000;
  for(const field of missing){
    if(Date.now()>deadline)break;
    if(!options.fetchImpl)await new Promise(resolve=>setTimeout(resolve,250));
    try{await request(url+'/'+encodeURIComponent(table)+'/fields',field);}
    catch{continue;} // A concurrent Save may have created this field. Verify with a fresh read.
  }
  const final=await readFields();
  const problems=[];
  for(const {item,source} of renames){
    const field=final.find(col=>col.id===source.id);
    if(field?.name!==item.field.airtableColumn || field?.description!==item.tag)
      problems.push('Could not verify reused column '+item.field.airtableColumn);
  }
  for(const [name,types] of required){
    const col=byName(final,name);
    if(!col||col.name!==name||!types.includes(col.type)){problems.push(name+' needs a writable '+types.join(' or ')+' field');continue;}
    if(col.type==='singleSelect'){
      const absent=(choices[name]??[]).filter(v=>!col.options?.choices?.some(c=>c.name===v));
      if(name==='Gift'){
        for(let i=0;i<rules.length;i++){
          if(absent.includes(choices.Gift[i])) rules[i].pendingGiftChoice=choices.Gift[i];
        }
      }else if(absent.length)problems.push(name+' is missing choices '+absent.join(', '));
    }
  }

  for(const {rule,field,tag} of wants){
    const col=byName(final,field.airtableColumn);
    if(col&&textTypes.includes(col.type)&&(!col.description?.includes('[event-studio:')||col.description.includes(tag))){
      field.airtableColumn=col.name;
    }else{
      problems.push(rule.name+' / '+field.label+' needs a writable text column named '+field.airtableColumn);
    }
  }
  if(problems.length)throw Error('Event was not published. '+problems.join('. ')+'. Check Airtable permissions and column types, then Save again.');
  options.onSpareColumns?.(spare.filter(old=>final.some(col=>col.id===old.id && col.name===old.name && col.description===old.description))
    .map(({id,name})=>({id,name})));
  return [];
}
module.exports={checkStudioSchema};
