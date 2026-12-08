import React,{createContext,useContext} from 'react';
import {wallpaperStyle} from './template-model';

export const GuestPreviewContext=createContext(null);
export function useGuestCopy(slot,fallback){
  const view=useContext(GuestPreviewContext);
  return view?.copy?.[slot]??fallback;
}
export function GuestText({slot,children,fallback,values={}}){
  const view=useContext(GuestPreviewContext);
  const original=fallback??(typeof children==='string'?children:'');
  const custom=view?.copy?.[slot];
  const value=custom==null?children:custom.replace(/\{([a-z]+)\}/g,(match,key)=>Object.hasOwn(values,key)?values[key]:match);
  const c=view?.copyStyles?.[slot],style=c?{color:c.color??undefined,fontSize:c.fontSize??undefined,
    ...(c.x||c.y?{position:'relative',left:c.x,top:c.y}:{}),
    ...(c.align?{display:'inline-block',width:'100%',textAlign:c.align}:{})}:undefined;
  if(!view?.onCopy)return style?<span style={style}>{value}</span>:value;
  const open=e=>{e.preventDefault();e.stopPropagation();view.onCopy(slot,view.copy?.[slot]??original);};
  return <span className="ts-native-copy" title="Select to edit" style={style} data-site-copy={slot}
    onClick={open} onKeyDown={e=>{if(e.key==='Enter'||e.key===' ')open(e)}} tabIndex={0}>{value||'Edit text'}</span>;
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
  // The edit affordance is not inside any guest button and never appears publicly.
  return <div {...props} data-guest-section={id} style={{...style,...custom}}>
    {view?.onSection&&<button className="ts-part-edit" type="button" onClick={()=>view.onSection(id,label,optional)}>Edit {label.toLowerCase()}</button>}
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
