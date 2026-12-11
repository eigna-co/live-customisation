import React,{createContext,useContext} from 'react';
import {fixedContactSlot} from '../firebase-functions/detail-fields';
import {navigationSlot,FONTS,wallpaperStyle} from './template-model';

export const GuestPreviewContext=createContext(null);
export function useGuestCopy(slot,fallback){
  const view=useContext(GuestPreviewContext);
  return fixedContactSlot(slot)?fallback:(view?.copy?.[slot]??fallback);
}
export function GuestText({slot,children,fallback,values={},format}){
  const view=useContext(GuestPreviewContext);
  const original=fallback??(typeof children==='string'?children:'');
  const dateSlot=slot==='date-label';
  const custom=dateSlot||fixedContactSlot(slot)||navigationSlot(slot)?undefined:view?.copy?.[slot];
  const value=format?format(custom??original):custom==null?children:custom.replace(/\{([a-z]+)\}/g,(match,key)=>Object.hasOwn(values,key)?values[key]:match);
  const c=view?.copyStyles?.[slot],style=c?{fontFamily:FONTS[c.font],color:c.color??undefined,fontSize:c.fontSize??undefined,
    ...(c.x||c.y?{position:'relative',left:c.x,top:c.y}:{}),
    ...(c.align?{display:'inline-block',width:'100%',textAlign:c.align}:{}),
    ...(c.width?{display:'inline-block',width:c.width,maxWidth:'100%'}:{})}:undefined;
  if(dateSlot||!view?.onCopy)return style||custom!=null?<span style={{...style,whiteSpace:'pre-wrap'}}>{value}</span>:value;
  return <EditableCopy key={slot} {...{slot,style,value}} format={format} source={custom??original} onCopy={view.onCopy} selected={view.selectedCopy===slot} onBox={navigationSlot(slot)?undefined:view.onCopyBox}/>;
}

function EditableCopy({slot,style,value,source,onCopy,selected,onBox,format}){
  const [editing,setEditing]=React.useState(false);
  const node=React.useRef(null);
  const initial=React.useRef(''),session=React.useRef(null);
  React.useLayoutEffect(()=>{
    if(!editing)return;
    const el=node.current;
    if(!format)el.textContent=initial.current;
    el.focus({preventScroll:true});
    const selection=window.getSelection();
    selection.selectAllChildren(el);
  },[editing]);
  const box=React.useRef(null),drag=React.useRef(null);
  const begin=e=>{
    e.preventDefault();e.stopPropagation();
    if(!onBox||fixedContactSlot(slot)){onCopy(slot,source);return}
    if(!selected){onCopy(slot,source);if(e.key!=='Enter')return}
    initial.current=source;session.current={};
    setEditing(true);
  };
  const frame=(kind)=>{
    const start=e=>{
      if(e.button!==0)return;
      e.preventDefault();e.stopPropagation();
      const rect=box.current.getBoundingClientRect();
      drag.current={cx:e.clientX,cy:e.clientY,x:style?.left||0,y:style?.top||0,width:box.current.offsetWidth,scale:rect.width/(box.current.offsetWidth||1),group:{}};
      e.currentTarget.setPointerCapture(e.pointerId);
    };
    const move=e=>{
      const d=drag.current;
      if(!d||!e.currentTarget.hasPointerCapture(e.pointerId))return;
      const dx=Math.round((e.clientX-d.cx)/d.scale),dy=Math.round((e.clientY-d.cy)/d.scale);
      if(!dx&&!dy&&!d.moved)return;
      d.moved=true;
      const left=kind.endsWith('left');
      const width=Math.max(16,Math.min(1200,d.width+(left?-dx:dx)));
      onBox(slot,kind.startsWith('edge')?{x:d.x+dx,y:d.y+dy}:{width,...(left?{x:d.x+d.width-width}:{})},d.group);
    };
    return <i key={kind} aria-hidden="true" className={'ts-frame-handle '+kind} onPointerDown={start} onPointerMove={move}
      onLostPointerCapture={()=>{drag.current=null}} onClick={e=>{e.preventDefault();e.stopPropagation()}}/>;
  };
  return <span ref={box} className={'ts-copy-box'+(selected?' is-selected':'')} style={style} data-site-copy={slot}>
    {!editing?<span key="display" className="ts-copy-display" title={!onBox||fixedContactSlot(slot)?'Style text':selected?'Click to type':'Select text box'}
      onClick={begin} onKeyDown={e=>{if(e.key==='Enter'||e.key===' ')begin(e)}} tabIndex={0}>{value||'Edit text'}</span>:
    <span key="editor" ref={node} className="ts-copy-input" contentEditable="plaintext-only"
    role="textbox" aria-label={'Edit '+slot} aria-multiline="true" suppressContentEditableWarning
    onClick={e=>{e.preventDefault();e.stopPropagation()}}
    onInput={e=>{
      const el=e.currentTarget;
      const limit=onCopy(slot,el.innerText,session.current);
      if(el.innerText.length>limit){
        el.textContent=el.innerText.slice(0,limit);
        const selection=window.getSelection();selection.selectAllChildren(el);selection.collapseToEnd();
      }
    }}
    onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey))){e.preventDefault();e.currentTarget.blur()}}}
    onBlur={()=>setEditing(false)}>{format?format(initial.current):null}</span>}
    {onBox&&selected&&!editing&&['edge-top','edge-bottom','edge-left','edge-right','top-left','top-right','bottom-left','bottom-right'].map(frame)}
    </span>;
}

export function GuestSection({id,label,children,style,optional=false,manage, ...props}){
  const view=useContext(GuestPreviewContext);
  const s=view?.sections?.[id];
  if(optional&&s?.hidden&&!view?.onSection)return null;
  const custom=s?{
    ...(s.background?{backgroundColor:s.background,backgroundImage:'none'}:{}),
    ...(s.text?{color:s.text,'--fg':s.text,'--fg-dim':s.text}:{}),
    ...(s.radius!==null?{borderRadius:s.radius}:{}),
    ...(s.padding!==null?{padding:s.padding}:{}),
    ...(s.align?{textAlign:s.align}:{}),...wallpaperStyle(s.wallpaper),
  }:null;
  const selectSection=e=>{
    if(e.target.closest('button,input,textarea,select,a,[data-site-copy],[contenteditable]'))return;
    e.stopPropagation();view.onSection(id,label,optional);
  };
  const selection=view?.onSection?{
    role:'region','aria-label':label,tabIndex:0,'data-selected':view.selectedSection===id||undefined,
    onClick:selectSection,onKeyDown:e=>{
      if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();selectSection(e)}
    }
  }:{};
  return <div {...props} {...selection} data-guest-section={id} style={{...style,...custom}}>
    {view?.onSection&&manage}
    {optional&&s?.hidden?<small>Hidden on the guest website</small>:children}
  </div>;
}
export function GuestSections({children}){
  const view=useContext(GuestPreviewContext);
  const items=React.Children.toArray(children);
  const order=view?.sectionOrder??[];
  if(!order.length)return items;
  const ids=items.map(x=>x.props?.id).filter(Boolean);
  const desired=[...order.filter(id=>ids.includes(id)),...ids.filter(id=>!order.includes(id))];
  let i=0;
  return items.map(node=>{if(!node.props?.id)return node;const id=desired[i++];return items.find(x=>x.props?.id===id);});
}
