import React,{useEffect,useRef,useState} from 'react';
import {engravingPlacement,DEFAULT_POSITION} from '../firebase-functions/engraving-placement';

export function EngravingPhoto({src,alt,text,placement,font,change}){
  const [measures,setMeasures]=useState(null);
  const [live,setLive]=useState(null);
  const pointer=useRef(null),svg=useRef(null);
  const image=measures?.src===src?measures:null;
  useEffect(()=>{
    if(!src)return;
    let valid=true;
    const picture=new Image();
    picture.onload=()=>{if(valid)setMeasures({src,w:picture.naturalWidth,h:picture.naturalHeight});};
    picture.src=src;return ()=>{valid=false;};
  },[src]);
  const w=image?.w||500,h=image?.h||400;
  const p=live??engravingPlacement(placement)??DEFAULT_POSITION;
  const x=p.x*w/100,y=p.y*h/100;
  const fontSize=Math.min(w,h)*p.size/100;
  const fromPointer=(e,inside=false)=>{
    const node=svg.current,matrix=node?.getScreenCTM();if(!matrix)return null;
    const point=node.createSVGPoint();point.x=e.clientX;point.y=e.clientY;
    const within=point.matrixTransform(matrix.inverse());
    if(inside&&(within.x<0||within.y<0||within.x>w||within.y>h))return null;
    const snap=n=>Math.abs(n-50)<1.5?50:n;
    return engravingPlacement({...p,x:snap(100*within.x/w),y:snap(100*within.y/h)});
  };
  const axes={ArrowLeft:['x',-1],ArrowRight:['x',1],ArrowUp:['y',-1],ArrowDown:['y',1]};
  return <svg ref={svg} xmlns="http://www.w3.org/2000/svg" role={change?'group':'img'}
    aria-label={change?'Engraving placement on product photo':alt} tabIndex={change?0:undefined}
    data-engraving-x={p.x} data-engraving-y={p.y}
    viewBox={'0 0 '+w+' '+h} style={{display:'block',width:'100%',height:'100%',touchAction:change?'none':undefined,cursor:change?'crosshair':undefined}}
    onPointerDown={change?e=>{
      if(e.button!==0||pointer.current!==null)return;
      const next=fromPointer(e,true);if(!next)return;
      pointer.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);setLive(next);
    }:undefined}
    onPointerMove={change?e=>{if(e.pointerId===pointer.current){const n=fromPointer(e);if(n)setLive(n);}}:undefined}
    onPointerUp={change?e=>{if(e.pointerId===pointer.current){pointer.current=null;const n=fromPointer(e);if(n)change(n);setLive(null);}}:undefined}
    onPointerCancel={change?()=>{pointer.current=null;setLive(null);}:undefined}
    onLostPointerCapture={change?()=>{pointer.current=null;setLive(null);}:undefined}
    onKeyDown={change?e=>{const a=axes[e.key];if(!a)return;e.preventDefault();change(engravingPlacement({...p,[a[0]]:p[a[0]]+a[1]*(e.shiftKey?5:1)}));}:undefined}>
    {image?<image href={src} x={0} y={0} width={w} height={h}/>:<>
      <rect width={w} height={h} rx="20" fill="#eef2f6"/>
      <rect x={w*.1} y={h*.1} width={w*.8} height={h*.8} rx="34" fill="#d9e1e9"/>
    </>}
    {change&&<g stroke="#2667c9" strokeWidth="1.4" strokeDasharray="6 4" pointerEvents="none">
      <line x1={x} y1="0" x2={x} y2={h}/><line x1="0" y1={y} x2={w} y2={y}/>
    </g>}
    <g transform={'translate('+x+' '+y+') rotate('+p.rotation+')'} pointerEvents="none">
      {change&&<circle r={fontSize*.9} fill="none" stroke="#2667c9" strokeWidth="2"/>}
      <text data-engraving-text="" textAnchor="middle" dominantBaseline="central" style={{fontFamily:font||'Arial,sans-serif',fontSize}}
        fill="#faf9f7" stroke="#30363c" strokeWidth={fontSize*.05} paintOrder="stroke">{text}</text>
    </g>
  </svg>;
}

export function EngravingPositionEditor({src,product,onChange,onUpload,onRemove}){
  const p=engravingPlacement(product.engravingPlacement)??DEFAULT_POSITION;
  const set=(key,v)=>onChange(engravingPlacement({...p,[key]:Number(v)}));
  return <section className="ts-gift-questions" aria-label="Engraving position">
    <h3>Engraving position</h3>
    <p>{src?'Drag the sample text to the right spot, or use the position controls.':'Upload a product photo to set the position on the actual gift.'}</p>
    <div className="ts-actions"><button onClick={onUpload}>{src?'Replace product photo':'Upload product photo'}</button>
      {src&&<button onClick={onRemove}>Remove photo</button>}</div>
    {src&&<div className="ts-engraving-editor"><EngravingPhoto src={src} alt={product.name} placement={p} text="Alex" change={onChange}/></div>}
    <div className="ts-gift-details-fields">
      <label>Across (%)<input aria-label="Engraving across" type="number" min="2" max="98" value={p.x} onChange={e=>set('x',e.target.value)}/></label>
      <label>Down (%)<input aria-label="Engraving down" type="number" min="2" max="98" value={p.y} onChange={e=>set('y',e.target.value)}/></label>
      <label>Size (%)<input aria-label="Engraving size" type="number" min="2" max="22" value={p.size} onChange={e=>set('size',e.target.value)}/></label>
      <label>Rotation (°)<input aria-label="Engraving rotation" type="number" min="-180" max="180" value={p.rotation} onChange={e=>set('rotation',e.target.value)}/></label>
    </div>
    <div className="ts-actions"><button onClick={()=>onChange({...p,x:50,y:50})}>Centre engraving</button>
      <button disabled={!product.engravingPlacement} onClick={()=>onChange(null)}>Use original position</button></div>
    <small>Preview only. Confirm the usable engraving area and machine placement separately.</small>
  </section>;
}
