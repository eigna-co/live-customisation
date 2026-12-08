const DEFAULT_POSITION=Object.freeze({x:50,y:50,size:7,rotation:0});
function engravingPlacement(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const clamp=(v,defaultValue,min,max)=>Number.isFinite(v)?Math.max(min,Math.min(max,Math.round(v))):defaultValue;
  return {x:clamp(raw.x,50,2,98),y:clamp(raw.y,50,2,98),size:clamp(raw.size,7,2,22),rotation:clamp(raw.rotation,0,-180,180)};
}
const engravingPreviewImage=src=>typeof src==='string'&&src.length<1300000&&/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(src)?src:'';
module.exports={DEFAULT_POSITION,engravingPlacement,engravingPreviewImage};
