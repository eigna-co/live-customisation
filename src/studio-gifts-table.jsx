import {configuredFonts,giftFonts,standard} from '../firebase-functions/gift-fonts';
import Colour from './studio-colour';
import React,{useState,useRef,useEffect} from 'react';
import {MAX_DETAIL_FIELDS,generatedColumn} from '../firebase-functions/detail-fields';
import {EngravingPositionEditor} from './engraving-placement';
import {studioGiftPhoto} from './studio-gift-photo';

function GiftFontChoices({gift,onChange}){
  const [name,setName]=useState(''),[error,setError]=useState('');
  const selected=giftFonts(gift).map(f=>f.name);
  const choices=[...new Set([...configuredFonts(gift).map(f=>f.name),...standard,...selected])];
  const save=names=>{
    try{
      giftFonts({...gift,fontNames:names});
      onChange(gift.id,{fontNames:names});
      setError('');return true;
    }catch(e){setError(e.message);return false;}
  };
  const add=()=>{
    const family=name.trim();
    if(selected.some(n=>n.toLowerCase()===family.toLowerCase())){setError('This font is already selected.');return;}
    if(save([...selected,family]))setName('');
  };
  return <fieldset><legend>Guest font choices</legend>
    {choices.map(n=><label key={n}><input type="checkbox" checked={selected.includes(n)} disabled={selected.length===1&&selected[0]===n}
      onChange={e=>save(e.target.checked?[...selected,n]:selected.filter(f=>f!==n))}/> {n}</label>)}
    <label>Other font family<input value={name} maxLength={60} placeholder="e.g. Garamond" onChange={e=>setName(e.target.value)}/></label>
    <button type="button" disabled={!name.trim()} onClick={add}>Add font</button>
    {error&&<small role="alert">{error}</small>}
  </fieldset>;
}

import {inclusiveDays} from '../firebase-functions/event-dates';

export default function StudioGiftsTable({start,end,locked=false,products,onAdd,onChange,onRemove,onMove,request,onUpload,onPreview,onPreviewGift,photo}){
  const [editing,setEditing]=useState(null),[newId,setNewId]=useState(null);
  const names=useRef(new Map());
  const active=products.find(v=>v.id===editing);
  useEffect(()=>{
    if(newId){
      names.current.get(newId)?.focus();
      setNewId(null);
    }
  },[newId,products.length]);
  useEffect(()=>{if(request?.id)setEditing(request.id);},[request]);
  function add(){
    const id=onAdd();
    if(id){setEditing(null);setNewId(id);}
  }
  const addQuestion=()=>{
    const fields=active.detailFields??[];
    if(fields.length>=MAX_DETAIL_FIELDS)return;
    const id='gift-'+(globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
    onChange(active.id,{detailFields:[...fields,{id,label:'New question',airtableColumn:'',required:false}]});
  };
  const updateQuestion=(id,patch)=>onChange(active.id,{detailFields:active.detailFields.map(f=>f.id===id?{...f,...patch}:f)});
  const removeQuestion=id=>onChange(active.id,{detailFields:active.detailFields.filter(f=>f.id!==id)});
  const days=inclusiveDays(start,end);
  const qty=value=>Math.max(0,Math.min(999999,parseInt(value,10)||0));
  return <section className="ts-gift-manager" aria-label="Gift manager">
    <header className="ts-gift-manager-head">
      <div><h2>Event gifts <span className="ts-gift-count">{products.length}</span></h2>
        <p>Add one row per gift. The chosen gift goes in the order’s Airtable Gift field, not a new column for each gift.</p></div>
      <div className="ts-actions">
        <button onClick={onPreview}>Preview gift choices</button>
        <button className="ts-primary" disabled={locked||products.length>=30} onClick={add}><span aria-hidden="true">＋ </span>Add gift</button>
      </div>
    </header>
    <div className="ts-gift-table-scroll">
      <table className="ts-gift-table" aria-label="Event gifts">
        <thead><tr><th scope="col">Gift</th><th scope="col">Code</th><th scope="col">Total stock</th><th scope="col">Daily allocation</th><th scope="col">Actions</th></tr></thead>
        <tbody>
          {products.length===0&&<tr><td colSpan="5">No gifts yet. Use Add gift to create one.</td></tr>}
          {products.map((p,i)=><tr key={p.id}>
            <td><div className="ts-gift-name">
              {studioGiftPhoto(p,photo)?<img src={studioGiftPhoto(p,photo)} alt=""/>:<span className="ts-gift-placeholder" aria-hidden="true">◇</span>}
              <input disabled={locked} ref={el=>{if(el)names.current.set(p.id,el);else names.current.delete(p.id)}} aria-label={'Gift name '+(i+1)} maxLength={80} value={p.name}
                onChange={e=>onChange(p.id,{name:e.target.value})}/>
            </div></td>
            <td><input disabled={locked} aria-label={'Gift code '+(i+1)} maxLength={30} value={p.code??''} onChange={e=>onChange(p.id,{code:e.target.value})} placeholder="GIFT-01"/></td>
            <td><input aria-label={'Total stock '+(i+1)} type="number" min="0" max="999999" value={p.total} onChange={e=>onChange(p.id,{total:qty(e.target.value),...(days&&(!p.daily||p.daily===Math.ceil(p.total/days))?{daily:Math.ceil(qty(e.target.value)/days)}:{})})}/></td>
            <td><input aria-label={'Daily cap '+(i+1)} aria-invalid={p.daily>p.total||undefined} type="number" min="0" max="999999" value={p.daily} onChange={e=>onChange(p.id,{daily:qty(e.target.value)})}/>{days>0&&<small>Suggested: {Math.ceil(p.total/days)} per day</small>}</td>
            <td><div className="ts-actions ts-gift-row-actions">
              <button aria-expanded={editing===p.id} aria-label={'Details for '+(p.name||'gift '+(i+1))} onClick={()=>setEditing(editing===p.id?null:p.id)}>Details</button>
              <button disabled={locked} aria-label={'Remove '+(p.name||'gift '+(i+1))} className="ts-remove-gift" title="Remove gift (can be undone)" onClick={()=>{onRemove(p.id);if(editing===p.id)setEditing(null)}}>−</button>
            </div></td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <small className="ts-gift-footnote">{products.some(p=>p.daily>p.total)?'Daily cap cannot exceed total stock.': days?days+' event day'+(days===1?'':'s')+'. Unclaimed daily stock carries forward on confirmed dates.':'Choose start and end dates for a suggested daily allocation.'}</small>
    {active&&<div className="ts-gift-details" aria-label="Gift details">
      <h3>{active.name||'Gift'} details</h3>
      <div className="ts-gift-details-fields">
        <label>Description<textarea rows={2} maxLength={150} value={active.description??''} onChange={e=>onChange(active.id,{description:e.target.value})}/></label>
        <label>Personalisation method<input maxLength={50} value={active.method??''} onChange={e=>onChange(active.id,{method:e.target.value})}/></label>
        <Colour label="Gift colour" value={active.colour} onChange={colour=>onChange(active.id,{colour})}/>
      </div>
      <div className="ts-gift-details-fields">
        <label>Photo fit<select aria-label="Photo fit" value={active.imageFit??'contain'} onChange={e=>onChange(active.id,{imageFit:e.target.value})}><option value="contain">Show full photo</option><option value="cover">Fill photo area</option></select></label>
        <Colour label="Photo backdrop" value={active.photoBackdrop??'#F5F6F7'} onChange={photoBackdrop=>onChange(active.id,{photoBackdrop})}/>
        <button disabled={!active.photoBackdrop} onClick={()=>onChange(active.id,{photoBackdrop:null})}>Reset photo backdrop</button>
      </div>
      <GiftFontChoices key={active.id} gift={active} onChange={onChange}/>
      <EngravingPositionEditor key={active.id} src={studioGiftPhoto(active,photo)} product={active}
        onChange={engravingPlacement=>onChange(active.id,{engravingPlacement})} onUpload={()=>onUpload(active.id)}
        onRemove={()=>onChange(active.id,{photo:''})}/>
      <section className="ts-gift-questions" aria-label="Personalisation for this gift">
        <h3>What guests fill in for this gift</h3>
        <div className="ts-gift-details-fields">
          <label>Main input label<input maxLength={60} value={active.inputLabel??''} placeholder="e.g. Name to print" onChange={e=>onChange(active.id,{inputLabel:e.target.value})}/></label>
          <label>Main input example<input maxLength={100} value={active.inputPlaceholder??''} placeholder="e.g. Alex Tan" onChange={e=>onChange(active.id,{inputPlaceholder:e.target.value})}/></label>
        </div>
        <small>The main entry still goes to Decoration. Extra questions can have their own Airtable columns.</small>
        <div className="ts-gift-table-scroll">
          <table className="ts-gift-table" aria-label="Gift-specific questions">
            <thead><tr><th>Extra question</th><th>Airtable column</th><th>Required</th><th>Remove</th></tr></thead>
            <tbody>{!(active.detailFields?.length)&&<tr><td colSpan={4}>No extra questions for this gift.</td></tr>}
            {(active.detailFields??[]).map((f,i)=><tr key={f.id}>
              <td><input aria-label={'Gift question '+(i+1)} maxLength={60} value={f.label} onChange={e=>updateQuestion(f.id,{label:e.target.value})}/></td>
              <td><input aria-label={'Gift Airtable column '+(i+1)} maxLength={60} value={f.airtableColumn} placeholder={generatedColumn(f.label,f.id)} onChange={e=>updateQuestion(f.id,{airtableColumn:e.target.value})}/></td>
              <td><input type="checkbox" aria-label={'Gift requires answer '+(i+1)} checked={f.required} onChange={e=>updateQuestion(f.id,{required:e.target.checked})}/></td>
              <td><button className="ts-remove-gift" aria-label={'Remove gift question '+(i+1)} onClick={()=>removeQuestion(f.id)}>−</button></td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="ts-actions"><button disabled={(active.detailFields?.length??0)>=MAX_DETAIL_FIELDS} onClick={addQuestion}>+ Add gift question</button>
          <button onClick={()=>onPreviewGift(active.id)}>Preview this gift’s form</button></div>
      </section>
      <div className="ts-actions">
        <button disabled={locked||products[0]?.id===active.id} onClick={()=>onMove(active.id,-1)}>Move gift up</button>
        <button disabled={locked||products.at(-1)?.id===active.id} onClick={()=>onMove(active.id,1)}>Move gift down</button>
        <button onClick={()=>setEditing(null)}>Done</button></div>
    </div>}
  </section>;
}
