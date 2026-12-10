const {engravingPlacement}=require('../firebase-functions/engraving-placement');
const {giftFonts}=require('../firebase-functions/gift-fonts');
const {fixedContactSlot,draftDetailFields,draftCoreDetails}=require('../firebase-functions/detail-fields');
const WIDTH = 420;
const HEIGHT = 620;
const MAX_LAYERS = 40;
const MAX_PAGES = 12;
const PHOTO = '/images/nuvei-adaptor-studio.png';
const NEUTRAL_THEME = Object.freeze({
  background:'#FFFFFF', panel:'#FFFFFF', surface:'#F5F6F7', text:'#222523',
  muted:'#555A56', accent:'#39433F', buttonText:'#FFFFFF', frame:'#FFFFFF'
});
function cleanTheme(input) {
  return Object.fromEntries(Object.entries(NEUTRAL_THEME).map(([key,fallback])=>[key,colour(input?.[key],fallback)]));
}
const FONTS = { sans: 'Arial, sans-serif', rounded: 'Verdana, sans-serif', serif: 'Georgia, serif', mono: 'monospace' };
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const integer = (value, fallback, min, max) => Number.isFinite(value) ? clamp(Math.round(value), min, max) : fallback;
const str = (value, max, fallback = '') => typeof value === 'string' ? value.slice(0, max) : fallback;
const colour = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
const imageSource = value => typeof value === 'string' && (value === PHOTO || (value.length < 1300000 && /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(value))) ? value : '';
const WALLPAPER_OPTIONS = Object.freeze({plain:'Plain colour',mist:'Soft gradient',dots:'Fine dots',linen:'Paper lines'});
const positions=['center','top','bottom'];
function cleanWallpaper(raw,{inherit=false}={}){
  if(!raw&&inherit)return null;
  const uploaded=raw?.kind==='image'?imageSource(raw.src):'';
  const src=uploaded.startsWith('data:image/')?uploaded:'';
  const kind=src?'image':Object.hasOwn(WALLPAPER_OPTIONS,raw?.kind)?raw.kind:'plain';
  return {kind,src,fit:raw?.fit==='contain'?'contain':'cover',
    position:positions.includes(raw?.position)?raw.position:'center',
    wash:integer(raw?.wash,kind==='image'?70:0,0,95)};
}
function pageColour(theme,page){return page?.backgroundOverride??(page?.useDesign&&page.background!==NEUTRAL_THEME.background?page.background:theme.background);}
function wallpaperFor(draft,page){return page?.wallpaper??draft?.wallpaper??cleanWallpaper(null)}
function wallpaperStyle(raw){
  const w=cleanWallpaper(raw);
  const presets={
    mist:['radial-gradient(ellipse at 88% 3%, #E0EDFC 0%, transparent 52%), linear-gradient(130deg, #FFFFFF, #F3F5FA 62%, #F6EEE8)','100% 100%, 100% 100%','center, center','no-repeat, no-repeat'],
    dots:['radial-gradient(circle, #cbd5e5 0.9px, transparent 1.1px)','19px 19px','center','repeat'],
    linen:['repeating-linear-gradient(0deg, #FFFFFF 0, #FFFFFF 22px, #edf0f4 23px, #FFFFFF 24px)','100% 100%','center','no-repeat'],
  };
  if(w.kind==='plain')return {};
  const detail=w.kind==='image'?
    ['url("'+w.src+'")',w.fit,w.position==='center'?'center center':'center '+w.position,'no-repeat']:presets[w.kind];
  const wash=w.wash/100;
  return {backgroundImage:'linear-gradient(rgba(255,255,255,'+wash+'), rgba(255,255,255,'+wash+')), '+detail[0],
    backgroundSize:'100% 100%, '+detail[1],backgroundPosition:'center, '+detail[2],backgroundRepeat:'no-repeat, '+detail[3]};
}
const date = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === value ? value : '';
};
function cleanLayer(input = {}, id) {
  const kind = ['text','image','shape'].includes(input.kind) ? input.kind : 'text';
  const w = integer(input.w, 200, 24, WIDTH);
  const h = integer(input.h, 50, 24, HEIGHT);
  return {
    id, kind, name: str(input.name, 70, kind),
    x: integer(input.x, 0, 0, WIDTH - w), y: integer(input.y, 0, 0, HEIGHT - h),
    w, h, text: str(input.text, 600), fill: colour(input.fill, '#160850'),
    size: integer(input.size, 24, 8, 120), font: Object.hasOwn(FONTS,input.font) ? input.font : 'sans',
    align: ['left','center','right'].includes(input.align) ? input.align : 'center',
    bold: input.bold === true, italic: input.italic === true, underline: input.underline === true, src: imageSource(input.src),
    radius: integer(input.radius, 0, 0, 120),
    fit: input.fit === 'cover' ? 'cover' : 'contain',
  };
}
function safeId(value, fallback, used) {
  const base = typeof value === 'string' && /^[\w-]{1,70}$/.test(value) ? value : fallback;
  let id=base;
  for(let suffix=1;used.has(id);suffix++) id=base.slice(0,60)+'-'+suffix;
  used.add(id);
  return id;
}
const SECTION_IDS=Object.freeze({
  welcome:['welcome-hero','welcome-actions'],
  details:['details-fields','details-actions'],
  gift:['gift-list','gift-actions'],
  personalise:['product-preview','decoration-fields','font-options','personalise-actions','review-content','review-actions'],
  ticket:['ticket-card','ticket-status','ticket-actions'],
  done:['done-message','done-promo','done-actions'],
});
const cssColour=v=>v==='transparent'?v:colour(v,null);
function cleanSection(s={}){
  return {background:cssColour(s.background),text:colour(s.text,null),radius:integer(s.radius,null,0,48),
    padding:integer(s.padding,null,0,48),align:['left','center','right'].includes(s.align)?s.align:null,
    wallpaper:cleanWallpaper(s.wallpaper,{inherit:true}),hidden:s.hidden===true};
}
const validSlot=k=>typeof k==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(k)&&!['constructor','prototype'].includes(k);
function navigationSlot(slot){
  return ['back-button','next-button','review-button','submit-button'].includes(slot);
}
function cleanCopyStyle(s={}){
  return {...(colour(s.fill,null)?{fill:colour(s.fill,null)}:{}),...(Object.hasOwn(FONTS,s.font)?{font:s.font}:{}),...(Number.isFinite(s.width)?{width:integer(s.width,120,16,1200)}:{}),color:colour(s.color,null),fontSize:integer(s.fontSize,null,8,90),
    x:integer(s.x,0,-120,120),y:integer(s.y,0,-120,120),
    align:['left','center','right'].includes(s.align)?s.align:null};
}
function cleanPage(input, index, ids) {
  const page=input ?? {};
  const layers=new Set();
  return {
    id:safeId(page.id,'page-'+(index+1),ids), title:str(page.title,60,'Page '+(index+1)).trim() || 'Page '+(index+1),
    background:colour(page.background,NEUTRAL_THEME.background), backgroundOverride:colour(page.backgroundOverride,null),
    useDesign:page.useDesign===true, wallpaper:cleanWallpaper(page.wallpaper,{inherit:true}),
    copy:Object.fromEntries(Object.entries(page.copy??{}).filter(([k,v])=>validSlot(k)&&!fixedContactSlot(k)&&!navigationSlot(k)&&typeof v==='string').slice(0,120).map(([k,v])=>[k,str(v,500)])),
    copyStyles:Object.fromEntries(Object.entries(page.copyStyles??{}).filter(([k,v])=>validSlot(k)&&v&&typeof v==='object').slice(0,120).map(([k,v])=>[k,cleanCopyStyle(navigationSlot(k)?{...v,x:0,y:0,width:null}:v)])),
    sections:Object.fromEntries((SECTION_IDS[page.id]??[]).filter(k=>page.sections?.[k]&&typeof page.sections[k]==='object').map(k=>[k,cleanSection(page.sections[k])])),
    sectionOrder:(Array.isArray(page.sectionOrder)?page.sectionOrder:[]).filter((k,i,a)=>(SECTION_IDS[page.id]??[]).includes(k)&&a.indexOf(k)===i),
    layers:(Array.isArray(page.layers)?page.layers:[]).slice(0,MAX_LAYERS).map((layer,i)=>{
      const v=layer ?? {};
      return cleanLayer(v,safeId(v.id,'layer-'+(i+1),layers));
    }),
  };
}
function cleanDraft(input, legacyPages = []) {
  const legacy=input?.version===1 && Array.isArray(input.layers);
  if (!legacy && !(input?.version===2 && Array.isArray(input.pages) && input.pages.length)) throw Error('Use a template exported from Event Studio.');
  const event = input.event ?? {};
  const pages=legacy?[{id:'welcome',title:'Welcome',background:input.background,layers:input.layers},...legacyPages]:input.pages;
  const ids=new Set(),variantIds=new Set();
  return {
    version:2, coreDetails:draftCoreDetails(input.coreDetails), detailFields:draftDetailFields(input.detailFields), guestTheme: cleanTheme(input.guestTheme), wallpaper:cleanWallpaper(input.wallpaper),
    event: {
      name: str(event.name, 100), ...(event.dateFixed===true?{dateFixed:true}:{}), start: date(event.start), end: date(event.end), enabled: event.enabled === true,
      variants: (Array.isArray(event.variants) ? event.variants : []).slice(0,30).map((v, i) => {
        v = v ?? {};
        return {id:safeId(v.id,'variant-'+(i+1),variantIds), name:str(v.name,80), code:str(v.code,30),
          ...(v.fontNames===undefined?{}:{fontNames:giftFonts(v).map(f=>f.name)}), description:str(v.description,150), inputLabel:str(v.inputLabel,60), inputPlaceholder:str(v.inputPlaceholder,100), engravingPlacement:engravingPlacement(v.engravingPlacement), detailFields:draftDetailFields(v.detailFields), method:str(v.method,50), photo:imageSource(v.photo),
          colour:colour(v.colour,'#1A1A1A'), imageFit:v.imageFit==='cover'?'cover':'contain', photoBackdrop:colour(v.photoBackdrop,null),
          daily: integer(v.daily, 0, 0, 999999), total: integer(v.total, 0, 0, 999999)};
      })
    },
    pages:pages.slice(0,MAX_PAGES).map((page,index)=>cleanPage(page,index,ids)),
  };
}
function whiteBackgrounds(draft) {
  const {background,panel,surface,frame}=NEUTRAL_THEME;
  return {...draft,guestTheme:{...draft.guestTheme,background,panel,surface,frame},
    pages:draft.pages.map(p=>({...p,background,backgroundOverride:null}))};
}
const pageIndex = (draft,id) => Math.max(0,draft.pages.findIndex(page=>page.id===id));
function replacePage(draft,id,transform) {
  const index=draft.pages.findIndex(page=>page.id===id);
  if(index<0)return draft;
  const next=transform(draft.pages[index]);
  if(next===draft.pages[index])return draft;
  const pages=[...draft.pages];pages[index]=next;
  return {...draft,pages};
}
function center(layer, axis) {
  return {...layer, ...(axis !== 'y' && {x: Math.round((WIDTH-layer.w)/2)}), ...(axis !== 'x' && {y: Math.round((HEIGHT-layer.h)/2)})};
}
function snap(layer, x, y, threshold = 6) {
  const c = center(layer);
  const sx = Math.abs(x-c.x) <= threshold, sy = Math.abs(y-c.y) <= threshold;
  return { x: Math.round(clamp(sx?c.x:x,0,WIDTH-layer.w)), y: Math.round(clamp(sy?c.y:y,0,HEIGHT-layer.h)), sx, sy };
}
function eventIssues({name,start,end,variants}) {
  const issues = [];
  if (!name.trim()) issues.push('Enter an event name.');
  if (!start || !end || start > end) issues.push('Set a start and end date in order.');
  if (!variants.length || variants.some(v => !v.name.trim())) issues.push('Give each product variant a name.');
  if (variants.some(v => v.daily > v.total)) issues.push('Daily stock cannot be higher than total stock.');
  return issues;
}
module.exports = { navigationSlot, pageColour, SECTION_IDS, cleanSection, cleanCopyStyle, WIDTH, HEIGHT, MAX_LAYERS, MAX_PAGES, NEUTRAL_THEME, cleanTheme, WALLPAPER_OPTIONS, cleanWallpaper, wallpaperFor, wallpaperStyle, FONTS, PHOTO, cleanLayer, cleanDraft, center, snap, eventIssues, pageIndex, replacePage, whiteBackgrounds };
