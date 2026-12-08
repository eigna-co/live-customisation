const {products}=require('./event-config.json');

const standard=['Times New Roman','Segoe Print','Lucida Sans Regular','Arial','Georgia','Verdana','Courier New','Trebuchet MS'];
const validName=name=>typeof name==='string'&&/^[A-Za-z][A-Za-z0-9]*(?:[ -][A-Za-z0-9]+)*$/.test(name)&&name.length<=60;

function configuredFonts(gift,catalogue=products){
  const product=catalogue.find(p=>p.name.toLowerCase()===gift.name?.trim().toLowerCase())??catalogue.find(p=>p.id===gift.id);
  return product?.personalisation?.fonts??products[0].personalisation.fonts;
}

function giftFonts(gift,catalogue=products){
  const defaults=configuredFonts(gift,catalogue);
  if(gift.fontNames===undefined)return defaults;
  if(!Array.isArray(gift.fontNames)||!gift.fontNames.length||gift.fontNames.length>40)throw Error('Choose between 1 and 40 fonts per gift.');
  const known=[...defaults,...catalogue.flatMap(p=>p.personalisation?.fonts??[]),...products.flatMap(p=>p.personalisation.fonts)];
  const seen=new Set();
  return gift.fontNames.map(name=>{
    const existing=known.find(f=>f.name===name);
    if(!existing&&!validName(name))throw Error('Use a font family name with letters, numbers, spaces or hyphens.');
    const font=existing??{name,id:name.toLowerCase().replace(/[ -]+/g,'-'),css:"'"+name+"', sans-serif"};
    if(seen.has(font.id))throw Error('Each font must have a unique name.');
    seen.add(font.id);
    return font;
  });
}
module.exports={standard,validName,configuredFonts,giftFonts};
