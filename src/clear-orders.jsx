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
  const active=useRef(null);
  useEffect(()=>{active.current=backup;return ()=>{active.current=null;};},[backup,token]);
  useEffect(()=>{
    setVerified(null);
    if(!backup?.records.length || clearing || (!backup.saved && selected!==backup))return;
    let stopped=false,timer;
    async function check(){
      try{
        const digest=await snapshotDigest(backup.columns,backup.records);
        const result=await api('staff-check-export',{digest},token);
        if(stopped)return;
        if(!result.current){
          invalidate();message('Airtable changed. Download the latest Excel file before clearing.');return;
        }
        setVerified(backup);
      }catch{if(!stopped)setVerified(null);}
      if(!stopped)timer=setTimeout(check,5000);
    }
    check();
    return ()=>{stopped=true;clearTimeout(timer);};
  },[backup,selected,clearing,token]);
  async function clear(){
    if(clearing || !backup || verified!==backup)return;
    if(!window.confirm('Clear '+backup.records.length+' Airtable entries? This deletes all customer details in these rows. The Excel file is your backup.'))return;
    setClearing(true);setVerified(null);
    let rows=backup.records;
    try{
      while(active.current===backup){
        const digest=await snapshotDigest(backup.columns,rows);
        const result=await api(rows.length?'staff-clear-airtable':'staff-check-export',{digest,confirmed:true},token);
        if(active.current!==backup)return;
        if(!result.current)throw Error('Airtable changed during the check.');
        if(!rows.length){message('Verified that the Airtable orders table is empty.');break;}
        const removed=new Set(result.deleted);
        if(!removed.size || ![...removed].every(id=>rows.some(row=>row.id===id)))throw Error('Incomplete clear.');
        rows=rows.filter(row=>!removed.has(row.id));
      }
    }catch{if(active.current===backup)message('Clear stopped. Download the current Airtable entries before trying again.');}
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
    <button type="button" disabled={!backup || backup!==verified || clearing} onClick={clear}>{clearing?'Clearing…':'Clear Airtable entries'}</button>
  </>;
}
