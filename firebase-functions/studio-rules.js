const {giftFonts}=require('./gift-fonts');
const {approvedDetailFields,generatedColumn}=require('./detail-fields');

function compileRules(variants,config){
  const rules=[];
  if(variants.length>30)throw Error('Use at most 30 gifts.');
  const names=new Set();
  for(const gift of variants){
    const base=config.products.find(p=>p.id===gift.id) ||
      config.products.find(p=>p.name.toLowerCase()===gift.name.trim().toLowerCase());
    const name=gift.name?.trim(), key=name?.toLowerCase();
    if(!name || name.length>80 || names.has(key))throw Error('Give each gift a distinct name of up to 80 characters.');
    if(typeof gift.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(gift.id))throw Error('Invalid gift identifier.');
    names.add(key);
    const id=base?.id??gift.id;
    if(rules.some(p=>p.id===id))throw Error('Two gift rows match the same live gift.');
    const {daily,total}=gift;
    if(![daily,total].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=999999)||daily>total)
      throw Error('Check the daily and total stock for '+gift.name+'.');
    const approved=approvedDetailFields(base?.detailFields);
    const fields=gift.detailFields===undefined?approved:gift.detailFields.map(f=>{
      const old=approved.find(v=>v.id===f.id||v.airtableColumn.toLowerCase()===f.airtableColumn?.trim().toLowerCase());
      return {...f,airtableColumn:old?.airtableColumn || f.airtableColumn || generatedColumn(name+' '+f.label,f.id)};
    });
    const detailFields=approvedDetailFields(fields);
    const common=approvedDetailFields(config.detailFields);
    if(detailFields.some(f=>common.some(c=>c.id===f.id||c.airtableColumn.toLowerCase()===f.airtableColumn.toLowerCase())))
      throw Error('A gift question conflicts with an event question.');
    rules.push({id,name,code:gift.code??'',dailyQuantity:daily,quantity:total,fonts:giftFonts(gift,config.products),detailFields});
  }
  return rules;
}
function applyRule(product,rules){
  const rule=rules?.find(r=>r.id===product.id);
  return rule?{...product,studioStock:true,quantity:rule.quantity,dailyQuantity:rule.dailyQuantity,
    detailFields:rule.detailFields,personalisation:{...product.personalisation,fonts:rule.fonts}}:product;
}
module.exports={compileRules,applyRule};
