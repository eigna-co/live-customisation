import React, {useEffect,useState,useRef} from 'react';
import {snapshotDigest} from '../firebase-functions/orders-snapshot.mjs';

async function sameFile(a,b){
  if(!a || a.size!==b.size)return false;
  const [first,second]=await Promise.all([a.arrayBuffer(),b.arrayBuffer()]);
  const bytes=new Uint8Array(second);
  return new Uint8Array(first).every((value,index)=>value===bytes[index]);
}

export default function ClearOrders({api,backup,invalidate,token,message}){
  const [verified,setVerified]=useState(null);
  const [selected,setSelected]=useState(null);
  const [clearing,setClearing]=useState(false);
  const [reuse,setReuse]=useState({});
  const active=useRef(null);
  useEffect(()=>setReuse({}),[backup]);
  useEffect(()=>{active.current=backup;return ()=>{active.current=null;};},[backup,token]);
  useEffect(()=>{
    setVerified(null);
    if(!backup || (!backup.records.length && !backup.hasDates) || clearing || (!backup.saved && selected!==backup))return;
    let stopped=false,timer;
    const controller=new AbortController();
    function lock(text){
      stopped=true;
      clearTimeout(timer);
      controller.abort();
      setVerified(null);
      invalidate();
      message(text);
    }
    async function watch(){
      try{
        while(!stopped){
          const result=await api('staff-watch-export',{stamp:backup.stamp},token,controller.signal);
          if(!stopped && !result.current)lock('Event orders changed. Download the latest Excel file before clearing.');
        }
      }catch{
        if(!stopped)lock('The live order check disconnected. Download the current Excel file before clearing.');
      }
    }
    async function check(){
      try{
        const digest=await snapshotDigest(backup.columns,backup.records);
        const result=await api('staff-check-export',{digest,stamp:backup.stamp},token);
        if(stopped)return;
        if(!result.current){
          lock('Airtable changed. Download the latest Excel file before clearing.');return;
        }
        setVerified(backup);
      }catch{if(!stopped)setVerified(null);}
      if(!stopped)timer=setTimeout(check,5000);
    }
    watch();
    check();
    return ()=>{stopped=true;clearTimeout(timer);controller.abort();};
  },[backup,selected,clearing,token]);
  async function clear(){
    if(clearing || !backup || verified!==backup)return;
    const columns=backup.columns.filter(field=>field.studioQuestion && reuse[field.id]!==false);
    const cleanup=columns.length?' Available for reuse on the next publish: '+columns.map(c=>c.name).join(', ')+'.':'';
    if(!window.confirm('Reset the event and clear '+backup.records.length+' Airtable rows? Checkout will close. The site design, dates and gifts will return to the default draft. The Excel file is your backup. Airtable keeps the column headers.'+cleanup))return;
    setClearing(true);setVerified(null);
    let rows=backup.records;
    try{
      while(active.current===backup){
        const digest=await snapshotDigest(backup.columns,rows);
        const result=await api('staff-reset-event',{digest,stamp:backup.stamp,confirmed:true,reuseIds:columns.map(c=>c.id)},token);
        if(active.current!==backup)return;
        if(!result.current)throw Error('Airtable changed during the check.');
        if(!rows.length){
          if(!result.unlocked)throw Error('Event reset was not confirmed.');
          message('Event reset. Airtable is empty and checkout is closed. Open Event Studio to plan the next event.'+cleanup);
          break;
        }
        const removed=new Set(result.deleted);
        if(!removed.size || ![...removed].every(id=>rows.some(row=>row.id===id)))throw Error('Incomplete clear.');
        rows=rows.filter(row=>!removed.has(row.id));
      }
    }catch(error){if(active.current===backup)message((error.message||'Reset stopped.')+' Check order verification and download the latest Excel file before retrying.');}
    finally{if(active.current===backup)invalidate();setClearing(false);}
  }
  return <>
    {backup && !backup.saved && selected!==backup && <label>Verify downloaded Excel file to unlock Clear
      <input type="file" accept=".xlsx" onChange={async event=>{
        const file=event.target.files[0];
        const matches=await sameFile(file,backup.blob).catch(()=>false);
        if(active.current!==backup)return;
        if(matches)setSelected(backup);else message('Select the Excel file you just downloaded.');
      }}/>
    </label>}
    {backup?.columns.some(c=>c.studioQuestion) && <fieldset disabled={clearing}>
      <legend>Reuse question columns for the next event</legend>
      <p>Studio can rename checked columns for new gift questions. Uncheck any you want to keep, including columns used by Airtable automations.</p>
      {backup.columns.filter(c=>c.studioQuestion).map(c=><label key={c.id} style={{display:"flex",alignItems:"center",gap:"0.5rem"}}><input style={{width:"auto",flex:"0 0 auto",margin:0}} type="checkbox" checked={reuse[c.id]!==false}
        onChange={e=>setReuse({...reuse,[c.id]:e.target.checked})}/>{c.name}</label>)}
    </fieldset>}
    <button type="button" disabled={!backup || backup!==verified || clearing} onClick={clear}>{clearing?'Resetting event…':'Reset event and clear Airtable'}</button>
  </>;
}
