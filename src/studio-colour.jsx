import React,{useRef,useState} from 'react';
import {createPortal} from 'react-dom';

const clamp=n=>Math.max(0,Math.min(1,n));
const hex=rgb=>'#'+rgb.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('').toUpperCase();
const channels=color=>[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
function hsv(color,lastHue=0){
  const [r,g,b]=channels(color).map(x=>x/255),v=Math.max(r,g,b),d=v-Math.min(r,g,b);
  const h=d?60*((v===r?(g-b)/d:v===g?2+(b-r)/d:4+(r-g)/d)+6)%360:lastHue;
  return {h,s:v?d/v:0,v};
}
function colorOf({h,s,v}){
  const component=n=>{const k=(n+h/60)%6;return 255*v*(1-s*Math.max(0,Math.min(k,4-k,1)))};
  return hex([component(5),component(3),component(1)]);
}
const hues=[0,18,40,52,105,175,203,225,275,315];
const spectrum=[[1,1],[.16,.98],[.30,.94],[.48,.89],[.76,.83],[.90,.62],[.86,.39]];
const palette=[...Array.from({length:10},(_,i)=>hex(Array(3).fill(255*i/9))),
  ...spectrum.flatMap(([s,v])=>hues.map(h=>colorOf({h,s,v})))];

export default function Colour({label,value,onChange,disabled=false}){
  const dialog=useRef(null);
  const [custom,setCustom]=useState(false),[model,setModel]=useState(()=>hsv(value));
  const [recent,setRecent]=useState([]);
  const update=next=>{setModel(next);onChange(colorOf(next))};
  const pick=color=>{setModel(hsv(color,model.h));onChange(color)};
  const sample=async()=>{try{const result=await new window.EyeDropper().open();pick(result.sRGBHex)}catch{}};
  const point=e=>{const r=e.currentTarget.getBoundingClientRect();update({...model,s:clamp((e.clientX-r.left)/r.width),v:1-clamp((e.clientY-r.top)/r.height)})};
  return <div className="ts-colour"><span>{label}</span><button type="button" aria-label={label} disabled={disabled}
    style={{width:32,height:26,background:value,border:'1px solid #888',borderRadius:5}} onClick={()=>{
      setModel(hsv(value));setCustom(false);dialog.current.showModal();
    }}/><code>{value.toUpperCase()}</code>{createPortal(<dialog ref={dialog} aria-label={label+' palette'} className="ts-palette"
      onClick={e=>{if(e.target===dialog.current)dialog.current.close()}}>
      <div className="ts-picker-body">
      {custom&&<section className="ts-custom" aria-label="Custom colour">
        <div className="ts-shade" aria-label="Choose shade" style={{backgroundColor:'hsl('+model.h+' 100% 50%)'}}
          onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);point(e)}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))point(e)}}>
          <i style={{left:model.s*100+'%',top:(1-model.v)*100+'%'}}/></div>
        <div className="ts-hue"><i style={{background:value}}/><input aria-label="Hue" type="range" min="0" max="359" value={Math.round(model.h)} onChange={e=>update({...model,h:Number(e.target.value)})}/></div>
        <div className="ts-rgb">{channels(value).map((n,i)=><label key={i}><input aria-label={['Red','Green','Blue'][i]} type="number" min="0" max="255" value={n} onChange={e=>{const rgb=channels(value);rgb[i]=Math.max(0,Math.min(255,Number(e.target.value)));pick(hex(rgb))}}/>{'RGB'[i]}</label>)}</div>
      </section>}
      <section className="ts-grid-panel"><div className="ts-swatch-grid">{palette.map((c,i)=><button type="button" key={i} aria-label={'Select '+c} aria-pressed={value.toUpperCase()===c} onClick={()=>pick(c)} style={{background:c}}/>)}</div>
        <small>CUSTOM</small><div className="ts-custom-actions">
        <button type="button" title="Custom colour" aria-label="Custom colour" onClick={()=>setCustom(true)} style={{background:value}}/>
        <button type="button" aria-label="Add custom colour" onClick={()=>{setCustom(true);setRecent(list=>[value,...list.filter(c=>c!==value)].slice(0,4))}}>+</button>
        {typeof window.EyeDropper==='function'&&<button type="button" onClick={sample} aria-label="Eyedropper" title="Eyedropper">⌖</button>}
        {recent.map(c=><button type="button" key={c} aria-label={'Use '+c} style={{background:c}} onClick={()=>pick(c)}/>)}
        </div><button type="button" className="ts-close-picker" onClick={()=>dialog.current.close()}>Done</button>
      </section></div></dialog>,document.body)}</div>;
}
