import eventConfig from '../firebase-functions/event-config.json';
import {balancedImageBounds} from './image-bounds';
import IconButton from './studio-icon-button';
import Colour,{EditHistory} from './studio-colour';
import React, {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {seed,otherPages} from './template-pages';
import {GuestSitePreview} from './app';
import {fixedContactSlot,generatedColumn,CORE_COLUMNS,draftCoreDetails} from '../firebase-functions/detail-fields';
import {DEFAULT_POSITION} from '../firebase-functions/engraving-placement';
import StudioGiftsTable from './studio-gifts-table';
import {Artwork,PublishedArtwork,textStyle} from './guest-artwork';
import { navigationSlot, pageColour, SECTION_IDS, cleanSection, cleanCopyStyle, WIDTH, HEIGHT, MAX_LAYERS, MAX_PAGES, NEUTRAL_THEME, cleanTheme, FONTS, PHOTO, cleanLayer, cleanDraft, center, snap, eventIssues, pageIndex, replacePage, whiteBackgrounds, WALLPAPER_OPTIONS, cleanWallpaper, wallpaperFor, wallpaperStyle } from './template-model';
import studioStyles from './template-studio.css';

const key='tge-event-studio-draft-v1';
const MAX_TEMPLATE_BYTES=8*1024*1024;
const siteSteps=[['welcome','Welcome'],['details','Details'],['gift','Choose gift'],['personalise','Personalise'],['ticket','Collection ticket'],['done','Done']];
const fontNames={sans:'Arial',rounded:'Verdana',serif:'Georgia',mono:'Monospace'};
const paletteLabels={background:'Page background',panel:'Card background',surface:'Secondary surface',text:'Text',muted:'Secondary text',accent:'Accent / buttons',buttonText:'Button text',frame:'Desktop backdrop'};
const uid=()=>globalThis.crypto?.randomUUID?.() ?? 'layer-'+Date.now()+'-'+Math.random().toString(36).slice(2);
const common=(id,fields)=>cleanLayer(fields,id);
const loadExisting=()=>{ try { const raw=localStorage.getItem(key); if(raw) return cleanDraft(JSON.parse(raw),otherPages); } catch {} return seed(); };
function initial(live=false){
  const base=live?seed():loadExisting();
  if(live)base.event={...base.event,variants:eventConfig.products.map(p=>({
    id:p.id,name:p.name,code:p.code??'',description:p.blurb??'',photo:'',method:'',
    colour:'#343B3A',daily:p.dailyQuantity,total:p.quantity,detailFields:p.detailFields??[],
    inputLabel:p.inputLabel??'',inputPlaceholder:p.inputPlaceholder??'',fontNames:p.personalisation.fonts.map(f=>f.name)
  }))};
  return {...base,detailFields:eventConfig.detailFields??[],coreDetails:draftCoreDetails(eventConfig.coreDetails)};
}
function download(value) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='event-template.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function readImage(file,centre=false) {
  return new Promise((resolve,reject)=>{
    if(!file || !['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>12*1024*1024) return reject(Error('Choose a PNG, JPEG or WebP image up to 12 MB.'));
    const url=URL.createObjectURL(file), image=new Image();
    image.onload=()=>{
      try {
        const c=document.createElement('canvas'), ratio=Math.min(1,1000/Math.max(image.naturalWidth,image.naturalHeight));
        c.width=Math.max(1,Math.round(image.naturalWidth*ratio)); c.height=Math.max(1,Math.round(image.naturalHeight*ratio));
        c.getContext('2d').drawImage(image,0,0,c.width,c.height);
        if(centre){
          const ctx=c.getContext('2d');
          const pixels=ctx.getImageData(0,0,c.width,c.height);
          const bounds=balancedImageBounds(pixels.data,c.width,c.height);
          if(bounds.width!==c.width||bounds.height!==c.height){
            c.width=bounds.width;c.height=bounds.height;
            ctx.putImageData(pixels,-bounds.x,-bounds.y);
          }
        }
        const src=c.toDataURL('image/webp',.86);
        if(src.length>=1300000) throw Error('This image is too large. Try a smaller export.');
        resolve({src, w:c.width, h:c.height});
      }catch(err){reject(err)}finally{URL.revokeObjectURL(url)}
    };
    image.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Could not open this picture.'))};
    image.src=url;
  });
}
function textOffsetAt(element,x,y){
  const hit=document.caretPositionFromPoint?.(x,y);
  const legacy=hit?null:document.caretRangeFromPoint?.(x,y);
  const node=hit?.offsetNode??legacy?.startContainer;
  const offset=hit?.offset??legacy?.startOffset;
  const painted=element.querySelector('.ts-copy');
  if(!node||!painted?.contains(node))return undefined;
  const range=document.createRange();range.selectNodeContents(painted);range.setEnd(node,offset);
  return range.toString().length;
}
function InlineCanvasText({initial,layer,onChange,onDone,focusCanvas}){
  const ref=useRef(null);
  useLayoutEffect(()=>{
    const node=ref.current;if(!node)return;
    node.textContent=initial.text;
    node.focus({preventScroll:true});
    const range=document.createRange();
    if(node.firstChild)range.setStart(node.firstChild,Math.min(initial.offset??initial.text.length,initial.text.length));
    else range.setStart(node,0);
    range.collapse(true);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);
  },[initial]);
  return <span ref={ref} contentEditable="plaintext-only" suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Edit on canvas"
    className="ts-copy ts-inline-copy" style={textStyle(layer)}
    onInput={e=>{let t=e.currentTarget.innerText;if(t.length>600){t=t.slice(0,600);e.currentTarget.textContent=t;const s=window.getSelection();s.selectAllChildren(e.currentTarget);s.collapseToEnd()}onChange(t)}}
    onBlur={()=>onDone()} onPointerDown={e=>e.stopPropagation()}
    onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();onDone(true);focusCanvas()}
      else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();onDone();focusCanvas()}}}/>;
}
function fittingTextSize(layer) {
  const probe=document.createElement('div');
  Object.assign(probe.style,{...textStyle(layer),fontSize:layer.size+'px',
    position:'fixed',left:'-10000px',top:'0',visibility:'hidden',boxSizing:'border-box',
    width:layer.w+'px',padding:'0 4px',lineHeight:'1.04',whiteSpace:'pre-wrap',overflowWrap:'anywhere'});
  probe.textContent=layer.text;
  document.body.appendChild(probe);
  try{
    for(let size=layer.size;size>=8;size--){
      probe.style.fontSize=size+'px';
      if(probe.getBoundingClientRect().height<=layer.h+.25)return size;
    }
    return 0;
  }finally{probe.remove()}
}

function singaporeDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-SG', {
    timeZone: 'Asia/Singapore', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const part = type => parts.find(item => item.type === type).value;
  return [part('year'), part('month'), part('day')].join('-');
}

export default function TemplateStudio({onBack,photo=PHOTO,startInWebsite=false,publication,onPublish}) {
  const [draft,setDraft]=useState(()=>{
    if(publication?.draft)return cleanDraft(publication.draft,otherPages);
    const base=initial(!!onPublish);
    return publication?.event?cleanDraft({...base,event:{...base.event,...publication.event}},otherPages):base;
  }), draftRef=useRef(draft);
  const [pageId,setPageId]=useState(draft.pages[0].id),[selected,select]=useState(null),[preview,setPreview]=useState(false);
  const [website,setWebsite]=useState(startInWebsite),[siteStep,setSiteStep]=useState(0),[desktop,setDesktop]=useState(()=>window.innerWidth>600);
  const [native,setNative]=useState(null),[part,setPart]=useState(null),[review,setReview]=useState(false);
  const [giftEdit,setGiftEdit]=useState(null);
  const inspector=useRef(null),sectionFile=useRef(null),sectionTarget=useRef(null);
  const [productId,setProductId]=useState(null);
  const [panel,setPanel]=useState(null);
  const closePanel=()=>setPanel(null);
  const productFile=useRef(null),productTarget=useRef(null);
  const [wallScope,setWallScope]=useState('all');
  const wallFile=useRef(null),wallTarget=useRef(null);
  const [inline,setInline]=useState(null),inlineRef=useRef(null);
  const [locked,setLocked]=useState(publication?.draft?.event?.dateFixed===true);
  const revision=useRef(publication?.revision??'');
  const pendingSave=useRef(false);
  const [saving,setSaving]=useState(false);
  const [saved,setSaved]=useState(()=>JSON.stringify(draft));
  const [pendingText,setPendingText]=useState(false),[leaveAction,setLeaveAction]=useState(null);
  const dirty=React.useMemo(()=>JSON.stringify(draft)!==saved,[draft,saved])||pendingText;
  const [past,setPast]=useState([]),[future,setFuture]=useState([]),[message,setMessage]=useState('');
  const [guides,setGuides]=useState({}), [scale,setScale]=useState(1), [fit,setFit]=useState(null);
  const wrap=useRef(null), stage=useRef(null), pointer=useRef(null), file=useRef(null), json=useRef(null), replace=useRef(null);
  const index=pageIndex(draft,pageId), page=draft.pages[index];
  const detailsOnly=page.id==='details';
  const active=page.layers.find(l=>l.id===selected);
  const draftProduct=draft.event.variants.find(p=>p.id===productId&&p.name.trim())??draft.event.variants.find(p=>p.name.trim());
  const productImage=draftProduct?.photo===PHOTO?photo:draftProduct?.photo??'';
  const previewEvent={...draft.event,variants:draft.event.variants.map(p=>p.photo===PHOTO?{...p,photo}:p)};
  const guestPages=[...siteSteps.map(([id,title])=>({id,title:draft.pages.find(p=>p.id===id)?.title||title})),
    ...draft.pages.filter(p=>!siteSteps.some(([id])=>id===p.id)).map(p=>({id:p.id,title:p.title||'Untitled page'}))];
  const safeSiteStep=Math.min(siteStep,guestPages.length-1);
  const guestPage=draft.pages.find(p=>p.id===guestPages[safeSiteStep].id);
  const visiblePage=website?guestPage:page;
  const visibleWallpaper=wallpaperFor(draft,visiblePage);
  const scopeId=wallScope==='page'&&visiblePage?visiblePage.id:null;
  const selectedWallpaper=scopeId?visiblePage.wallpaper:draft.wallpaper;
  const wallpaperValue=selectedWallpaper??draft.wallpaper;
  const shownIndex=website?safeSiteStep:index, shownCount=website?guestPages.length:draft.pages.length;
  const navigate=i=>website?setSiteStep(i):goTo(draft.pages[i].id);
  const openWebsite=()=>leaving(()=>{closePanel();finishInline();setSiteStep(Math.max(0,guestPages.findIndex(p=>p.id===page.id)));setWebsite(true);setPreview(false)});
  const set=(value)=>{draftRef.current=value;setDraft(value);};
  const editingGroup=useRef(null),lastGroup=useRef(null);
  const grouped=(group,fn)=>{editingGroup.current=group;try{return fn()}finally{editingGroup.current=null}};
  const remember=prev=>{lastGroup.current=null;setPast(h=>[...h.slice(-39),prev]);setFuture([])};
  const edit=fn=>{const prev=draftRef.current;const next=fn(prev);if(next!==prev){const group=editingGroup.current;if(!group||lastGroup.current!==group)remember(prev);lastGroup.current=group;set(next)}};
  const undo=()=>{if(!past.length)return;lastGroup.current=null;const previous=draftRef.current;setFuture(f=>[previous,...f]);set(past.at(-1));setPast(p=>p.slice(0,-1))};
  const redo=()=>{if(!future.length)return;lastGroup.current=null;const previous=draftRef.current;setPast(p=>[...p,previous]);set(future[0]);setFuture(f=>f.slice(1))};
  const activePage=d=>d.pages[pageIndex(d,pageId)];
  const changePage=fn=>edit(d=>replacePage(d,activePage(d).id,fn));
  const editDesign=fn=>changePage(p=>{const next=fn(p);return next===p?p:{...next,useDesign:true}});
  const startInline=(l,offset)=>{if(!l||l.kind!=='text')return;finishInline();setNative(null);setPart(null);select(l.id);const same=draftRef.current.pages.find(p=>p.id===page.id)?.layers.find(x=>x.id===l.id)??l;const value={id:l.id,pageId:page.id,text:same.text,original:same.text,offset};inlineRef.current=value;setInline(value);};
  const updateInline=text=>{if(inlineRef.current){inlineRef.current={...inlineRef.current,text};setPendingText(text!==inlineRef.current.original)}};
  const finishInline=(cancel=false)=>{
    const value=inlineRef.current;
    if(!value)return;
    inlineRef.current=null;setInline(null);setPendingText(false);
    if(!cancel&&value.text!==value.original)change(value.id,{text:value.text},value.pageId);
  };
  const change=(id,fields,which=page.id)=>edit(d=>replacePage(d,which,p=>p.layers.some(l=>l.id===id)?({...p,useDesign:true,layers:p.layers.map(l=>l.id===id?cleanLayer({...l,...fields},id):l)}):p));
  const goTo=id=>{closePanel();finishInline();setNative(null);setPart(null);setReview(false);setPageId(id);if(id==='details')setWallScope('page');select(null);setGuides({});};
  function addPage(copy=false){
    if(draftRef.current.pages.length>=MAX_PAGES)return;
    const id=uid();
    edit(d=>{
      const at=pageIndex(d,pageId), p=d.pages[at];
      const next=copy?{...p,id,title:(p.title+' copy').slice(0,60)}:{id,title:'Untitled page',background:NEUTRAL_THEME.background,useDesign:true,layers:[]};
      return {...d,pages:[...d.pages.slice(0,at+1),next,...d.pages.slice(at+1)]};
    });
    goTo(id);
  }
  function deletePage(){
    if(draft.pages.length<=1)return;
    const next=draft.pages[index+1]??draft.pages[index-1];
    edit(d=>({...d,pages:d.pages.filter(p=>p.id!==page.id)}));goTo(next.id);
  }
  function movePage(delta){
    if(!draft.pages[index+delta])return;
    edit(d=>{const pages=[...d.pages];[pages[index],pages[index+delta]]=[pages[index+delta],pages[index]];return {...d,pages}});
    setPageId(page.id);
  }
  const changeWallpaper=(value,target=scopeId)=>edit(d=>{
    const cleaned=cleanWallpaper(value,{inherit:!!target});
    return target?replacePage(d,target,p=>({...p,wallpaper:cleaned})):{...d,wallpaper:cleaned};
  });
  async function uploadWallpaper(e){
    const candidate=e.target.files?.[0],target=wallTarget.current;
    e.target.value='';
    if(!candidate)return;
    try{
      const {src}=await readImage(candidate);
      const current=draftRef.current;
      if(target&&!current.pages.some(p=>p.id===target))throw Error('That page was removed. Choose another page for this wallpaper.');
      const previous=target?current.pages.find(p=>p.id===target)?.wallpaper:current.wallpaper;
      if(new Blob([JSON.stringify(current)]).size+src.length-(previous?.src?.length??0)+4096>MAX_TEMPLATE_BYTES)
        throw Error('The template has reached its image limit. Try a smaller wallpaper.');
      changeWallpaper({kind:'image',src,fit:'cover',position:'center',wash:70},target);
      setMessage('Wallpaper added.');
    }catch(err){setMessage(err.message);}
  }
  const changeSection=(id,fields)=>changePage(p=>({...p,sections:{...p.sections,[id]:cleanSection({...p.sections?.[id],...fields})}}));
  const clearSection=id=>changePage(p=>{
    const sections={...p.sections};delete sections[id];return {...p,sections};
  });
  const sectionGroups={welcome:[['welcome-hero','welcome-actions']],details:[['details-fields','details-actions']],
    gift:[['gift-list','gift-actions']],personalise:[['product-preview','decoration-fields','font-options']],
    ticket:[['ticket-card','ticket-status','ticket-actions']],done:[['done-message','done-promo']]};
  const allParts=SECTION_IDS[page.id]??[];
  const partOrder=[...(page.sectionOrder??[]),...allParts.filter(id=>!page.sectionOrder?.includes(id))];
  const partGroup=part?partOrder.filter(id=>sectionGroups[page.id]?.some(g=>g.includes(id)&&g.includes(part.id))):[];
  const partIndex=partGroup.indexOf(part?.id);
  const shiftSection=delta=>{
    const other=partGroup[partIndex+delta];if(!other)return;
    const order=[...partOrder],a=order.indexOf(part.id),b=order.indexOf(other);
    [order[a],order[b]]=[order[b],order[a]];
    changePage(p=>({...p,sectionOrder:order}));
  };
  async function uploadSection(e){
    const candidate=e.target.files?.[0],target=sectionTarget.current;
    e.target.value='';
    if(!candidate||!target)return;
    try{
      const {src}=await readImage(candidate);
      const d=draftRef.current,current=d.pages.find(p=>p.id===target.page);
      if(!current)throw Error('That page was removed.');
      const previous=current.sections?.[target.id]?.wallpaper?.src?.length??0;
      if(new Blob([JSON.stringify(d)]).size+src.length-previous+4096>MAX_TEMPLATE_BYTES)throw Error('The template has reached its image limit.');
      edit(d=>replacePage(d,target.page,p=>({...p,sections:{...p.sections,[target.id]:cleanSection({...p.sections?.[target.id],wallpaper:{kind:'image',src,wash:35}})}})));
      setMessage('Section wallpaper added.');
    }catch(err){setMessage(err.message);}
  }
  const setTheme=fields=>edit(d=>({...d,guestTheme:cleanTheme({...d.guestTheme,...fields})}));
  const dateInputs=useRef({});
  const readDates=()=>Object.fromEntries(['start','end'].map(field=>[
    field,dateInputs.current[field]?.value ?? draftRef.current.event[field]
  ]));
  const recordDate=e=>{
    const {name,value}=e.currentTarget;
    if(!locked && draftRef.current.event[name]!==value)eventChange({[name]:value});
  };
  const eventChange=fields=>edit(d=>({...d,event:{...d.event,...fields}}));
  const updateGift=(id,fields)=>{
    setProductId(id);
    eventChange({variants:draftRef.current.event.variants.map(v=>v.id===id?{...v,...fields}:v)});
  };
  const addGift=()=>{
    const variants=draftRef.current.event.variants;
    if(variants.length>=30)return null;
    const id=uid();
    eventChange({variants:[...variants,{id,name:'New gift',code:'',description:'',method:'',photo:'',colour:'#343B3A',daily:0,total:0}]});
    return id;
  };
  const moveGift=(id,delta)=>{
    const variants=[...draftRef.current.event.variants],i=variants.findIndex(v=>v.id===id),j=i+delta;
    if(i<0||j<0||j>=variants.length)return;
    [variants[i],variants[j]]=[variants[j],variants[i]];
    eventChange({variants});
  };
  const fields=draft.detailFields;

  const removeGift=id=>{
    const current=draftRef.current.event.variants;
    if(!current.some(v=>v.id===id))return;
    eventChange({variants:current.filter(v=>v.id!==id)});
    setMessage('Gift removed from the draft. Use Undo to restore it.');
  };
  const manageGifts=()=>setPanel('Gifts');
  const previewGifts=()=>leaving(()=>{setSiteStep(2);setWebsite(true);setPreview(false)});
  const chooseGiftPhoto=id=>{productTarget.current=id;productFile.current.click();};

  async function uploadProductPhoto(e){
    const id=productTarget.current, candidate=e.target.files?.[0];
    e.target.value='';
    if(!candidate)return;
    try{
      const {src}=await readImage(candidate,true);
      const current=draftRef.current;
      const existing=current.event.variants.find(p=>p.id===id);
      if(!existing)throw Error('This product no longer exists.');
      if(new Blob([JSON.stringify(current)]).size+src.length-(existing.photo?.length??0)+4096>MAX_TEMPLATE_BYTES)
        throw Error('The template has reached its image limit. Try a smaller product photo.');
      eventChange({variants:current.event.variants.map(p=>p.id===id?{...p,photo:src,engravingPlacement:p.engravingPlacement??DEFAULT_POSITION}:p)});
      setMessage('Product photo added.');
    }catch(err){setMessage(err.message)}
  }

  useEffect(()=>{
    setFit(!website&&active?.kind==='text'?fittingTextSize(active):null);
  },[active,website]);
  useEffect(()=>{
    const node=wrap.current;
    if(!node)return;
    const observer=new ResizeObserver(([entry])=>setScale(Math.min(1, Math.max(.3, (entry.contentRect.width-32)/WIDTH))));
    observer.observe(node);return ()=>observer.disconnect();
  },[website]);
  useEffect(()=>{
    if(!dirty)return;
    const warn=e=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);
  async function saveDraft(){
    if(pendingSave.current)return false;
    finishInline();
    try{
      if(!locked && dateInputs.current.start && dateInputs.current.end){
        const dates=readDates(),current=draftRef.current.event;
        if(dates.start!==current.start || dates.end!==current.end)eventChange(dates);
      }
      const event=draftRef.current.event, previousEvent=JSON.parse(saved).event;
      const today=singaporeDate();
      if(['start','end'].some(field=>event[field] && event[field]!==previousEvent[field] && event[field]<today)){
        setMessage('Choose today or a future date for the changed event date.');
        return false;
      }
      const snapshot=JSON.stringify(draftRef.current);
      if(onPublish){
        pendingSave.current=true;setSaving(true);
        const outgoing=JSON.parse(snapshot);
        if(locked)outgoing.event.dateFixed=true;
        const result=await onPublish(outgoing,revision.current);
        if(outgoing.event.dateFixed)setLocked(true);
        revision.current=result.revision;
        setMessage(result.warnings?.length?result.warnings.join(' '):'Saved live. Airtable columns checked.');
      }else localStorage.setItem(key,snapshot);
      setSaved(snapshot);
      return snapshot===JSON.stringify(draftRef.current);
    }catch(error){
      const message = onPublish ? (error.message || 'Live save failed. Please retry.') : 'Could not save in this browser. Export your template from Settings to keep a copy.';
      setMessage(message);
      if (onPublish && error.status === 422) window.alert(message);
      return false;
    }finally{pendingSave.current=false;setSaving(false);}
  }
  function leaving(action){
    finishInline();
    if(JSON.stringify(draftRef.current)!==saved)setLeaveAction(()=>action);
    else action();
  }
  function add(kind,props={},duplicate=false,which=page.id) {
    if(which==='details')return;
    setNative(null);
    const target=draftRef.current.pages.find(p=>p.id===which);
    if(!target)return;
    if(target.layers.length>=MAX_LAYERS) {setMessage('This layout has reached the 40-layer limit.');return;}
    const id=uid(), defaults={
      text:{name:'Text',text:'New text',w:250,h:64,bold:true},
      image:{name:'Picture',w:200,h:140},
      shape:{name:'Shape',w:225,h:68,fill:'#0C98D3',radius:20}
    };
    const base=common(id,{kind,...defaults[kind],...props});
    const layer=duplicate?common(id,{...base,x:base.x+12,y:base.y+12,name:(base.name||kind)+' copy'}):center(base);
    edit(d=>replacePage(d,which,p=>({...p,useDesign:true,layers:[...p.layers,layer]})));setPageId(which);select(id);setPreview(false);
  }
  function remove(){if(!active)return;editDesign(p=>({...p,layers:p.layers.filter(l=>l.id!==selected)}));select(null)}
  function order(dir){editDesign(d=>{const a=[...d.layers],i=a.findIndex(l=>l.id===selected),j=i+dir;if(i<0||j<0||j>=a.length)return d;[a[i],a[j]]=[a[j],a[i]];return {...d,layers:a}})}
  function start(e,l,resize=false,edge=false) {
    if(preview||e.button!==0||e.target.closest('[contenteditable]'))return;
    e.preventDefault();e.stopPropagation();
    if(!resize&&!edge&&l.kind==='text'){
      const rect=e.currentTarget.getBoundingClientRect();
      const edgeSize=Math.min(6,rect.height/5,rect.width/5);
      const inset=Math.min(e.clientX-rect.left,rect.right-e.clientX,e.clientY-rect.top,rect.bottom-e.clientY);
      if(inset>edgeSize){startInline(l,textOffsetAt(e.currentTarget,e.clientX,e.clientY));return;}
    }
    finishInline();setNative(null);setPart(null);select(l.id);stage.current.focus({preventScroll:true});
    stage.current.setPointerCapture(e.pointerId);
    const freshLayer=draftRef.current.pages.find(p=>p.id===page.id)?.layers.find(item=>item.id===l.id)??l;
    pointer.current={base:draftRef.current, pageId:page.id, l:freshLayer, sx:e.clientX,sy:e.clientY, scale:stage.current.getBoundingClientRect().width/WIDTH||scale, resize, id:e.pointerId};
  }
  function move(e){
    const p=pointer.current;if(!p||p.id!==e.pointerId)return;
    const {l}=p, dx=(e.clientX-p.sx)/p.scale,dy=(e.clientY-p.sy)/p.scale;
    if(Math.abs(dx)+Math.abs(dy)<1&&!p.moved)return;
    p.moved=true;
    let changes;
    if(p.resize) {
      const left=p.resize.includes('w'),top=p.resize.includes('n');
      const deltaX=left?-dx:dx,deltaY=top?-dy:dy;
      const maxW=left?l.x+l.w:WIDTH-l.x,maxH=top?l.y+l.h:HEIGHT-l.y;
      let w,h;
      if(l.kind==='image'&&!e.shiftKey){
        const base=1+(Math.abs(deltaX/l.w)>Math.abs(deltaY/l.h)?deltaX/l.w:deltaY/l.h);
        const f=Math.min(maxW/l.w,maxH/l.h,Math.max(24/l.w,24/l.h,base));
        w=Math.round(l.w*f);h=Math.round(l.h*f);
      }else{
        w=Math.max(24,Math.min(maxW,Math.round(l.w+deltaX)));
        h=Math.max(24,Math.min(maxH,Math.round(l.h+deltaY)));
      }
      changes={x:left?l.x+l.w-w:l.x,y:top?l.y+l.h-h:l.y,w,h};
    } else {
      const g=snap(l,l.x+dx,l.y+dy,e.altKey?-1:6);changes={x:g.x,y:g.y};setGuides(g);
    }
    set(replacePage(p.base,p.pageId,current=>({...current,useDesign:true,layers:current.layers.map(v=>v.id===l.id?cleanLayer({...l,...changes},l.id):v)})));
  }
  function stop(e,cancel=false){
    const p=pointer.current;if(!p||p.id!==e.pointerId)return;
    pointer.current=null;setGuides({});
    if(cancel){set(p.base);return}
    if(p.moved)remember(p.base);
  }
  function shortcut(e){
    const key=e.key.toLowerCase();
    if(!preview&&!website&&(e.ctrlKey||e.metaKey)&&(key==='z'||key==='y')&&(!e.target.closest('input,textarea,[contenteditable]')||e.target.closest('.ts-palette'))){
      e.preventDefault();(key==='y'||e.shiftKey)?redo():undo();return;
    }
    if(e.target.closest('input,textarea,select,button,[contenteditable]'))return;
    if(e.key==='PageUp'&&shownIndex>0){e.preventDefault();navigate(shownIndex-1);return}
    if(e.key==='PageDown'&&shownIndex<shownCount-1){e.preventDefault();navigate(shownIndex+1);return}
    if(preview||website)return;
    if(!active)return;
    if(e.key==='Enter'){e.preventDefault();startInline(active);return}
    const d=e.shiftKey?10:1;
    const keys={ArrowLeft:{x:active.x-d},ArrowRight:{x:active.x+d},ArrowUp:{y:active.y-d},ArrowDown:{y:active.y+d}};
    if(keys[e.key]){e.preventDefault();change(active.id,keys[e.key]);}
    if(e.key==='Delete'){e.preventDefault();remove()}
  }
  async function imageFile(e){
    const selectedFile=e.target.files?.[0], target=replace.current;
    e.target.value=''; replace.current=null;
    if(!selectedFile)return;
    try{
      const {src,w,h}=await readImage(selectedFile,true);
      const doc=draftRef.current, page=doc.pages.find(p=>p.id===(target?.pageId??pageId));
      if(!page)return;
      const previous=target?.layerId?page.layers.find(l=>l.id===target.layerId)?.src?.length??0:0;
      if(new Blob([JSON.stringify(doc)]).size+src.length-previous+4096>MAX_TEMPLATE_BYTES)
        throw Error('This template has reached its image limit. Remove a picture or use a smaller file.');
      if(target?.layerId)change(target.layerId,{src},target.pageId);
      else {const f=Math.min(300/w,280/h,1);add('image',{name:selectedFile.name,src,w:Math.max(24,w*f),h:Math.max(24,h*f)},false,target?.pageId??page.id);}
      setMessage('');
    }catch(err){setMessage(err.message)}
  }
  async function load(e){
    const chosen=e.target.files?.[0];e.target.value='';
    if(!chosen)return;
    try {
      if(chosen.size>MAX_TEMPLATE_BYTES)throw Error('This template is too large to import.');
      const next=cleanDraft(JSON.parse(await chosen.text()),otherPages);edit(current=>{
        const fixed=current.pages.find(p=>p.id==='details');
        const visual=next.pages.find(p=>p.id==='details');
        const pages=next.pages.filter(p=>p.id!=='details');
        if(fixed){
          const styles={...fixed.copyStyles};
          for(const [slot,style] of Object.entries(visual?.copyStyles??{})){
            styles[slot]={...styles[slot],fill:style.fill,font:style.font,fontSize:style.fontSize,color:style.color,align:style.align};
          }
          const sections={...fixed.sections};
          for(const [id,section] of Object.entries(visual?.sections??{})){
            sections[id]={...sections[id],background:section.background,text:section.text,wallpaper:section.wallpaper};
          }
          pages.splice(Math.min(current.pages.indexOf(fixed),pages.length),0,{...fixed,copyStyles:styles,sections,
            ...(visual?{wallpaper:visual.wallpaper,background:visual.background,backgroundOverride:visual.backgroundOverride}:{})});
        }
        return {...next,pages,coreDetails:current.coreDetails,detailFields:current.detailFields};
      });goTo(draftRef.current.pages[0].id);setMessage('Template loaded.');setPreview(false);setWebsite(false);
    }catch(err){setMessage(err instanceof SyntaxError?'This is not a valid template file.':err.message)}
  }
  const issues=eventIssues(draft.event);
  const textLayer=active?.kind==='text'&&page.useDesign?active:null;
  const canEditOriginal=siteSteps.some(([id])=>id===page.id);
  const focusProperties=()=>requestAnimationFrame(()=>inspector.current?.scrollIntoView({block:'nearest'}));
  const editSlot=(slot,text,typing=false)=>{
    closePanel();finishInline();select(null);setPart(null);
    const core=page.id==='details'&&Object.keys(CORE_COLUMNS).find(k=>slot===k+'-label');
    const detail=page.id==='details'&&fields.find(f=>slot==='detail-'+f.id+'-label');
    const giftField=page.id==='personalise'&&draftProduct?.detailFields?.find(f=>slot==='gift-question-'+f.id+'-label');
    const saved=core?draft.coreDetails[core]:detail||giftField;
    const limit=core||detail||giftField?60:500;
    text=text.slice(0,limit);
    const selection={slot,text,core:core||null,detail:detail?.id,giftField:giftField?.id,giftId:giftField?draftProduct.id:null,airtableColumn:saved?.airtableColumn??'',required:!!saved?.required,hidden:!!saved?.hidden};
    setNative(current=>typing&&current?.slot===slot?{...current,text}:selection);
    if(typing&&!detailsOnly&&!navigationSlot(slot)&&!fixedContactSlot(slot)&&(!(core||detail||giftField)||text.trim()))grouped(typing,()=>saveSlot(selection,false));
    return limit;
  };
  const selectPart=(id,label,optional)=>{closePanel();finishInline();select(null);setNative(null);setPart({id,label,optional});};
  const copyStyle=native?cleanCopyStyle(page.copyStyles?.[native.slot]):null;
  const updateCopyStyle=fields=>changePage(p=>({...p,copyStyles:{...p.copyStyles,[native.slot]:cleanCopyStyle({...copyStyle,...fields})}}));
  const partStyle=part?cleanSection(page.sections?.[part.id]):null;
  const updateMapping=selection=>{setNative(selection);saveSlot(selection,false)};
  const editGiftFromPage=id=>{setPanel('Gifts');setGiftEdit({id});document.querySelector('.ts-gift-manager')?.scrollIntoView({block:'nearest'});};
  const saveSlot=(selection=native,close=true)=>{
    if(!selection)return;
    const {slot,text,core,detail,giftField,giftId,airtableColumn,required,hidden}=selection;
    if(core||detail||giftField){
      if(!text.trim()){setMessage('Give this field a label before saving.');return;}
      edit(d=>{
        const next=replacePage(d,page.id,p=>{const copy={...p.copy};delete copy[slot];return {...p,copy};});
        if(giftField)return {...next,event:{...next.event,variants:next.event.variants.map(v=>v.id===giftId?
          {...v,detailFields:v.detailFields.map(f=>f.id===giftField?{...f,label:text.trim().slice(0,60),airtableColumn:airtableColumn.trim(),required}:f)}:v)}};
        return core?{...next,coreDetails:draftCoreDetails({...d.coreDetails,[core]:{label:text,airtableColumn,hidden}})}:
          {...next,detailFields:d.detailFields.map(f=>f.id===detail?{...f,label:text.trim().slice(0,60),airtableColumn:airtableColumn.trim(),required}:f)};
      });
    }else changePage(p=>({...p,copy:{...p.copy,[slot]:text}}));
    if(close)setNative(null);
  };
  const editArt=({height,scale:actualScale})=><div ref={stage} role="region" aria-label="Design canvas" tabIndex={0} className="ts-guest-artboard ts-edit-stage"
    style={{width:WIDTH,height,transform:'scale('+actualScale+')'}}
    onPointerMove={move} onPointerUp={e=>stop(e)} onPointerCancel={e=>stop(e,true)}
    onPointerDown={e=>{if(e.target===stage.current){finishInline();setNative(null);select(null)}}}>
      {page.layers.map(l=><div key={l.id} data-layer={l.id}
        className={'ts-layer'+(selected===l.id?' ts-selected':'')} style={{left:l.x,top:l.y,width:l.w,height:l.h,cursor:l.kind==='text'?'text':'move'}}
        onPointerDown={e=>start(e,l)}>
        {inline?.id===l.id&&inline.pageId===page.id?<InlineCanvasText initial={inline} layer={l} onChange={updateInline}
          onDone={finishInline} focusCanvas={()=>stage.current?.focus({preventScroll:true})}/>:<Artwork layer={l} photo={productImage}/>}
      </div>)}
      {active&&<div className="ts-handles" style={{left:active.x,top:active.y,width:active.w,height:active.h}}>
        {['n','e','s','w'].map(edge=><div key={edge} className={'ts-move-edge ts-move-edge-'+edge} title="Drag edge to move" onPointerDown={e=>start(e,active,false,true)}/>)}
        {['nw','ne','sw','se'].map(c=><div key={c} className={'ts-handle ts-handle-'+c} title="Drag corner to resize" onPointerDown={e=>start(e,active,c)}/>)}
      </div>}
      {guides.sx&&<span className="ts-guide ts-guide-x"/>}{guides.sy&&<span className="ts-guide ts-guide-y"/>}
    </div>;
  const choosePicture=()=>{replace.current={pageId:page.id};file.current.click();};
  return <EditHistory.Provider value={{run:grouped,undo,redo,canUndo:!!past.length,canRedo:!!future.length}}><div className={'ts'+(preview||website?' ts-preview-mode':'')} onKeyDown={shortcut}><style>{studioStyles}</style>
    <header className="ts-simple-bar"><div className="ts-simple-title">{onBack&&<button onClick={()=>leaving(onBack)}>Back to queue</button>}<h1>Event Studio</h1>
      <small role="status">{saving?'Saving…':dirty?'Unsaved changes':onPublish?(revision.current?'Saved live':'Ready to publish'):'Saved locally'}</small></div>

      {!website&&<><div className="ts-icon-group"><IconButton label="Undo" onClick={undo} disabled={!past.length}/><IconButton label="Redo" onClick={redo} disabled={!future.length}/></div>
      <div className="ts-icon-group"><IconButton disabled={detailsOnly} label="Add text" onClick={()=>{closePanel();add('text')}}/><IconButton disabled={detailsOnly} label="Add image" onClick={()=>{closePanel();choosePicture()}}/></div>
      <select aria-label="Settings" value={panel||''} onChange={e=>setPanel(e.target.value||null)}><option value="">Settings</option>
        {['Page settings','Appearance','Layers','Gifts','Event setup','Airtable setup','Template files'].filter(v=>!detailsOnly||!['Page settings','Layers'].includes(v)).map(v=><option key={v}>{v}</option>)}</select></>}
      {!website&&<button type="button" className="ts-primary" disabled={saving||(!dirty&&!onPublish)} onClick={saveDraft}>Save</button>}
      <button className="ts-primary" onClick={()=>{if(website){const id=guestPages[safeSiteStep]?.id;if(id)goTo(id);setWebsite(false);setPreview(false)}else openWebsite()}}>{website?'Back to editing':'Guest preview'}</button>
    </header>
    {leaveAction&&<dialog className="ts-save-reminder" aria-labelledby="ts-leave-heading" ref={node=>{if(node&&!node.open)node.showModal()}} onCancel={()=>setLeaveAction(null)}>
      <h2 id="ts-leave-heading">Save your changes?</h2><p>Your edits haven’t been saved in this browser.</p>
      <div className="ts-actions"><button autoFocus onClick={()=>setLeaveAction(null)}>Keep editing</button>
        <button onClick={()=>{setLeaveAction(null);leaveAction()}}>Continue without saving</button>
        <button className="ts-primary" disabled={saving} onClick={async()=>{if(await saveDraft()){setLeaveAction(null);leaveAction()}}}>Save and continue</button></div>
    </dialog>}

    <input hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload product photo file" ref={productFile} onChange={uploadProductPhoto}/>
    <input hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload section wallpaper file" ref={sectionFile} onChange={uploadSection}/>
    <input hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload wallpaper file" ref={wallFile} onChange={uploadWallpaper}/>
    <input hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label="Choose picture file" ref={file} onChange={imageFile}/>
    <input hidden type="file" accept=".json,application/json" aria-label="Import template file" ref={json} onChange={load}/>
    {message&&<p className="ts-message" role="status">{message} <button onClick={()=>setMessage('')}>Dismiss</button></p>}
    {!website&&panel&&<section className="ts-settings-panel"><header><h2>{panel}</h2><button onClick={closePanel}>Close</button></header>
      {panel==='Template files'&&<div className="ts-actions"><button onClick={()=>json.current.click()}>Import template</button><button onClick={()=>download(draft)}>Export template</button></div>}
      {panel==='Appearance'&&<><Colour label="This page colour" value={pageColour(draft.guestTheme,page)} onChange={backgroundOverride=>changePage(p=>({...p,backgroundOverride}))}/>
        <button onClick={()=>changePage(p=>({...p,backgroundOverride:null,background:NEUTRAL_THEME.background}))}>Use site colour</button>
    {<details className="ts-theme"><summary>Guest website colours</summary>
      <div className="ts-theme-colours">{Object.entries(paletteLabels).map(([k,label])=><Colour key={k} label={label} value={draft.guestTheme[k]} onChange={value=>setTheme({[k]:value})}/>)}</div>
      <div className="ts-actions"><button onClick={()=>edit(whiteBackgrounds)}>Apply white backgrounds</button></div>
    </details>}
    <details className="ts-theme ts-wallpapers"><summary>Background &amp; wallpaper</summary>
      <div className="ts-wallpaper-header">
        <div className="ts-actions" aria-label="Wallpaper scope">
          <button aria-pressed={!scopeId} onClick={()=>setWallScope('all')}>All pages</button>
          <button aria-pressed={!!scopeId} disabled={!visiblePage} onClick={()=>setWallScope('page')}>This page</button>
        </div>
      </div>
      <div className="ts-wallpaper-options">
        {scopeId&&<button aria-pressed={!selectedWallpaper} onClick={()=>changeWallpaper(null)}><span className="ts-wallpaper-swatch" style={{backgroundColor:draft.guestTheme.background,...wallpaperStyle(draft.wallpaper)}}/>Use site background</button>}
        {Object.entries(WALLPAPER_OPTIONS).map(([kind,label])=><button key={kind} aria-pressed={selectedWallpaper?.kind===kind}
          onClick={()=>changeWallpaper({kind})}><span className="ts-wallpaper-swatch" style={{backgroundColor:draft.guestTheme.background,...wallpaperStyle({kind})}}/>{label}</button>)}
        <button aria-pressed={selectedWallpaper?.kind==='image'} onClick={()=>{wallTarget.current=scopeId;wallFile.current.click()}}>
          <span className="ts-wallpaper-swatch ts-wallpaper-upload" style={selectedWallpaper?.kind==='image'?wallpaperStyle(selectedWallpaper):{}}>{selectedWallpaper?.kind==='image'?'':'＋'}</span>
          {selectedWallpaper?.kind==='image'?'Replace image':'Upload image'}
        </button>
      </div>
      {wallpaperValue.kind==='image'&&<div className="ts-wallpaper-tools">
        <label>Image fit<select value={wallpaperValue.fit} onChange={e=>changeWallpaper({...wallpaperValue,fit:e.target.value})}><option value="cover">Fill page</option><option value="contain">Show full image</option></select></label>
        <label>Image position<select value={wallpaperValue.position} onChange={e=>changeWallpaper({...wallpaperValue,position:e.target.value})}><option value="center">Centre</option><option value="top">Top</option><option value="bottom">Bottom</option></select></label>
        <label>White overlay · {wallpaperValue.wash}%<input aria-label="White overlay" type="range" min="0" max="95" step="5" value={wallpaperValue.wash} onChange={e=>changeWallpaper({...wallpaperValue,wash:Number(e.target.value)})}/></label>
      </div>}
    </details>
</>}
      {panel==='Layers'&&<>          <div className="ts-layers">{[...page.layers].reverse().map(l=><button key={l.id} aria-pressed={selected===l.id} onClick={()=>{closePanel();setNative(null);setPart(null);select(l.id);setPreview(false);if(!page.useDesign)changePage(p=>({...p,useDesign:true}));}}>{l.name||l.kind}<small>{l.kind}</small></button>)}</div>
</>}
      {panel==='Page settings'&&<><button disabled={draft.pages.length>=MAX_PAGES} onClick={()=>addPage()}>Add page</button>        
          <label className="ts-check"><input type="checkbox" checked={page.useDesign} onChange={e=>changePage(p=>({...p,useDesign:e.target.checked}))}/> Show canvas design to guests</label>
          <label>Page name<input maxLength={60} value={page.title} onChange={e=>changePage(p=>({...p,title:e.target.value}))} onBlur={()=>{if(!page.title.trim())changePage(p=>({...p,title:'Untitled page'}))}}/></label>
          <div className="ts-actions"><button disabled={index===0} onClick={()=>movePage(-1)}>Move earlier</button><button disabled={index===draft.pages.length-1} onClick={()=>movePage(1)}>Move later</button><button disabled={draft.pages.length>=MAX_PAGES} onClick={()=>addPage(true)}>Duplicate page</button><button disabled={draft.pages.length<=1||canEditOriginal} className="ts-danger" onClick={deletePage}>Remove page</button></div>
        
</>}
      {panel==='Event setup'&&<>          <h2>Availability</h2>
          <label>Event name<input value={draft.event.name} onChange={e=>eventChange({name:e.target.value.slice(0,100)})}/></label>
          <div className="ts-fields">{[['start','Start date'],['end','End date']].map(([field,label])=>
            <label key={field}>{label}<input type="date" disabled={locked} name={field} min={singaporeDate()}
              onFocus={e=>{e.currentTarget.min=singaporeDate()}}
              ref={node=>{dateInputs.current[field]=node}} value={draft.event[field]}
              onInput={recordDate} onChange={recordDate}/></label>)}</div>
          {onPublish&&<label><input type="checkbox" checked={locked||draft.event.dateFixed===true} disabled={locked||!draft.event.start||!draft.event.end} onChange={e=>eventChange({...readDates(),dateFixed:e.target.checked})}/> Fix event dates and lock the gift list on Save{draft.event.start && draft.event.end ? ' ('+draft.event.start+' to '+draft.event.end+')' : ''}</label>}
          <h2>Event products</h2><p>Manage the available gifts and stock in the table.</p>
          <button onClick={manageGifts}>Manage gifts</button>
          {!!issues.length&&<ul className="ts-issues">{issues.map(x=><li key={x}>{x}</li>)}</ul>}
</>}
      {panel==='Gifts'&&<StudioGiftsTable start={draft.event.start} end={draft.event.end} locked={locked||draft.event.dateFixed===true} products={draft.event.variants}
      onAdd={addGift} onChange={updateGift} onRemove={removeGift} onMove={moveGift} request={giftEdit} onUpload={chooseGiftPhoto} onPreview={previewGifts} onPreviewGift={id=>leaving(()=>{setProductId(id);setSiteStep(3);setWebsite(true);setPreview(false)})} photo={photo}/>}
      {panel==='Airtable setup'&&<div>
      
      <p>Only guest inputs create columns. Design text and preview answers are never sent.</p>
      <ul>{Object.entries(draft.coreDetails).filter(([,f])=>f.airtableColumn&&!f.hidden).map(([key,f])=><li key={key}>{f.label||CORE_COLUMNS[key]} → <strong>{f.airtableColumn}</strong> (keeps {CORE_COLUMNS[key]} for the order flow)</li>)}
        {draft.coreDetails.company?.hidden&&<li>Company is not collected on this event’s form.</li>}
        {fields.filter(f=>f.label.trim()).map(f=><li key={f.id}>{f.label} → <strong>{f.airtableColumn||generatedColumn(f.label,f.id)}</strong></li>)}
        {draft.event.variants.flatMap(g=>(g.detailFields??[]).filter(f=>f.label.trim()).map(f=><li key={f.id}>{g.name}: {f.label} → <strong>{f.airtableColumn||generatedColumn(f.label,f.id)}</strong></li>))}
        <li><strong>Gift</strong> → {draft.event.variants.filter(g=>g.name.trim()).map(g=>g.name).join(', ')||'No draft gifts'} (one selected value per order)</li></ul>
      <small>For review only. Columns are generated in the test base during setup. New gifts still need stock and personalisation approval.</small>
    </div>}
    </section>}
    {!website&&textLayer&&<div className="ts-docbar" aria-label="Text formatting">      <div className="ts-toolgroup ts-manual-format">
        <select aria-label="Font family" disabled={!textLayer} value={textLayer?.font??'sans'} onChange={e=>change(textLayer.id,{font:e.target.value})}>{Object.entries(fontNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
        <input type="number" aria-label="Font size" min="8" max="120" disabled={!textLayer} value={textLayer?.size??''} onChange={e=>change(textLayer.id,{size:Number(e.target.value)})}/>
        {Object.entries({bold:['B','Bold'],italic:['I','Italic'],underline:['U','Underline']}).map(([id,[label,name]])=><button key={id} className={'ts-format-'+id} aria-label={name} aria-pressed={!!textLayer?.[id]} disabled={!textLayer} onClick={()=>change(textLayer.id,{[id]:!textLayer[id]})}>{label}</button>)}
        <Colour label="Font colour" disabled={!textLayer} value={textLayer?.fill??'#222523'} onChange={fill=>change(textLayer.id,{fill})}/>
        <select aria-label="Align text" disabled={!textLayer} value={textLayer?.align??'left'} onChange={e=>change(textLayer.id,{align:e.target.value})}>{['left','center','right'].map(k=><option key={k} value={k}>{k==='center'?'Centre':k[0].toUpperCase()+k.slice(1)}</option>)}</select>
      </div>
{fit>0&&fit<textLayer.size&&<button onClick={()=>change(textLayer.id,{size:fit})}>Fit text</button>}</div>}
    <div className={'ts-workspace ts-simple-workspace'+(!website&&(native||part||active)&&!panel?' has-selection':'')}>
      <nav className="ts-page-rail" aria-label="Pages"><h2>Pages</h2>
        {(website?guestPages:draft.pages).map((item,i)=><button key={item.id} aria-current={i===shownIndex?'page':undefined}
          onClick={()=>navigate(i)}><span>{i+1}</span>{item.title||'Untitled page'}</button>)}
      </nav>
      <section className="ts-preview" ref={wrap} aria-label="Canvas workspace">
        {website&&<button onClick={()=>setDesktop(!desktop)}>{desktop?'Mobile view':'Desktop view'}</button>}
        {!website&&page.id==='personalise'&&<div className="ts-actions ts-guest-switch" aria-label="Personalisation views"><button aria-pressed={!review} onClick={()=>{setReview(false);setNative(null);setPart(null);}}>Personalise form</button><button aria-pressed={review} onClick={()=>{setReview(true);setNative(null);setPart(null);}}>Review order screen</button></div>}
        <GuestSitePreview step={website?(safeSiteStep<siteSteps.length?safeSiteStep:-1):siteSteps.findIndex(([id])=>id===page.id)}
          onStep={website?setSiteStep:i=>{if(preview&&siteSteps[i])goTo(siteSteps[i][0])}} event={previewEvent} productId={productId} onProductChange={setProductId} theme={draft.guestTheme} photo={productImage} mobile={!desktop}
          copy={visiblePage?.copy} copyStyles={visiblePage?.copyStyles} wallpaper={visibleWallpaper} backgroundOverride={pageColour(draft.guestTheme,visiblePage)}
          coreDetails={draft.coreDetails} detailFields={fields.filter(f=>f.label.trim())} sections={visiblePage?.sections} sectionOrder={visiblePage?.sectionOrder} studioReview={!website&&page.id==='personalise'&&review}
          onSection={!website&&!preview?selectPart:undefined} onGift={!website&&!preview&&page.id==='gift'?editGiftFromPage:undefined}
          selectedSection={part?.id} selectedCopy={native?.slot} onCopy={!website&&!preview?editSlot:undefined}
          onBackdrop={!website?()=>{finishInline();select(null);setNative(null);setPart(null);setWallScope('page');setPanel('Appearance')}:undefined}
          onCopyBox={detailsOnly?undefined:(slot,changes,gesture)=>grouped(gesture,()=>changePage(p=>({...p,copyStyles:{...p.copyStyles,[slot]:cleanCopyStyle({...p.copyStyles?.[slot],...changes})}})))}
          renderDesign={website
            ? guestPage&&(guestPage.useDesign||safeSiteStep>=siteSteps.length)?(onAction)=><PublishedArtwork page={guestPage} photo={productImage} welcome={safeSiteStep===0} onAction={onAction} transparent/>:null
            : page.useDesign||!canEditOriginal?(onAction)=><PublishedArtwork page={page} photo={productImage} welcome={page.id==='welcome'} onAction={onAction}
              renderEditor={preview||detailsOnly?undefined:editArt} transparent/>:null}
          designHasAction={(website?guestPage:page)?.layers.some(l=>l.id==='button-copy'&&l.kind==='text'&&l.text.trim())}/>
      </section>
      {!website&&!panel&&(native||part||active)&&<aside ref={inspector} className="ts-pane ts-properties">
        <button className="ts-dismiss" aria-label="Close selection controls" onClick={()=>{finishInline();select(null);setNative(null);setPart(null)}}>×</button>
        {native&&!preview?<div className="ts-native-panel"><h3>Text</h3>
          {!detailsOnly&&!fixedContactSlot(native.slot)&&(native.core||native.detail||native.giftField)&&<details className="ts-field-mapping"><summary>Field settings</summary>
            <label>Airtable column name<input aria-label="Airtable column name" maxLength={60}
              placeholder={native.core?CORE_COLUMNS[native.core]:(generatedColumn(native.text,native.detail||native.giftField)??'Type a column name')}
              value={native.airtableColumn} onChange={e=>updateMapping({...native,airtableColumn:e.target.value})}/></label>
            <small>{native.core?'Leave blank to keep '+CORE_COLUMNS[native.core]+'. A different name adds a reporting column without overwriting order data.':'Leave blank to generate a column. A different name changes where new answers go.'}</small>
            {(native.detail||native.giftField)&&<label className="ts-check"><input type="checkbox" checked={native.required} onChange={e=>updateMapping({...native,required:e.target.checked})}/> Required answer</label>}
            {native.core==='company'&&<label className="ts-check"><input type="checkbox" checked={native.hidden} onChange={e=>updateMapping({...native,hidden:e.target.checked})}/> Hide Company for this event</label>}
            {native.core==='phone'&&<small>This stays a phone number for collection messages.</small>}
            {native.core==='email'&&<small>This stays an email address so one guest can’t claim twice.</small>}
          </details>}
          {(detailsOnly||fixedContactSlot(native.slot)||!native.slot.endsWith('-placeholder'))&&<>
            <label>Font<select aria-label="Text font" value={copyStyle.font||''} onChange={e=>updateCopyStyle({font:e.target.value})}><option value="">Default</option>{Object.entries(fontNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
            {navigationSlot(native.slot)&&<Colour label="Button colour" value={copyStyle.fill??(native.slot==='back-button'?pageColour(draft.guestTheme,page):draft.guestTheme.accent)} onChange={fill=>updateCopyStyle({fill})}/>}
            <Colour label="Selected text colour" value={copyStyle.color??draft.guestTheme.text} onChange={color=>updateCopyStyle({color})}/>
            <div className="ts-fields"><label>Text size<input type="number" min="8" max="90" value={copyStyle.fontSize??''} placeholder="Default" onChange={e=>updateCopyStyle({fontSize:e.target.value===''?null:Number(e.target.value)})}/></label>
              <label>Text alignment<select value={copyStyle.align??''} onChange={e=>updateCopyStyle({align:e.target.value})}><option value="">Default</option><option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option></select></label>
              {!detailsOnly&&!navigationSlot(native.slot)&&<details><summary>Position</summary><label>Horizontal offset<input type="number" min="-120" max="120" value={copyStyle.x} onChange={e=>updateCopyStyle({x:Number(e.target.value)})}/></label>
              <label>Vertical offset<input type="number" min="-120" max="120" value={copyStyle.y} onChange={e=>updateCopyStyle({y:Number(e.target.value)})}/></label></details>}</div>
            <button onClick={()=>changePage(p=>{const copyStyles={...p.copyStyles};delete copyStyles[native.slot];return {...p,copyStyles};})}>Reset text formatting</button>
          </>}
          <div className="ts-actions"><button onClick={()=>setNative(null)}>Done</button></div>
        </div>:partStyle&&!preview?<div className="ts-native-panel">
          <h3>{part.label}</h3>
          <Colour label="Section background" value={partStyle.background?.startsWith('#')?partStyle.background:draft.guestTheme.panel} onChange={background=>changeSection(part.id,{background})}/>
          <div className="ts-actions"><button onClick={()=>changeSection(part.id,{background:'transparent',wallpaper:null})}>Transparent</button><button onClick={()=>changeSection(part.id,{background:null,wallpaper:null})}>Default background</button></div>
          <Colour label="Section text colour" value={partStyle.text??draft.guestTheme.text} onChange={text=>changeSection(part.id,{text})}/>
          <div className="ts-fields">
            <label>Padding<input type="number" min="0" max="48" value={partStyle.padding??''} placeholder="Default" onChange={e=>changeSection(part.id,{padding:e.target.value===''?null:Number(e.target.value)})}/></label>
            <label>Rounded corners<input type="number" min="0" max="48" value={partStyle.radius??''} placeholder="Default" onChange={e=>changeSection(part.id,{radius:e.target.value===''?null:Number(e.target.value)})}/></label>
          </div>
          <label>Section text alignment<select value={partStyle.align??''} onChange={e=>changeSection(part.id,{align:e.target.value})}><option value="">Default</option><option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option></select></label>
          <label>Section wallpaper<select aria-label="Section wallpaper" value={partStyle.wallpaper?.kind??''} onChange={e=>{if(e.target.value==='image'){sectionTarget.current={id:part.id,page:page.id};sectionFile.current.click();}else changeSection(part.id,{wallpaper:e.target.value?{kind:e.target.value}:null});}}>
            <option value="">None</option>{Object.entries(WALLPAPER_OPTIONS).filter(([k])=>k!=='plain').map(([k,v])=><option key={k} value={k}>{v}</option>)}
            <option value="image">{partStyle.wallpaper?.kind==='image'?'Uploaded image':'Upload an image'}</option>
          </select></label>
          {partStyle.wallpaper?.kind==='image'&&<>
            <button onClick={()=>{sectionTarget.current={id:part.id,page:page.id};sectionFile.current.click();}}>Replace section image</button>
            <label>Section image fit<select value={partStyle.wallpaper.fit} onChange={e=>changeSection(part.id,{wallpaper:{...partStyle.wallpaper,fit:e.target.value}})}><option value="cover">Fill section</option><option value="contain">Show full image</option></select></label>
            <label>Section image position<select value={partStyle.wallpaper.position} onChange={e=>changeSection(part.id,{wallpaper:{...partStyle.wallpaper,position:e.target.value}})}><option value="center">Centre</option><option value="top">Top</option><option value="bottom">Bottom</option></select></label>
            <label>Section white overlay<input type="range" min="0" max="95" value={partStyle.wallpaper.wash} onChange={e=>changeSection(part.id,{wallpaper:{...partStyle.wallpaper,wash:Number(e.target.value)}})}/></label>
          </>}
          {!detailsOnly&&part.optional&&<label className="ts-check"><input type="checkbox" checked={partStyle.hidden} onChange={e=>changeSection(part.id,{hidden:e.target.checked})}/> Hide from guests</label>}
          {!detailsOnly&&partGroup.length>1&&<div className="ts-actions"><button disabled={partIndex===0} onClick={()=>shiftSection(-1)}>Move up</button><button disabled={partIndex===partGroup.length-1} onClick={()=>shiftSection(1)}>Move down</button></div>}
          <button onClick={()=>clearSection(part.id)}>Reset section styling</button>
        </div>:active&&page.useDesign&&!preview ? <>
          <label>Layer name<input value={active.name} onChange={e=>change(active.id,{name:e.target.value})}/></label>
          {active.kind==='text'&&<>
            <label>Text<textarea aria-label="Text" rows={3} value={active.text} onChange={e=>change(active.id,{text:e.target.value})}/></label>
            <div className="ts-fields"><label>Font<select value={active.font} onChange={e=>change(active.id,{font:e.target.value})}>{Object.keys(FONTS).map(f=><option key={f} value={f}>{({sans:'Sans',rounded:'Rounded',serif:'Serif',mono:'Mono'})[f]}</option>)}</select></label>
              <label>Size<input type="number" min="8" max="120" value={active.size} onChange={e=>change(active.id,{size:Number(e.target.value)})}/></label></div>
            <Colour label="Text colour" value={active.fill} onChange={fill=>change(active.id,{fill})}/>
            <label>Text alignment<select value={active.align} onChange={e=>change(active.id,{align:e.target.value})}>{['left','center','right'].map(a=><option key={a}>{a}</option>)}</select></label>
            <label className="ts-check"><input type="checkbox" checked={active.bold} onChange={e=>change(active.id,{bold:e.target.checked})}/> Bold</label>
          </>}
          {active.kind==='image'&&<><button onClick={()=>{replace.current={pageId:page.id,layerId:active.id};file.current.click()}}>Replace picture</button><label>Image fit<select value={active.fit} onChange={e=>change(active.id,{fit:e.target.value})}><option value="contain">Fit inside</option><option value="cover">Fill frame</option></select></label></>}
          {active.kind==='shape'&&<Colour label="Shape colour" value={active.fill} onChange={fill=>change(active.id,{fill})}/>}
          {active.kind!=='text'&&<label>Corner radius<input type="number" min="0" max="120" value={active.radius} onChange={e=>change(active.id,{radius:Number(e.target.value)})}/></label>}
          <h3>Position & size</h3>
          <div className="ts-fields">{[['X','x'],['Y','y'],['Width','w'],['Height','h']].map(([label,id])=><label key={id}>{label}<input type="number" value={active[id]} onChange={e=>change(active.id,{[id]:Number(e.target.value)})}/></label>)}</div>
          <div className="ts-actions ts-align"><button onClick={()=>change(active.id,center(active,'x'))}>Centre across</button><button onClick={()=>change(active.id,center(active,'y'))}>Centre down</button><button onClick={()=>change(active.id,center(active))}>Centre both</button></div>
          <div className="ts-actions"><button onClick={()=>order(1)}>Bring forward</button><button onClick={()=>order(-1)}>Send back</button><button onClick={()=>add(active.kind,active,true)}>Duplicate</button><button className="ts-danger" onClick={remove}>Delete</button></div>
        </>:<p>{preview?'Return to editing to change the design.':'Click page text, or choose an item in Layers.'}</p>}
      </aside>}
    </div>
  </div></EditHistory.Provider>;
}
