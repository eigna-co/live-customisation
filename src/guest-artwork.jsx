import React,{useEffect,useRef,useState} from 'react';
import {WIDTH,HEIGHT,FONTS,PHOTO} from './template-model';
export const textStyle=l=>({color:l.fill,fontFamily:FONTS[l.font],fontSize:l.size,fontWeight:l.bold?700:400,fontStyle:l.italic?'italic':'normal',textDecoration:l.underline?'underline':'none',textAlign:l.align});
export function Artwork({layer, photo}) {
  const {w,h}=layer;
  if(layer.kind==='image') {
    const src=layer.src === PHOTO ? photo : layer.src;
    return src ? <img draggable="false" alt="" src={src} style={{objectFit:layer.fit,borderRadius:layer.radius}}/> : <span className="ts-empty-image">Picture</span>;
  }
  if(layer.kind==='shape') return <span style={{background:layer.fill,borderRadius:layer.radius}}/>;
  return <span className="ts-copy" style={{width:w,height:h,...textStyle(layer)}}>{layer.text}</span>;
}
export function PublishedArtwork({page,photo,onAction,welcome,renderEditor,transparent=false}) {
  const ref=useRef(null),[scale,setScale]=useState(1);
  const end=Math.min(HEIGHT,Math.max(120,...page.layers.map(l=>l.y+l.h))+16);
  useEffect(()=>{
    const node=ref.current;if(!node)return;
    const observer=new ResizeObserver(([entry])=>setScale(entry.contentRect.width/WIDTH));
    observer.observe(node);return ()=>observer.disconnect();
  },[]);
  return <section className="ts-guest-artwork" ref={ref} aria-label="Canvas design on guest page" style={{height:end*scale,background:transparent?'transparent':page.background}}>
    {renderEditor?renderEditor({height:end,scale}):<div className="ts-guest-artboard" style={{width:WIDTH,height:end,transform:'scale('+scale+')'}}>
      {page.layers.map(l=>l.id==='button-copy'&&welcome&&onAction&&l.text.trim()?
        <button key={l.id} type="button" className="ts-art-action" style={{position:'absolute',left:l.x,top:l.y,width:l.w,height:l.h,...textStyle(l),background:'transparent',border:'0',cursor:'pointer'}} onClick={onAction}>{l.text}</button>:
        <div key={l.id} className="ts-layer" data-guest-layer={l.id} style={{left:l.x,top:l.y,width:l.w,height:l.h}}><Artwork layer={l} photo={photo}/></div>)}
    </div>}
  </section>;
}
