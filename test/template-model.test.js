const {test}=require('node:test');
const assert=require('node:assert/strict');
const {WIDTH,HEIGHT,PHOTO,cleanLayer,cleanDraft,center,snap,eventIssues,pageIndex,replacePage,NEUTRAL_THEME,cleanTheme,whiteBackgrounds,wallpaperStyle,wallpaperFor,cleanWallpaper}=require('../src/template-model');
test('centre and magnetic guides work independently and keep layers on the canvas',()=>{
  const layer=cleanLayer({x:13,y:20,w:108,h:50},'text');
  assert.deepEqual([center(layer).x,center(layer).y],[156,285]);
  assert.equal(center(layer,'x').y,20);
  assert.deepEqual(snap(layer,159,406),{x:156,y:406,sx:true,sy:false});
  assert.deepEqual(snap(layer,-90,900),{x:0,y:570,sx:false,sy:false});
  assert.equal(snap(layer,159,286,-1).x,159);
});
test('imports preserve safe local imagery, remove unsupported sources and constrain layout',()=>{
  const template=cleanDraft({version:1,layers:[
    {kind:'image',id:'image',src:PHOTO,x:20,w:700,h:900},
    {kind:'image',id:'image',src:'https://example.org/bad.png'},
    {kind:'image',src:'data:image/svg+xml;base64,AAAA'},
    {kind:'image',src:'data:image/png;base64,AAAA'},
  ]});
  const [a,b,c,d]=template.pages[0].layers;
  assert.deepEqual([a.x,a.w,a.h,a.src],[0,WIDTH,HEIGHT,PHOTO]);
  assert.notEqual(a.id,b.id);
  assert.equal(b.src,'');
  assert.equal(c.src,'');
  assert.equal(d.src,'data:image/png;base64,AAAA');
  assert.deepEqual(cleanDraft(JSON.parse(JSON.stringify(template))),template);
});
test('event validation flags invalid dates and stock without approving or altering inventory',()=>{
  const draft=cleanDraft({version:1,layers:[],event:{name:'Next event',start:'2026-02-31',end:'2026-02-28',variants:[{name:'Blue adaptor',daily:51,total:50}]}});
  assert.equal(draft.event.start,'');
  assert.deepEqual(eventIssues(draft.event),['Set a start and end date in order.','Daily stock cannot be higher than total stock.']);
  assert.deepEqual(eventIssues({...draft.event,start:'2026-02-20',variants:[{name:'Blue adaptor',daily:20,total:50}]}),[]);
  assert.throws(()=>cleanDraft({version:9,layers:[]}),/template exported/);
});

test('version 1 drafts migrate without changing the welcome layout and gain starter pages',()=>{
  const result=cleanDraft({version:1,background:'#FF3399',layers:[{id:'title',text:'My saved draft'}]},[{id:'details',title:'Details',layers:[{id:'title',text:'Name'}]}]);
  assert.equal(result.version,2);
  assert.deepEqual(result.pages.map(p=>p.id),['welcome','details']);
  assert.equal(result.pages[0].background,'#FF3399');
  assert.equal(result.pages[0].layers[0].text,'My saved draft');
  assert.equal(result.pages[1].layers[0].text,'Name');
});
test('page changes do not alter other pages even when layer IDs match',()=>{
  const d=cleanDraft({version:2,pages:[{id:'first',layers:[{id:'title',text:'One'}]},{id:'second',layers:[{id:'title',text:'Two'}]}]});
  const edited=replacePage(d,'second',p=>({...p,layers:[{...p.layers[0],text:'Edited'}]}));
  assert.deepEqual(edited.pages.map(p=>p.layers[0].text),['One','Edited']);
  assert.equal(edited.pages[0],d.pages[0]);
  assert.equal(pageIndex(d,'second'),1);
  assert.equal(pageIndex(d,'missing'),0);
  assert.deepEqual(cleanDraft(JSON.parse(JSON.stringify(edited))),edited);
  assert.throws(()=>cleanDraft({version:2,pages:[]}));
});

test('guest palette is independent of existing design, and can be round-tripped',()=>{
  const d=cleanDraft({version:2,guestTheme:{accent:'#445566',text:'url(https://example.invalid)'},pages:[{id:'welcome',background:'#FF3399',layers:[{id:'title',text:'Existing heading',fill:'#100120'}]}]});
  assert.equal(d.guestTheme.accent,'#445566');
  assert.equal(d.guestTheme.text,NEUTRAL_THEME.text);
  assert.equal(d.pages[0].background,'#FF3399');
  assert.equal(d.pages[0].layers[0].fill,'#100120');
  assert.deepEqual(cleanDraft(JSON.parse(JSON.stringify(d))),d);
  assert.deepEqual(cleanTheme(null),NEUTRAL_THEME);
});

test('export preserves per-page guest design activation and inline formatting',()=>{
 const input={version:2,pages:[{id:'welcome',useDesign:true,layers:[{id:'title',text:'New title',bold:true,italic:true,underline:true}]},{id:'details',layers:[]}]};
 const draft=cleanDraft(input);
 assert.equal(draft.pages[0].useDesign,true);
 assert.equal(draft.pages[1].useDesign,false);
 assert.equal(draft.pages[0].layers[0].italic,true);
 assert.equal(draft.pages[0].layers[0].underline,true);
 assert.deepEqual(cleanDraft(JSON.parse(JSON.stringify(draft))),draft);
});

test('white backgrounds apply to saved drafts without changing text, artwork or accent colours',()=>{
  const before=cleanDraft({version:2,guestTheme:{background:'#F5F4F1',frame:'#292D2B',accent:'#442277'},
    pages:[{id:'welcome',background:'#F5F4F1',layers:[{id:'title',text:'Custom heading',fill:'#442277'}]}]});
  const after=whiteBackgrounds(before);
  assert.equal(cleanTheme(null).background,'#FFFFFF');
  assert.equal(after.guestTheme.background,'#FFFFFF');
  assert.equal(after.guestTheme.frame,'#FFFFFF');
  assert.equal(after.guestTheme.accent,'#442277');
  assert.equal(after.pages[0].background,'#FFFFFF');
  assert.equal(before.pages[0].background,'#F5F4F1');
  assert.deepEqual(after.pages[0].layers,before.pages[0].layers);
});

test('wallpaper inherits from the site unless a page explicitly uses a preset or plain colour',()=>{
  const d=cleanDraft({version:2,wallpaper:{kind:'mist'},pages:[{id:'welcome'},{id:'details',wallpaper:{kind:'plain'}},{id:'gift',wallpaper:{kind:'dots'}}]});
  assert.equal(wallpaperFor(d,d.pages[0]).kind,'mist');
  assert.equal(wallpaperFor(d,d.pages[1]).kind,'plain');
  assert.equal(wallpaperFor(d,d.pages[2]).kind,'dots');
  assert.deepEqual(wallpaperStyle(wallpaperFor(d,d.pages[1])),{});
  assert.match(wallpaperStyle(wallpaperFor(d,d.pages[2])).backgroundRepeat,/repeat$/);
  assert.deepEqual(cleanDraft(JSON.parse(JSON.stringify(d))),d);
});
test('uploaded wallpaper accepts raster images only and bounds display controls',()=>{
  const image=cleanWallpaper({kind:'image',src:'data:image/png;base64,AAAA',position:'top',fit:'contain',wash:200});
  assert.equal(image.wash,95);
  assert.match(wallpaperStyle(image).backgroundImage,/data:image\/png;base64/);
  assert.equal(wallpaperStyle(image).backgroundPosition,'center, center top');
  assert.equal(wallpaperStyle(image).backgroundSize,'100% 100%, contain');
  for(const src of ['https://example.invalid/p.png','data:image/svg+xml;base64,AAAA',PHOTO]){
    assert.equal(cleanWallpaper({kind:'image',src}).kind,'plain');
  }
});

test('draft event products preserve independent identities and validated photos',()=>{
  const d=cleanDraft({version:2,pages:[{id:'welcome'}],event:{variants:[
    {id:'bottle',name:'Bottle',code:'BT-02',description:'Steel bottle',method:'Laser engraving',photo:'data:image/png;base64,AAAA',total:40,daily:20},
    {id:'bag',name:'Tote',code:'TB-01',method:'Screen print',photo:'https://example.invalid/bag.png',total:15,daily:10},
  ]}});
  assert.deepEqual(d.event.variants.map(p=>[p.id,p.code,p.method]),[['bottle','BT-02','Laser engraving'],['bag','TB-01','Screen print']]);
  assert.equal(d.event.variants[0].photo,'data:image/png;base64,AAAA');
  assert.equal(d.event.variants[1].photo,'');
  assert.deepEqual(cleanDraft(JSON.parse(JSON.stringify(d))),d);
});

test('native copy, section wallpaper and gift presentation round-trip without accepting unchecked CSS',()=>{
  const png='data:image/png;base64,AAAA';
  const d=cleanDraft({version:2,pages:[
    {id:'gift',backgroundOverride:'#DDFFBB',copy:{'next-button':'Select this gift','email-label':'Work email'},
     copyStyles:{'next-button':{fill:'#ff5500',color:'#222222',x:800,y:12,fontSize:16,align:'center'}},
     sectionOrder:['gift-actions','gift-list','gift-actions','unknown'],
     sections:{'gift-list':{wallpaper:{kind:'image',src:png},background:'transparent',padding:999},'ticket-status':{padding:10}}},
    {id:'details',sections:{'details-fields':{background:'url(https://example.invalid)',text:'not CSS'}}}],
    event:{variants:[{name:'Tote bag',photoBackdrop:'#999900',imageFit:'cover'}]}});
  const [gift,details]=d.pages;
  assert.equal(gift.backgroundOverride,'#DDFFBB');
  assert.equal(details.backgroundOverride,null);
  assert.equal(gift.copy['next-button'],undefined);
  assert.deepEqual(gift.copyStyles['next-button'],{fill:'#ff5500',color:'#222222',fontSize:16,x:0,y:0,align:'center'});
  assert.deepEqual(gift.sectionOrder,['gift-actions','gift-list']);
  assert.equal(gift.sections['gift-list'].wallpaper.src,png);
  assert.equal(gift.sections['gift-list'].padding,48);
  assert.equal(gift.sections['ticket-status'],undefined);
  assert.equal(details.sections['details-fields'].background,null);
  assert.equal(d.event.variants[0].imageFit,'cover');
  assert.equal(d.event.variants[0].photoBackdrop,'#999900');
  assert.deepEqual(cleanDraft(JSON.parse(JSON.stringify(d))),d);
});

test('engraving positions survive export per gift and clamp to usable numerical bounds',()=>{
  const d=cleanDraft({version:2,pages:[{id:'gift'}],event:{variants:[
    {id:'bag',name:'Tote',engravingPlacement:{x:68.2,y:35,size:9,rotation:-12}},
    {id:'cup',name:'Cup',engravingPlacement:{x:100,y:-99,size:900,rotation:500}},
    {id:'case',name:'Case'},
  ]}});
  assert.deepEqual(d.event.variants[0].engravingPlacement,{x:68,y:35,size:9,rotation:-12});
  assert.deepEqual(d.event.variants[1].engravingPlacement,{x:98,y:2,size:22,rotation:180});
  assert.equal(d.event.variants[2].engravingPlacement,null);
  assert.deepEqual(cleanDraft(JSON.parse(JSON.stringify(d))),d);
});
