import React, { useEffect, useRef, useState } from 'react';
import {ordersWorkbook} from './orders-workbook.mjs';
import ClearOrders from './clear-orders';
import TemplateStudio from './template-studio';
import { mirrorLabel, smsLabel, staffMessage } from './staff-copy';

async function api(action, payload = {}, token, signal) {
  const response = await fetch((action==='save-studio'||['staff-export-airtable','staff-check-export','staff-reset-event','staff-watch-export'].includes(action))?'/api/staff/studio/save':'/api/redemptions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ action, ...payload }), signal: signal ? AbortSignal.any([signal,AbortSignal.timeout(25000)]) : AbortSignal.timeout(action==='save-studio'?125000:25000),
  });
  const result = await response.json();
  if (!response.ok) { const error = new Error(result.error || 'Request failed'); error.status = response.status; throw error; }
  return result;
}
const advance = { Queued: 'Decorating', Decorating: 'Ready', Ready: 'Collected' };
const statusLabel = status => status === 'Decorating' ? 'Engraving' : status;
export default function StaffScreen() {
  const [studio,setStudio] = useState(null);
  async function openStudio(){
    setBusy(true);setError('');
    try{setStudio(await api('load-studio',{},sessionRef.current?.token));}
    catch(e){setError(e.message||'Could not load the live design.');}
    finally{setBusy(false);}
  }
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [session, setSession] = useState(null);
  const sessionRef = useRef(null);
  const refreshInFlight = useRef(false);
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState('Active');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [twilioBalance, setTwilioBalance] = useState(null);
  const [balanceDismissed, setBalanceDismissed] = useState(false);
  const logout = () => { setBackup(null); setExportMessage(''); setStudio(false); sessionRef.current = null; setSession(null); setOrders([]); setProducts([]); setLoaded(false); setLastUpdated(null); setTwilioBalance(null); setBalanceDismissed(false); };
  async function refresh(token = sessionRef.current?.token) {
    if (!token || refreshInFlight.current) return;
    refreshInFlight.current = true;
    try {
      const data = await api('staff-list-orders', {}, token);
      if (sessionRef.current?.token !== token) return;
      setOrders(data.orders); setProducts(data.products); setLoaded(true); setLastUpdated(new Date()); setError('');
      setTwilioBalance(data.twilioBalance || { state: 'Unavailable' });
    } catch (error) {
      if (sessionRef.current?.token !== token) return;
      if ([401, 403].includes(error.status)) logout();
      setTwilioBalance({ state: 'Unavailable' });
      setError(staffMessage(error));
    } finally { refreshInFlight.current = false; }
  }
  useEffect(() => {
    if (!session) return;
    refresh(session.token);
    const interval = setInterval(() => refresh(session.token), 15000);
    const expiry = setTimeout(() => { logout(); setError('Session expired. Please sign in again.'); }, Math.max(0, session.expiresAt - Date.now()));
    return () => { clearInterval(interval); clearTimeout(expiry); };
  }, [session]);
  async function login(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = await api('staff-sign-in', { email, password });
      const next = { token: result.idToken, expiresAt: Date.now() + result.expiresIn * 1000 };
      setPassword(''); sessionRef.current = next; setSession(next);
    } catch (error) { setError(staffMessage(error)); setPassword(''); }
    finally { setBusy(false); }
  }
  async function update(order, action = 'staff-update-status') {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await api(action, { orderId: order.id, version: order.version, status: advance[order.status] }, sessionRef.current.token);
      await refresh();
    } catch (error) { setError(staffMessage(error)); if ([401, 403].includes(error.status)) logout(); }
    finally { setBusy(false); }
  }
  const [exporting,setExporting]=useState(false);
  const [exportMessage,setExportMessage]=useState('');
  const [backup,setBackup]=useState(null);
  async function downloadOrders(){
    const token=sessionRef.current?.token;
    if(!token || exporting)return;
    setExporting(true);setBackup(null);setExportMessage('');
    try{
      const filename='Event-orders-'+new Date().toISOString().slice(0,10)+'.xlsx';
      const handle=window.showSaveFilePicker ? await window.showSaveFilePicker({suggestedName:filename}) : null;
      let columns,offset,stamp,hasDates;
      const rows=new Map(), cursors=new Set();
      do{
        const page=await api('staff-export-airtable',{offset},token);
        if(sessionRef.current?.token!==token)return;
        if(!columns){columns=page.columns;stamp=page.stamp;hasDates=page.hasDates;}
        else if(page.stamp!==stamp)throw Error('Event changed during export.');
        for(const record of page.records)rows.set(record.id,record.fields);
        offset=page.offset;
        if(offset){
          if(cursors.has(offset))throw Error('Incomplete export');
          cursors.add(offset);
          await new Promise(resolve=>setTimeout(resolve,250));
        }
      }while(offset && sessionRef.current?.token===token);
      if(sessionRef.current?.token!==token)return;
      const blob=ordersWorkbook(columns,Array.from(rows.values()));
      if(handle){
        const writer=await handle.createWritable();
        await writer.write(blob);
        await writer.close();
      }else{
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=url;link.download='Event-orders-'+new Date().toISOString().slice(0,10)+'.xlsx';
      document.body.appendChild(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      }
      if(sessionRef.current?.token!==token)return;
      setBackup({columns,stamp,hasDates,records:[...rows].map(([id,fields])=>({id,fields})),blob,saved:!!handle});
      setExportMessage('Exported '+rows.size+' Airtable orders.');
    }catch(error){
      if(sessionRef.current?.token===token){
        if([401,403].includes(error.status))logout();
        else setExportMessage('Export failed. Please retry or check Airtable access.');
      }
    }finally{setExporting(false);}
  }
  const lowBalance = twilioBalance?.state === 'Low';
  const balanceAmount = Number.isFinite(twilioBalance?.balance) ? `US$${twilioBalance.balance.toFixed(2)}` : '';
  if (studio && session) return <TemplateStudio publication={studio} onPublish={(draft,revision)=>api('save-studio',{draft,revision},sessionRef.current?.token)} onBack={() => setStudio(false)} />;
  return <main className="style-nuvei staff-screen" style={lowBalance && !balanceDismissed ? { paddingBottom: 220 } : undefined}>
    <header><h1>Event staff queue</h1><p>Queued → Engraving → Ready → Collected</p></header>
    {error && <p role="alert">{error}</p>}
    {!session ? <form onSubmit={login} className="staff-login">
      <label>Email<input type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required /></label>
      <label>Password<input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /></label>
      <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      <p>Use your approved event staff account.</p>
    </form> : <>
      <div className="staff-controls"><button disabled={busy} onClick={openStudio}>Open Event Studio</button><button onClick={() => refresh()} disabled={busy}>Refresh</button><button type="button" disabled={exporting} onClick={downloadOrders}>{exporting?'Preparing Excel…':'Download Airtable Excel'}</button><ClearOrders api={api} backup={backup} invalidate={()=>setBackup(null)} token={session.token} message={setExportMessage}/><button onClick={logout}>Sign out</button>
        <label>Show <select value={filter} onChange={event => setFilter(event.target.value)}>{['Active', 'All', 'Queued', 'Decorating', 'Ready', 'Collected'].map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}</select></label>
      </div>
      {exportMessage && <p role="status">{exportMessage}</p>}
      <p role="status">{lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString()}` : 'Loading queue…'}</p>
      {twilioBalance && <p role="status">{twilioBalance.state === 'Unavailable' ? 'Twilio balance unavailable — please check the Twilio console.' : `Twilio balance: ${balanceAmount}${lowBalance ? ' — top-up recommended' : ''}. Last checked ${new Date(twilioBalance.checkedAt).toLocaleString()}.`}</p>}
      {lowBalance && !balanceDismissed && <aside role="status" aria-label="Twilio low balance notice" style={{ position: 'fixed', bottom: 16, left: 16, right: 16, maxWidth: 540, margin: '0 auto', padding: 16, background: '#FFF1F2', color: '#160850', border: '1px solid #FDA4AF', borderRadius: 16, boxShadow: '0 4px 20px #16085020', zIndex: 20 }}>
        <strong>Collection SMS balance is low</strong>
        <p style={{ margin: '8px 0' }}>Balance: {balanceAmount}. Please top up Twilio to keep collection messages running.</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}><a href="https://console.twilio.com/" target="_blank" rel="noopener noreferrer">Open Twilio</a><button type="button" onClick={() => setBalanceDismissed(true)}>Dismiss</button></div>
      </aside>}
      <div>{products.map(product => <p key={product.id}>Available: {product.remaining}</p>)}</div>
      {loaded && orders.length > 0 && <aside role="status" aria-label="Airtable record checks" style={{ padding: 16, borderRadius: 12, background: orders.every(order => order.airtableVerified) ? '#F0FDF4' : '#FFF1F2' }}>
        <strong>Airtable: {orders.filter(order => order.airtableVerified).length} of {orders.length} orders verified</strong>
        {!orders.every(order => order.airtableVerified) && <p>Some records are awaiting verification. Automatic checks run every 5 minutes. Check the orders marked below before closing the queue.</p>}
      </aside>}
      {loaded && !orders.length && <p>No orders yet.</p>}
      {loaded && orders.length > 0 && !orders.some(order => filter === 'All' || (filter === 'Active' ? order.status !== 'Collected' : order.status === filter)) && <p>No orders in this view.</p>}
      <div className="staff-orders">{orders.filter(order => filter === 'All' || (filter === 'Active' ? order.status !== 'Collected' : order.status === filter)).map(order => <article key={order.id}>
        <h2>{order.ticket}</h2><p>{order.name} · {order.gift}</p>
        {order.isTest && <p><strong>Test order — not event stock</strong></p>}
        <p>Engraving: <strong>{order.decoration}</strong> · {order.font}</p><p>Status: <strong>{statusLabel(order.status)}</strong></p>
        <p>Airtable: {order.airtableVerified ? 'Record verified' : mirrorLabel(order.mirrorState === 'Synced' ? 'Pending' : order.mirrorState)}</p>
        <p>{order.notificationChannel === 'whatsapp' ? 'Collection WhatsApp' : 'Collection SMS'}: {smsLabel(order)}</p>
        {order.smsState === 'Blocked' && <button disabled={busy} onClick={() => update(order, 'staff-retry-sms')}>Retry notification after setup</button>}
        {advance[order.status] && <button disabled={busy} onClick={() => update(order)}>{order.status === 'Queued' ? 'Start engraving' : order.status === 'Decorating' ? 'Mark ready' : 'Confirm collected'}</button>}
        {['Error', 'Review', 'Processing'].includes(order.mirrorState) && <button disabled={busy} onClick={() => update(order, 'staff-retry-sync')}>{order.mirrorState === 'Review' ? 'Check Airtable record' : order.mirrorState === 'Processing' ? 'Retry sync after 2 minutes' : 'Retry sync'}</button>}
      </article>)}</div>
    </>}
  </main>;
}
