const {loadStudio,saveStudio,guestDesign}=require('./live-studio');
const {applyRule}=require('./studio-rules');
const {exportStamp,watchExport}=require('./watch-export');
const {liveEvent}=require('./live-event-view');
const {publishedDates,confirmedWindow,offeredProducts,remainingStock}=require('./event-dates');
const crypto = require('node:crypto');
const config = require('./event-config.json');
const { _test: validation } = require('./redemption');
const { approvedDetailFields,approvedCoreDetails,guestDetailValues } = require('./detail-fields');
const { balanceSummary, balancePath } = require('./twilio-balance');

const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const paths = { root: `events/${config.id}` };
const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const reply = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });
class ApiError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
const fail = (status, message, code) => { throw new ApiError(status, message, code); };
const nextStatus = { Queued: 'Decorating', Decorating: 'Ready', Ready: 'Collected' };
const receipt = order => ({ ticket: order.ticket, trackingToken: order.trackingToken, status: order.status });

function createQueueHandler({ getDb, verifyToken, webApiKey = () => '', authFetch = fetch, checkStudioSchema, exportAirtable, checkOrClearAirtable, studioEndpoint, now = Date.now, eventConfig = config }) {
  const configuredProducts=new Map(eventConfig.products.map(p=>[p.name.trim().toLowerCase(),p]));
  const coreDetails=approvedCoreDetails(eventConfig.coreDetails);
  const configuredDetailFields=approvedDetailFields(eventConfig.detailFields);
  const byGift=new Map(eventConfig.products.map(p=>{
    const fields=[...configuredDetailFields,...approvedDetailFields(p.detailFields)];
    if(new Set(fields.map(f=>f.id)).size!==fields.length||new Set(fields.map(f=>f.airtableColumn.toLowerCase())).size!==fields.length)
      throw Error('A gift field duplicates an event field.');
    return [p.id,fields];
  }));
  function eventDay(at) {
    const schedule = eventConfig.schedule;
    if (!Number.isInteger(schedule?.year)) fail(503, 'The event year has not been configured.', 'event-unconfigured');
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: schedule.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(at)).map(part => [part.type, part.value]));
    if (Number(parts.year) !== schedule.year || Number(parts.month) !== schedule.month || !schedule.days.includes(Number(parts.day))) return null;
    return `${parts.year}-${parts.month}-${parts.day}`;
  }
  function inventoryData(snap, capacity, usePublished=false) {
    const value = snap.exists ? snap.data() : { capacity, reserved: 0 };
    if (!Number.isSafeInteger(value.capacity) || value.capacity < 0 || !Number.isSafeInteger(value.reserved) || value.reserved < 0) fail(503, 'Stock is unavailable. Please contact the event team.');
    return usePublished?{...value,capacity}:value;
  }
  function orderWindow(at, publication) {
    const dates=publishedDates(publication);
    if(publication?.resetting || publication?.studioDates===null)return null;
    if (dates) return confirmedWindow(at, dates, eventConfig.schedule.timeZone);
    const day = eventDay(at);
    if (day) return { day, isTest: false };
    const trial = eventConfig.trial;
    const start = Date.parse(trial?.startsAt), end = Date.parse(trial?.expiresAt);
    if (trial?.enabled !== true || !/^[a-z0-9-]{1,64}$/.test(trial.id || '') ||
        !Number.isSafeInteger(trial.capacity) || trial.capacity < 1 || trial.capacity > 50 ||
        !Number.isFinite(start) || at < start) return null;
    // An unlimited window must be explicit; missing or invalid finite expiry still closes testing.
    if (trial.openEnded === true ? trial.expiresAt != null :
        !Number.isFinite(end) || end <= start || end - start > 7 * 86400000 || at >= end) return null;
    return { day: `trial-${trial.id}`, isTest: true, trialId: trial.id, capacity: trial.capacity };
  }
  function stockPlan(product, window, roundId) {
    const finalDay = Math.max(...eventConfig.schedule.days);
    const rollover = !window.dayNumber && !window.isTest && product.rolloverToFinalDay === true && Number(window.day.split('-').at(-1)) === finalDay;
    return { key: window.isTest ? `${window.day}-${product.id}` : roundId ? roundId+"-"+product.id : product.id,
      total: window.isTest ? (product.studioStock?Math.min(window.capacity,product.quantity):window.capacity) : product.quantity,
      daily: window.isTest ? (product.studioStock?Math.min(window.capacity,product.dailyQuantity):window.capacity) : rollover ? product.quantity : product.dailyQuantity,
      rollover, dayNumber:window.dayNumber, published:product.studioStock };
  }
  function dailyInventory(snap, plan) {
    const daily = inventoryData(snap, plan.daily,plan.published);
    // Upgrade the old fixed daily allocation when rollover is enabled.
    // The event-wide transactional stock cap still enforces 100 total.
    return plan.rollover ? { ...daily, capacity: plan.daily } : daily;
  }
  async function staff(event) {
    const token = event.headers?.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) fail(401, 'Please sign in.');
    let identity;
    try { identity = await verifyToken(token); } catch { fail(401, 'Your session has expired. Please sign in again.'); }
    if (identity.eventStaff !== config.id || identity.email_verified !== true) fail(403, 'This account does not have access to this event.');
    return identity;
  }

  async function createOrder(request) {
    if (request.reviewConfirmed !== true) fail(422, 'Please review and confirm your engraving details.', 'review-required');
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(request.requestId || '')) fail(422, 'Invalid request reference.');
    if (Object.hasOwn(request.redemption || {}, 'decorationBottom')) fail(422, 'Only the top area can be personalised. The bottom has a pre-engraved Nuvei logo.');
    const rawGift=String(request.redemption?.gift??'').trim().toLowerCase();
    const validate=(product)=>{
      const products=product?new Map([[rawGift,product]]):configuredProducts;
      const details = validation.validateRedemption(request.redemption,products,{requireCompany:!coreDetails.company?.hidden});
      if (!details) fail(422, 'Invalid redemption details.');
      product??=configuredProducts.get(details.gift);
      const customDetails=guestDetailValues([...configuredDetailFields,...approvedDetailFields(product.detailFields)],request.customDetails);
      if(!customDetails)fail(422,'Check your additional guest details.','invalid-custom-details');
      const coreAirtableValues=eventConfig.airtableTarget?Object.entries(coreDetails).flatMap(([key,f])=>f.airtableColumn&&details[key]?[{column:f.airtableColumn,value:details[key]}]:[]):[];
      const fingerprint = digest(JSON.stringify(customDetails.length?{...details,customDetails}:details));
      return {details,product,customDetails,coreAirtableValues,fingerprint};
    };
    const db = getDb();
    const requestRef = db.doc(`${paths.root}/requests/${request.requestId}`);
    // Generate these once, outside the callback: Firestore may retry transactions.
    const ticket = `${config.ticketPrefix}·${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const trackingToken = crypto.randomBytes(32).toString('hex');
    return db.runTransaction(async tx => {
      const savedRequest = await tx.get(requestRef);
      const head=await tx.get(db.doc(paths.root+'/studio/published'));
      const publication=head.data();
      const at=now();
      const window=orderWindow(at,publication);
      const offered=offeredProducts(eventConfig.products,publication);
      const replayRule=savedRequest.data()?.giftRule;
      const base=(savedRequest.exists && replayRule?.name
        ? offeredProducts(eventConfig.products,{rosterPublished:true,rules:[replayRule]}) : offered)
        .find(p=>p.name.trim().toLowerCase()===rawGift) ?? (savedRequest.exists?configuredProducts.get(rawGift):null);
      if(!base && !savedRequest.exists && publication?.rosterPublished)
        fail(409,'This gift has been removed. Please refresh and choose another gift.','gift-removed');
      const rule=savedRequest.exists?savedRequest.data().giftRule:head.data()?.rules?.find(r=>r.id===base?.id);
      const {details,product,customDetails,coreAirtableValues,fingerprint}=validate(base&&applyRule(base,rule?[rule]:[]));
      const roundId=publication?.roundId;
      const orderId=digest(roundId ? roundId+":"+details.email : window?.isTest ? `${window.trialId}:${details.email}` : details.email);
      const orderRef = db.doc(`${paths.root}/orders/${savedRequest.exists ? savedRequest.data().orderId : orderId}`);
      const existing = await tx.get(orderRef);
      if (savedRequest.exists) {
        if (savedRequest.data().fingerprint !== fingerprint) fail(409, 'This request reference was already used for different details.', 'request-conflict');
        if (!existing.exists) fail(503, 'Please contact the event team with your reference.');
        return { ...receipt(existing.data()), replayed: true };
      }
      if (existing.exists) fail(409, 'This email has already claimed a gift for this event.', 'duplicate-email');
      if (!window) fail(409, 'Orders are only accepted on the event dates.', 'event-closed');
      const day = window.day;
      const plan = stockPlan(product, window, roundId);
      const stockRef = db.doc(`${paths.root}/inventory/${plan.key}`);
      const dailyRef = db.doc(`${paths.root}/inventory/${plan.key}-${day}`);
      const [stock, dailyStock] = await Promise.all([tx.get(stockRef), tx.get(dailyRef)]);
      const inventory = inventoryData(stock, plan.total,plan.published);
      const daily = dailyInventory(dailyStock, plan);
      if (remainingStock(plan,inventory,daily)===0) fail(409, 'Today’s allocation is sold out.', 'sold-out');
      const order = { ...details, ...(roundId?{roundId}:{}), ...(rule?.pendingGiftChoice?{pendingGiftChoice:rule.pendingGiftChoice}:{}), ...(eventConfig.airtableTarget?{airtableTarget:eventConfig.airtableTarget,airtableGiftValue:product.airtableGiftValue||details.gift}:{}), ...(customDetails.length?{customDetails}:{}), ...(coreAirtableValues.length?{coreAirtableValues}:{}), eventDay: day, ...(window.isTest ? { isTest: true, trialId: window.trialId } : {}), reviewConfirmedAt: at, productId: product.id, ticket, trackingToken, status: 'Queued', createdAt: at, updatedAt: at, version: 0, mirrorState: 'Pending' };
      if(head.exists)tx.update(db.doc(paths.root+"/studio/published"),{orderSequence:(publication.orderSequence??0)+1});
      tx.create(orderRef, order);
      tx.create(requestRef, { orderId, fingerprint, ...(rule?{giftRule:rule}:{}) });
      tx.create(db.doc(`${paths.root}/tracking/${digest(trackingToken)}`), { orderId });
      tx.set(stockRef, { ...inventory, reserved: inventory.reserved + 1 });
      tx.set(dailyRef, { ...daily, reserved: daily.reserved + 1 });
      return receipt(order);
    });
  }

  async function availability() {
    const db = getDb();
    const head=await db.doc(paths.root+'/studio/published').get();
    const dates=publishedDates(head.data());
    const window=orderWindow(now(),head.data());
    const day=window?.day || null;
    const products = await Promise.all(offeredProducts(eventConfig.products,head.data()).map(async base => {
      const product=applyRule(base,head.data()?.rules);
      if (!day) return { id: product.id, remaining: 0 };
      const plan = stockPlan(product, window, head.data()?.roundId);
      const snap = await db.doc(`${paths.root}/inventory/${plan.key}`).get();
      const dailySnap = await db.doc(`${paths.root}/inventory/${plan.key}-${day}`).get();
      const data = inventoryData(snap, plan.total,plan.published);
      const daily = dailyInventory(dailySnap, plan);
      return { id: product.id, remaining: remainingStock(plan,data,daily) };
    }));
    return { revision:head.data()?.revision??"",products, eventDay: day, eventClosed: !day, ...(dates?{dates}: {}) };
  }

  return async event => {
    if (event.httpMethod !== 'POST') return { ...reply(405, { error: 'Method not allowed' }), headers: { ...headers, Allow: 'POST' } };
    if (!event.body || Buffer.byteLength(event.body) > 8*1024*1024+1024) return reply(400, { error: 'Invalid request' });
    let request;
    try { request = JSON.parse(event.body); } catch { return reply(400, { error: 'Invalid JSON' }); }
    if (!request || typeof request !== 'object' || Array.isArray(request)) return reply(400, { error: 'Invalid request' });
    try {
      const savingStudio=request.action==='save-studio'||['staff-export-airtable','staff-check-export','staff-reset-event','staff-watch-export'].includes(request.action);
      if ((studioEndpoint==='staff-save' && !savingStudio) || (studioEndpoint==='guest' && savingStudio))
        return reply(404,{error:'This action is unavailable on this endpoint.'});
      if(request.action==='save-studio'){
        await staff(event);
        return reply(200,await saveStudio(getDb(),paths.root,request,fail,eventConfig,checkStudioSchema));
      }
      if(Buffer.byteLength(event.body)>10000)return reply(400,{error:'Invalid request'});
      if(request.action==='staff-watch-export'){
        await staff(event);
        if(studioEndpoint!=='staff-save')return reply(404,{error:'Watch unavailable.'});
        if(typeof request.stamp!=='string'||request.stamp.length>200)return reply(400,{error:'Invalid export.'});
        return reply(200,await watchExport(getDb().doc(paths.root+'/studio/published'),request.stamp));
      }
      if(['staff-check-export','staff-reset-event'].includes(request.action)){
        await staff(event);
        if(studioEndpoint!=='staff-save'||!checkOrClearAirtable) return reply(404,{error:'Clear unavailable.'});
        const remove=request.action==='staff-reset-event';
        if(remove && request.confirmed!==true)return reply(400,{error:'Confirm before clearing.'});
        const db=getDb(),head=db.doc(paths.root+'/studio/published');
        const publication=(await head.get()).data();
        if(request.stamp!==exportStamp(publication))return reply(200,{current:false});
        if(remove){
          if(!publication?.resetting){
            const checked=await checkOrClearAirtable({digest:request.digest,remove:false},eventConfig);
            if(!checked.current)return reply(200,checked);
            const locked=await db.runTransaction(async tx=>{
              const snap=await tx.get(head);
              if(snap.data()?.schemaLease?.expires>Date.now())fail(409,'Wait for the current publish to finish.');
              if(request.stamp!==exportStamp(snap.data()))return false;
              tx.set(head,{...(snap.data()??{}),resetting:true});
              return true;
            });
            if(!locked)return reply(200,{current:false});
          }
          const orders=await db.collection(paths.root+'/orders').get();
          if(orders.docs.some(doc=>{
            const row=doc.data();
            return row.roundId===publication?.roundId &&
              (row.mirrorState!=='Synced'||row.mirrorVerifiedVersion!==row.version);
          }))fail(409,'Wait for all current orders to be verified in Airtable before clearing.');
        }
        const result=await checkOrClearAirtable({digest:request.digest,remove,reuseIds:request.reuseIds},eventConfig);
        if(remove && result.current && result.count===0){
          return reply(200,await db.runTransaction(async tx=>{
            const current=(await tx.get(head)).data();
            if(request.stamp!==exportStamp(current))return {current:false};
            if(!current?.resetting)return {current:false};
            for(let i=0;i<(current.parts??0);i++)tx.delete(db.doc(head.path+'/parts/'+i));
            const roundId=crypto.randomUUID();
            tx.set(head,{roundId,revision:roundId,reusable:result.reusable??[],parts:0,rules:[],studioDates:null,orderSequence:0});
            return {...result,unlocked:true};
          }));
        }
        return reply(200,result);
      }
      if(request.action==='staff-export-airtable'){
        await staff(event);
        if(studioEndpoint!=='staff-save'||!exportAirtable) return reply(404,{error:'Export unavailable.'});
        const publication=(await getDb().doc(paths.root+'/studio/published').get()).data();
        return reply(200,{...await exportAirtable({offset:request.offset},eventConfig),stamp:exportStamp(publication),hasDates:!!(publication?.resetting||publication?.parts||publication?.studioDates||publication?.fixedDates)});
      }
      if(request.action==='load-studio'||request.action==='get-live-design'){
        const editing=request.action==='load-studio';
        if(editing)await staff(event);
        const result=await loadStudio(getDb(),paths.root,true);
        const eventView=liveEvent(result,eventConfig);
        if(result.draft) result.draft={...result.draft,event:eventView};
        if(editing)return reply(200,{revision:result.revision,draft:result.draft,event:eventView});
        const rules=result.rules;
        return reply(200,{revision:result.revision,design:guestDesign(result.draft),dates:{start:eventView.start,end:eventView.end},rosterPublished:result.rosterPublished===true,rules:(rules??[]).map(({id,name,code,fonts,detailFields})=>({id,...(name?{name}:{}),...(code?{code}:{}),fonts,detailFields:detailFields.map(({id,label,required})=>({id,label,required}))}))});
      }
      if (request.action === 'create-redemption') {
        const address = `${event.clientAddress || 'unknown'}:${digest(validation.normalisePhone(request.redemption?.phone) || 'invalid')}`;
        if (validation.isRateLimited({ clientAddress: address })) return { ...reply(429, { error: 'Too many requests. Please wait and try again.' }), headers: { ...headers, 'Retry-After': '60' } };
        const result = await createOrder(request);
        return reply(result.replayed ? 200 : 201, result);
      }
      if (request.action === 'get-availability') return reply(200, await availability());
      if (request.action === 'get-service-config') return reply(200, { transactional: true, staffLoginConfigured: !!webApiKey() });
      if (request.action === 'get-order-status') {
        if (!/^[a-f0-9]{64}$/.test(request.trackingToken || '')) fail(404, 'Order not found.');
        const db = getDb();
        const tracking = await db.doc(`${paths.root}/tracking/${digest(request.trackingToken)}`).get();
        if (!tracking.exists) fail(404, 'Order not found.');
        const order = await db.doc(`${paths.root}/orders/${tracking.data().orderId}`).get();
        if (!order.exists) fail(404, 'Order not found.');
        return reply(200, { ticket: order.data().ticket, status: order.data().status });
      }
      if (request.action === 'staff-sign-in') {
        if (validation.isRateLimited(event)) fail(429, 'Too many attempts. Please wait.');
        const key = webApiKey();
        if (!key) fail(503, 'Staff sign-in has not been configured yet.');
        if (typeof request.email !== 'string' || typeof request.password !== 'string' || request.password.length > 1000) fail(422, 'Enter your email and password.');
        const response = await authFetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(key)}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: request.email, password: request.password, returnSecureToken: true }),
          signal: AbortSignal.timeout(10000),
        });
        const data = await response.json();
        if (!response.ok || !data.idToken) fail(401, 'Unable to sign in. Check your details or contact the event administrator.');
        let identity;
        try { identity = await verifyToken(data.idToken); } catch { fail(401, 'Unable to verify your session. Please sign in again.'); }
        if (identity.eventStaff !== config.id) fail(403, 'This account does not have access to this event.');
        if (identity.email_verified !== true) {
          const verification = await authFetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${encodeURIComponent(key)}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ requestType: 'VERIFY_EMAIL', idToken: data.idToken }),
            signal: AbortSignal.timeout(10000),
          });
          if (!verification.ok) fail(403, 'Your email needs verification. The verification email could not be sent; please contact the event administrator.', 'verification-required');
          fail(403, 'A verification email has been sent. Check your inbox or spam folder, open the link, then sign in again.', 'verification-required');
        }
        return reply(200, { idToken: data.idToken, expiresIn: Number(data.expiresIn) || 3600 });
      }
      if (request.action === 'staff-list-orders') {
        await staff(event);
        const roundId=(await getDb().doc(paths.root+'/studio/published').get()).data()?.roundId;
        const collection=getDb().collection(paths.root+'/orders');
        const snap=roundId ? await collection.where('roundId','==',roundId).get() : await collection.orderBy('createdAt','asc').limit(200).get();
        const visibleOrders=roundId?[...snap.docs].sort((a,b)=>a.data().createdAt-b.data().createdAt):snap.docs;
        let twilioBalance = balanceSummary(null, now());
        try {
          const balance = await getDb().doc(balancePath).get();
          twilioBalance = balanceSummary(balance.exists ? balance.data() : null, now());
        } catch { /* A balance check must not prevent staff from using the queue. */ }
        return reply(200, { orders: visibleOrders.map(doc => {
          const { name, gift, decoration, font, ticket, status, version, createdAt, mirrorState, mirrorVerifiedVersion, mirrorVerifiedAt, smsState, smsProviderStatus, isTest } = doc.data();
          return { id: doc.id, name, gift, decoration, font, ticket, status, version, createdAt, mirrorState, airtableVerified: mirrorState === 'Synced' && mirrorVerifiedVersion === version, mirrorVerifiedAt: mirrorVerifiedAt || null, isTest: isTest === true, notificationChannel: doc.data().notificationChannel || 'sms', smsState: smsState || 'Not queued', smsProviderStatus: smsProviderStatus || null };
        }), twilioBalance, ...await availability() });
      }
      if (request.action === 'staff-update-status') {
        const identity = await staff(event);
        if (!/^[a-f0-9]{64}$/.test(request.orderId || '') || !Number.isSafeInteger(request.version)) fail(422, 'Invalid order reference.');
        const db = getDb();
        const ref = db.doc(`${paths.root}/orders/${request.orderId}`);
        const result = await db.runTransaction(async tx => {
          const snap = await tx.get(ref);
          if (!snap.exists) fail(404, 'Order not found.');
          const order = snap.data();
          const publication=await tx.get(db.doc(paths.root+'/studio/published'));
          if(publication.data()?.resetting)fail(409,'Event reset in progress.');
          if(publication.data()?.roundId!==order.roundId)fail(409,'This order belongs to a previous event.');
          if (order.status === request.status) return { status: order.status, version: order.version };
          if (order.version !== request.version) fail(409, 'Another staff member updated this order. Refresh and try again.');
          if (nextStatus[order.status] !== request.status) fail(422, 'Invalid queue status change.');
          if(publication.exists)tx.update(db.doc(paths.root+"/studio/published"),{orderSequence:(publication.data().orderSequence??0)+1});
          tx.update(ref, { status: request.status, version: order.version + 1, updatedAt: now(), mirrorState: ['Processing', 'Review'].includes(order.mirrorState) ? order.mirrorState : 'Pending', ...(request.status === 'Ready' && !order.smsState ? { smsState: 'Pending' } : {}) });
          tx.create(ref.collection('audit').doc(), { from: order.status, to: request.status, staffUid: identity.uid, at: now() });
          return { status: request.status, version: order.version + 1 };
        });
        return reply(200, result);
      }
      if (request.action === 'staff-retry-sms') {
        const identity = await staff(event);
        if (!/^[a-f0-9]{64}$/.test(request.orderId || '')) fail(422, 'Invalid order reference.');
        const db = getDb();
        const ref = db.doc(`${paths.root}/orders/${request.orderId}`);
        await db.runTransaction(async tx => {
          const snap = await tx.get(ref);
          if (!snap.exists) fail(404, 'Order not found.');
          const order = snap.data();
          const publication=await tx.get(db.doc(paths.root+'/studio/published'));
          if(publication.data()?.resetting)fail(409,'Event reset in progress.');
          if(publication.data()?.roundId!==order.roundId)fail(409,'This order belongs to a previous event.');
          if (!['Ready', 'Collected'].includes(order.status) || order.smsState !== 'Blocked' || order.smsAttempted) fail(409, 'Check Twilio logs. An attempted SMS cannot be automatically resent.');
          tx.update(ref, { smsState: 'Pending' });
          tx.create(ref.collection('audit').doc(), { action: 'retry-blocked-sms', staffUid: identity.uid, at: now() });
        });
        return reply(200, { queued: true });
      }
      if (request.action === 'staff-retry-sync') {
        await staff(event);
        if (!/^[a-f0-9]{64}$/.test(request.orderId || '')) fail(422, 'Invalid order reference.');
        const db = getDb();
        const ref = db.doc(`${paths.root}/orders/${request.orderId}`);
        await db.runTransaction(async tx => {
          const snap = await tx.get(ref);
          if (!snap.exists) fail(404, 'Order not found.');
          const order = snap.data();
          const publication=await tx.get(db.doc(paths.root+'/studio/published'));
          if(publication.data()?.roundId!==order.roundId)fail(409,'This order belongs to a previous event.');
          const stale = order.mirrorState === 'Processing' && Number.isFinite(order.mirrorStartedAt) && now() - order.mirrorStartedAt > 120000;
          if (!['Error', 'Review'].includes(order.mirrorState) && !stale) fail(409, 'This order is already syncing or synced.');
          tx.update(ref, { mirrorState: 'Pending' });
        });
        return reply(200, { queued: true });
      }
      return reply(400, { error: 'Unknown action' });
    } catch (error) {
      return reply(error instanceof ApiError ? error.status : 503, { error: error instanceof ApiError ? error.message : 'Service temporarily unavailable. Please retry with the same details.', ...(error.code ? { code: error.code } : {}) });
    }
  };
}

module.exports = { createQueueHandler, digest, paths };
