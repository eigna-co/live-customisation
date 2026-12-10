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
  async function request(target,body){
    const response=await send(target,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(8000),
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
  const wants=[];
  const seen=new Set([...required.keys()].map(n=>n.toLowerCase()));
  for(const rule of rules){
    const prior=previous.find(p=>p.id===rule.id);
    for(const f of rule.detailFields){
      const tag='[event-studio:'+f.id+']';
      const owned=initial.filter(col=>col.description?.includes(tag));
      const old=prior?.detailFields?.find(col=>col.id===f.id);
      if(owned.length>1)throw Error('Multiple Airtable columns match '+f.label+'. Review their mapping.');
      f.airtableColumn=owned[0]?.name||old?.airtableColumn||f.airtableColumn;
      const key=f.airtableColumn.toLowerCase();
      if(seen.has(key))throw Error('Multiple answers use the Airtable column '+f.airtableColumn+'. Give them distinct destinations.');
      seen.add(key);
      wants.push({rule,field:f,tag});
    }
  }
  const missing=[];
  for(const name of required.keys())if(!byName(initial,name))missing.push({name,type:'singleLineText'});
  for(const {field,tag} of wants)if(!byName(initial,field.airtableColumn))
    missing.push({name:field.airtableColumn,type:'singleLineText',description:tag});
  const deadline=Date.now()+75000;
  for(const field of missing){
    if(Date.now()>deadline)break;
    if(!options.fetchImpl)await new Promise(resolve=>setTimeout(resolve,250));
    try{await request(url+'/'+encodeURIComponent(table)+'/fields',field);}
    catch{continue;} // A concurrent Save may have created this field. Verify with a fresh read.
  }
  const final=await readFields();
  const problems=[];
  for(const [name,types] of required){
    const col=byName(final,name);
    if(!col||col.name!==name||!types.includes(col.type)){problems.push(name+' needs a writable '+types.join(' or ')+' field');continue;}
    if(col.type==='singleSelect'){
      const absent=(choices[name]??[]).filter(v=>!col.options?.choices?.some(c=>c.name===v));
      if(absent.length)problems.push(name+' is missing choices '+absent.join(', '));
    }
  }
  if(problems.length)throw Error('Airtable check failed. '+problems.join('. ')+'.');
  const warnings=[];
  for(const {rule,field,tag} of wants){
    const col=byName(final,field.airtableColumn);
    if(col&&textTypes.includes(col.type)&&(!col.description?.includes('[event-studio:')||col.description.includes(tag))){
      field.airtableColumn=col.name;
    }else{
      rule.detailFields=rule.detailFields.filter(f=>f.id!==field.id);
      warnings.push(rule.name+' – '+field.label+' is saved in the editor only. Check column '+field.airtableColumn+' and Save again.');
    }
  }
  return warnings;
}
module.exports={checkStudioSchema};
