// Schema setup only. Never deletes or renames columns, touches orders or uses production defaults.
const {giftFonts}=require('./gift-fonts');
const {engravingPlacement,engravingPreviewImage}=require('./engraving-placement');
const {airtable:live}=require('./integration-config.json');
const {approvedDetailFields,approvedCoreDetails}=require('./detail-fields');
const tag=id=>'[event-studio:'+id+']';
const textTypes=new Set(['singleLineText','multilineText']);
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
function stagingOnly(baseId,tableId){
  if(!/^app[a-zA-Z0-9]{14}$/.test(baseId??'')||!/^tbl[a-zA-Z0-9]{14}$/.test(tableId??'')||
     same(baseId,live.baseId)||same(tableId,live.tableId))
    throw Error('Use an explicit Airtable test base and table, never the live event.');
}
function reviewGifts(draft,config,giftField){
  if(!giftField||(!textTypes.has(giftField.type)&&giftField.type!=='singleSelect'))
    throw Error('The staging orders table needs a writable Gift text or single-select field.');
  const products=config.products??[];
  const reviewed=[],notReady=[],activeProducts=[];
  for(const v of draft.event?.variants??[]){
    if(!v.name?.trim()||!(v.total>0)||!(v.daily>0))continue;
    const p=products.find(p=>same(p.name.trim(),v.name.trim()));
    if(!p)notReady.push(v.name.trim());
    else{
      if(activeProducts.some(item=>item.id===p.id))throw Error('A gift appears more than once: '+v.name.trim()+'.');
      if(![p.quantity,p.dailyQuantity,v.total,v.daily].every(n=>Number.isSafeInteger(n)&&n>0)||v.daily>v.total)
        throw Error('Check approved quantities for '+v.name.trim()+'.');
      const quantity=Math.min(p.quantity,v.total),dailyQuantity=Math.min(p.dailyQuantity,v.daily,quantity);
      const value=p.airtableGiftValue||p.name.toLowerCase();
      if(typeof value!=='string'||!value.trim()||value.length>80)throw Error('Invalid Airtable value for '+p.name+'.');
      reviewed.push(value);
      activeProducts.push({...p,quantity,dailyQuantity});
    }
  }
  const choices=giftField.options?.choices??[];
  return {activeProducts,mode:giftField.type==='singleSelect'?'singleSelect':'text',reviewed:[...new Set(reviewed)],needsProductApproval:notReady,
    newChoices:giftField.type==='singleSelect'?[...new Set(reviewed)].filter(x=>!choices.some(c=>c.name===x)):[]};
}
async function setupAirtableTemplate({draft,config,baseId,tableId,token,apply=false,fetchImpl=fetch}){
  stagingOnly(baseId,tableId);
  if(!token?.trim())throw Error('A staging-only Airtable token is required.');
  const details=approvedDetailFields(draft.detailFields);
  const coreDetails=approvedCoreDetails(draft.coreDetails);
  const picks=[...details.map(f=>({...f,exact:!!draft.detailFields.find(x=>x.id===f.id)?.airtableColumn?.trim()})),
     ...Object.entries(coreDetails).filter(([,v])=>v.airtableColumn).map(([key,v])=>({id:'core-'+key,coreKey:key,label:v.label||key,airtableColumn:v.airtableColumn,exact:true}))];
  const meta='https://api.airtable.com/v0/meta/bases/'+baseId+'/tables';
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
  async function request(url,init={}){
    const r=await fetchImpl(url,{...init,headers,signal:AbortSignal.timeout(12000),redirect:'error'});
    if(!r.ok)throw Error('Airtable '+(init.method??'GET')+' returned HTTP '+r.status+'. Nothing will be deleted; rerun the plan to check for fields already created.');
    return r.json();
  }
  const schema=await request(meta);
  const table=schema.tables?.find(t=>t.id===tableId);
  if(!Array.isArray(table?.fields))throw Error('The specified orders table was not found in the staging base.');
  const {activeProducts,...gift}=reviewGifts(draft,config,table.fields.find(f=>same(f.name,'Gift')));
  for(const product of activeProducts){
    const selected=(draft.event?.variants??[]).find(v=>same(v.name?.trim(),product.name.trim()));
    if(selected.fontNames!==undefined)product.personalisation={...product.personalisation,fonts:giftFonts(selected,config.products)};
    if(Object.hasOwn(selected??{},'engravingPlacement')){
      product.engravingPlacement=engravingPlacement(selected.engravingPlacement);
      if(product.engravingPlacement&&engravingPreviewImage(selected.photo))product.engravingPreviewPhoto=selected.photo;
      else delete product.engravingPreviewPhoto;
    }
    product.inputLabel=String(selected?.inputLabel??product.inputLabel??'').trim().slice(0,60);
    product.inputPlaceholder=String(selected?.inputPlaceholder??product.inputPlaceholder??'').trim().slice(0,100);
    const fields=approvedDetailFields(selected?.detailFields);
    picks.push(...fields.map(f=>({...f,productId:product.id,label:f.label,
      exact:!!selected.detailFields.find(x=>x.id===f.id)?.airtableColumn?.trim()})));
  }
  if(new Set(picks.map(f=>f.id)).size!==picks.length)throw Error('Duplicate event or gift question ID. Create separate questions.');
  const editedFonts=draft.event?.variants?.some(v=>v.fontNames!==undefined&&activeProducts.some(p=>same(p.name,v.name?.trim())));
  const fontField=table.fields.find(f=>f.name==='Font');
  if(editedFonts&&(!fontField||(!textTypes.has(fontField.type)&&fontField.type!=='singleSelect')))
    throw Error('Use a writable Font text or single-select field in the staging table.');
  const names=[...new Set(activeProducts.flatMap(p=>(p.personalisation?.fonts??[]).map(f=>f.name)))];
  const missingFonts=fontField?.type==='singleSelect'?names.filter(n=>!fontField.options?.choices?.some(c=>c.name===n)):[];
  if(apply&&editedFonts&&missingFonts.length)throw Error('Register these Font choices in staging first: '+missingFonts.join(', '));
  if(gift.newChoices.length){
    const safeOptions={Status:['Queued'],Font:[...new Set((config.products??[]).flatMap(p=>(p.personalisation?.fonts??[]).map(f=>f.name)))]};
    for(const field of table.fields.filter(f=>(f.name==='Status'||(!editedFonts&&f.name==='Font'))&&['singleSelect','multipleSelects'].includes(f.type))){
      if(field.type!=='singleSelect'||safeOptions[field.name].some(name=>!field.options?.choices?.some(c=>c.name===name)))
        throw Error('Approve the existing '+field.name+' options in the test table before enabling new gift choices.');
    }
  }
  const used=new Set();
  const plan=picks.map(f=>{
    const owned=table.fields.filter(col=>col.description?.includes(tag(f.id)));
    const previous=(f.productId?config.products.find(p=>p.id===f.productId)?.detailFields:config.detailFields)?.find(x=>x.id===f.id)?.airtableColumn;
    if(!f.exact&&owned.length>1&&!owned.some(col=>same(col.name,previous)))throw Error('Pick an Airtable column for '+f.label+'; this question has used more than one.');
    const chosen=table.fields.find(col=>same(col.name,f.airtableColumn));
    const existing=f.exact?chosen:(owned.find(col=>same(col.name,previous))??owned[0]??chosen);
    if(existing&&(!textTypes.has(existing.type)||(existing.description?.includes('[event-studio:')&&!existing.description.includes(tag(f.id)))))
      throw Error('Pick a different text column for '+f.label+'.');
    const airtableColumn=existing?.name??f.airtableColumn;
    if(used.has(airtableColumn.toLowerCase()))throw Error('Multiple guest questions resolve to '+airtableColumn+'.');
    used.add(airtableColumn.toLowerCase());
    return {...f,airtableColumn,action:existing?'reuse':'create'};
  });
  const validated=approvedDetailFields(plan.filter(f=>!f.coreKey&&!f.productId));
  for(const p of activeProducts)p.detailFields=approvedDetailFields(plan.filter(f=>f.productId===p.id));
  for(const f of plan.filter(f=>f.coreKey))coreDetails[f.coreKey].airtableColumn=f.airtableColumn;
  if(apply){
    if(gift.needsProductApproval.length)throw Error('Approve the new products in the staging event configuration before syncing: '+gift.needsProductApproval.join(', ')+'.');
    if(!activeProducts.length)throw Error('Approve at least one in-stock gift before preparing staging checkout.');
    for(const f of plan.filter(f=>f.action==='create')){
      const created=await request(meta+'/'+tableId+'/fields',{method:'POST',
        body:JSON.stringify({name:f.airtableColumn,type:'singleLineText',description:tag(f.id)})});
      if(created.name!==f.airtableColumn||created.type!=='singleLineText')throw Error('Airtable did not confirm the expected field.');
    }
  }
  return {plan,gift,missingFonts,coreDetails,products:activeProducts,detailFields:validated,airtableTarget:{baseId,tableId,giftMode:gift.mode,pendingGiftChoices:gift.newChoices}};
}
module.exports={setupAirtableTemplate,stagingOnly};
