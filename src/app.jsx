import React, { useContext, useState, useEffect, useId, useRef } from 'react';
import {welcomeHeading, formatWelcomeHeading} from './welcome-heading';
import {thumbnailCentre} from './image-bounds';
import {studioGiftPhoto} from './studio-gift-photo';
import {giftFonts} from '../firebase-functions/gift-fonts';
import {GuestPreviewContext,GuestText as GuestCopy,GuestSection,GuestSections,useGuestCopy} from './guest-sections';
import {EngravingPhoto} from './engraving-placement';
import GuestLayout,{SITE_IDS,guestVariables} from './guest-layout';
import {PublishedArtwork} from './guest-artwork';
import {FONTS,NEUTRAL_THEME,cleanDraft,pageColour,wallpaperFor,wallpaperStyle} from './template-model';
import siteTemplate from './published-site.json';
import EVENT from '../firebase-functions/event-config.json';
import { validatePersonalisation } from '../firebase-functions/personalisation';
import {MAX_VALUE,publicDetailFields,approvedCoreDetails} from '../firebase-functions/detail-fields';
import { normalisePhone } from '../firebase-functions/phone';
import { createRequestId } from './request-id';
import { withSubmissionRetry } from './submission-retry';
import { unavailableReason } from './gift-availability';

// ─────────────────────────────────────────────────────────────
const whatsappPickup = EVENT.pickupChannel === 'whatsapp';
const approvedCoreGuestDetails=approvedCoreDetails(EVENT.coreDetails);
const approvedGuestDetails=publicDetailFields(EVENT.detailFields);
const bundledSite=(()=>{
  if(!siteTemplate)return null;
  try{return cleanDraft(siteTemplate)}catch{return null}
})();
function eventVisuals(event){
  return {name:event.name.trim()&&!/^nuvei\b/i.test(event.name.trim())?event.name:'Live Personalisation',
    dateLabel:event.start&&event.end?(event.start===event.end?event.start:event.start+' to '+event.end):''};
}
const TWEAK_DEFAULTS = {
    "style": "nuvei",
    "accent": "#413D39",
    "showInventory": false,
    "eventName": "Live Personalisation",
    "venue": "",
    "lowStock": 20
  };

// Configuration
// ─────────────────────────────────────────────────────────────
const CONFIG = {
  // Airtable credentials stay in the server-side order service.
  CONTACT_FORM_URL: 'https://airtable.com/appdvB1aUSC8Q0Z2T/pagDaSkn5Er5Lcuuq/form',
};

async function airtableRequest(action, payload = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch('/api/redemptions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...payload }),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = new Error(json.error || 'Request failed');
      error.status = res.status;
      error.code = json.code;
      throw error;
    }
    return json;
  } finally {
    clearTimeout(timeout);
  }
}

async function submitToAirtable(fields, requestId) {
  return airtableRequest('create-redemption', {
    requestId,
    reviewConfirmed: true,
    ...(fields.customDetails&&{customDetails:fields.customDetails}),
    redemption: {
      name: fields.Name,
      company: fields.Company,
      email: fields.Email,
      phone: fields.Phone,
      ...(whatsappPickup && { whatsappOptIn: fields.whatsappOptIn }),
      gift: fields.Gift,
      decoration: fields.Decoration,
      font: fields.Font,
    },
  });
}

// ─────────────────────────────────────────────────────────────
// iOS Frame components
// ─────────────────────────────────────────────────────────────

function IOSStatusBar({ dark = false, time = '9:41' }) {
  const c = dark ? '#fff' : '#000';
  return (
    <div style={{
      display: 'flex', gap: 154, alignItems: 'center', justifyContent: 'center',
      padding: '21px 24px 19px', boxSizing: 'border-box',
      position: 'relative', zIndex: 20, width: '100%',
    }}>
      <div style={{ flex: 1, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', paddingTop: 1.5 }}>
        <span style={{ fontFamily: '-apple-system, "SF Pro", system-ui', fontWeight: 590, fontSize: 17, lineHeight: '22px', color: c }}>
          {time}
        </span>
      </div>
      <div style={{ flex: 1, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, paddingTop: 1, paddingRight: 1 }}>
        <svg width="19" height="12" viewBox="0 0 19 12">
          <rect x="0" y="7.5" width="3.2" height="4.5" rx="0.7" fill={c}/>
          <rect x="4.8" y="5" width="3.2" height="7" rx="0.7" fill={c}/>
          <rect x="9.6" y="2.5" width="3.2" height="9.5" rx="0.7" fill={c}/>
          <rect x="14.4" y="0" width="3.2" height="12" rx="0.7" fill={c}/>
        </svg>
        <svg width="17" height="12" viewBox="0 0 17 12">
          <path d="M8.5 3.2C10.8 3.2 12.9 4.1 14.4 5.6L15.5 4.5C13.7 2.7 11.2 1.5 8.5 1.5C5.8 1.5 3.3 2.7 1.5 4.5L2.6 5.6C4.1 4.1 6.2 3.2 8.5 3.2Z" fill={c}/>
          <path d="M8.5 6.8C9.9 6.8 11.1 7.3 12 8.2L13.1 7.1C11.8 5.9 10.2 5.1 8.5 5.1C6.8 5.1 5.2 5.9 3.9 7.1L5 8.2C5.9 7.3 7.1 6.8 8.5 6.8Z" fill={c}/>
          <circle cx="8.5" cy="10.5" r="1.5" fill={c}/>
        </svg>
        <svg width="27" height="13" viewBox="0 0 27 13">
          <rect x="0.5" y="0.5" width="23" height="12" rx="3.5" stroke={c} strokeOpacity="0.35" fill="none"/>
          <rect x="2" y="2" width="20" height="9" rx="2" fill={c}/>
          <path d="M25 4.5V8.5C25.8 8.2 26.5 7.2 26.5 6.5C26.5 5.8 25.8 4.8 25 4.5Z" fill={c} fillOpacity="0.4"/>
        </svg>
      </div>
    </div>
  );
}

function IOSGlassPill({ children, dark = false, style = {} }) {
  return (
    <div style={{
      height: 44, minWidth: 44, borderRadius: 9999,
      position: 'relative', overflow: 'hidden',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      boxShadow: dark
        ? '0 2px 6px rgba(0,0,0,0.35), 0 6px 16px rgba(0,0,0,0.2)'
        : '0 1px 3px rgba(0,0,0,0.07), 0 3px 10px rgba(0,0,0,0.06)',
      ...style,
    }}>
      <div style={{
        position: 'absolute', inset: 0, borderRadius: 9999,
        backdropFilter: 'blur(12px) saturate(180%)',
        WebkitBackdropFilter: 'blur(12px) saturate(180%)',
        background: dark ? 'rgba(120,120,128,0.28)' : 'rgba(255,255,255,0.5)',
      }} />
      <div style={{
        position: 'absolute', inset: 0, borderRadius: 9999,
        boxShadow: dark
          ? 'inset 1.5px 1.5px 1px rgba(255,255,255,0.15), inset -1px -1px 1px rgba(255,255,255,0.08)'
          : 'inset 1.5px 1.5px 1px rgba(255,255,255,0.7), inset -1px -1px 1px rgba(255,255,255,0.4)',
        border: dark ? '0.5px solid rgba(255,255,255,0.15)' : '0.5px solid rgba(0,0,0,0.06)',
      }} />
      <div style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', padding: '0 4px' }}>
        {children}
      </div>
    </div>
  );
}

function IOSDevice({ children, width = 402, height = 874, dark = false }) {
  return (
    <div style={{
      width, height, borderRadius: 48, overflow: 'hidden',
      position: 'relative', background: dark ? '#000' : '#F2F2F7',
      boxShadow: '0 40px 80px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.12)',
      fontFamily: '-apple-system, system-ui, sans-serif',
      WebkitFontSmoothing: 'antialiased',
    }}>
      {/* dynamic island */}
      <div style={{
        position: 'absolute', top: 11, left: '50%', transform: 'translateX(-50%)',
        width: 126, height: 37, borderRadius: 24, background: '#000', zIndex: 50,
      }} />
      {/* status bar */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 }}>
        <IOSStatusBar dark={dark} />
      </div>
      {/* content */}
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 1, overflow: 'auto' }}>{children}</div>
      </div>
      {/* home indicator */}
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 60,
        height: 34, display: 'flex', justifyContent: 'center', alignItems: 'flex-end',
        paddingBottom: 8, pointerEvents: 'none',
      }}>
        <div style={{
          width: 139, height: 5, borderRadius: 100,
          background: dark ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.25)',
        }} />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Notification Banner
// ─────────────────────────────────────────────────────────────

function NotificationBanner({ notif, onDismiss }) {
  if (!notif) return null;
  const isEmail = notif.channel === 'email';
  return (
    <div style={{
      position: 'absolute', top: 12, left: 10, right: 10, zIndex: 100,
      background: 'rgba(28,28,30,0.88)',
      backdropFilter: 'blur(24px) saturate(180%)',
      WebkitBackdropFilter: 'blur(24px) saturate(180%)',
      borderRadius: 22, padding: '12px 14px',
      boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
      border: '0.5px solid rgba(255,255,255,0.12)',
      display: 'flex', gap: 10, alignItems: 'flex-start',
      animation: 'banner-in .45s cubic-bezier(.2,.7,.3,1.2)',
    }} onClick={onDismiss}>
      <div style={{
        width: 38, height: 38, borderRadius: 9,
        background: isEmail ? '#0a84ff' : '#34c759',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0,
      }}>
        {isEmail ? (
          <svg width="20" height="16" viewBox="0 0 20 16" fill="none">
            <rect x="1" y="1" width="18" height="14" rx="2" stroke="#fff" strokeWidth="1.6"/>
            <path d="M1 3l9 6 9-6" stroke="#fff" strokeWidth="1.6" strokeLinecap="round"/>
          </svg>
        ) : (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
            <path d="M3 4a2 2 0 012-2h10a2 2 0 012 2v8a2 2 0 01-2 2H8l-4 3v-3H5a2 2 0 01-2-2V4z" fill="#fff"/>
          </svg>
        )}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 2 }}>
          <div style={{ fontFamily: '-apple-system, system-ui', fontSize: 13, fontWeight: 600, color: '#fff', letterSpacing: -0.08 }}>
            {isEmail ? 'Mail' : 'Messages'}
          </div>
          <div style={{ fontFamily: '-apple-system, system-ui', fontSize: 12, color: 'rgba(235,235,245,0.6)' }}>now</div>
        </div>
        <div style={{ fontFamily: '-apple-system, system-ui', fontSize: 14, fontWeight: 600, color: '#fff', letterSpacing: -0.15, marginBottom: 2 }}>
          {notif.title}
        </div>
        <div style={{
          fontFamily: '-apple-system, system-ui', fontSize: 14, lineHeight: 1.3,
          color: 'rgba(235,235,245,0.85)', letterSpacing: -0.15,
          overflow: 'hidden', display: '-webkit-box',
          WebkitLineClamp: 3, WebkitBoxOrient: 'vertical',
        }}>{notif.body}</div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Shared screen primitives
// ─────────────────────────────────────────────────────────────

function Tag({ children, style = {} }) {
  return (
    <span style={{
      fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: 1.4,
      textTransform: 'uppercase', color: 'var(--accent-text)',
      padding: '5px 8px', border: '1px solid var(--accent)',
      borderRadius: 3, ...style,
    }}>{children}</span>
  );
}

function Btn({ children, onClick, disabled, variant = 'primary', style = {}, navigation }) {
  const view=useContext(GuestPreviewContext);
  const editing=!!view?.onCopy;
  const fill=view?.copyStyles?.[navigation]?.fill;
  const selectNavigation=editing&&navigation?()=>view.onCopy(navigation,children?.props?.children??''):null;
  const base = {
    width: '100%', height: 54, borderRadius: 999, border: 'none',
    fontFamily: 'var(--display)', fontWeight: 600, fontSize: 15,
    letterSpacing: 0.6, textTransform: 'uppercase',
    cursor: disabled ? 'not-allowed' : 'pointer',
    transition: 'transform .12s ease, opacity .12s ease',
    opacity: disabled ? 0.4 : 1,
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
  };
  const variants = {
    primary: { background: 'var(--accent)', color: 'var(--button-fg, #0a0a0a)' },
    ghost:   { background: 'transparent', color: 'var(--fg)', border: '1px solid var(--line)' },
    dark:    { background: 'var(--fg)', color: 'var(--bg)' },
  };
  return (
    <button disabled={disabled&&!editing} aria-disabled={disabled&&editing||undefined} onClick={selectNavigation??(disabled?undefined:onClick)}
      onMouseDown={e => !disabled && (e.currentTarget.style.transform = 'scale(0.98)')}
      onMouseUp={e => (e.currentTarget.style.transform = 'scale(1)')}
      onMouseLeave={e => (e.currentTarget.style.transform = 'scale(1)')}
      style={{ ...base, ...variants[variant], ...style, ...(fill?{background:fill}:{}) }}>
      {children}
    </button>
  );
}

function StepNavigation({ onBack, onNext, nextLabel = 'Next →', nextDisabled = false, busy = false, action='next' }) {
  return <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
    <Btn navigation="back-button" onClick={onBack} disabled={busy} variant="ghost" style={{ width: 104, flexShrink: 0, fontFamily: 'var(--body)', textTransform: 'none', letterSpacing: 'normal' }}><GuestCopy slot="back-button">← Back</GuestCopy></Btn>
    <Btn navigation={action+'-button'} onClick={onNext} disabled={nextDisabled || busy} style={{ flex: 1, minWidth: 0, fontFamily: 'var(--body)', textTransform: 'none', letterSpacing: 'normal' }}>{busy?nextLabel:<GuestCopy slot={action+'-button'}>{nextLabel}</GuestCopy>}</Btn>
  </div>;
}

function Field({ label, name, value, onChange, onBlur, placeholder, type = 'text', hint, hintError, optional, maxLength, rightAdornment, prefix, autoComplete, inputMode, copyName=name }) {
  const [focused, setFocused] = useState(false);
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const fieldPlaceholder=useGuestCopy(copyName+'-placeholder',placeholder);
  const view=useContext(GuestPreviewContext);
  const editing=!!view?.onCopy;
  const inputStyle=view?.copyStyles?.[copyName+'-placeholder'];
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
        <label htmlFor={inputId} style={{
          fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: 1.5,
          textTransform: 'uppercase', color: 'var(--fg-dim)',
        }}>
          <GuestCopy slot={copyName+'-label'}>{label}</GuestCopy> {optional && <span style={{ opacity: 0.55 }}>— optional</span>}
        </label>
        {maxLength && name !== 'phone' && (
          <span style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--fg-dim)' }}>
            {editing?0:value.length}/{maxLength}
          </span>
        )}
      </div>
      <div style={{
        position: 'relative',
        display: 'flex', alignItems: 'center', gap: name === 'phone' ? 8 : 12,
        borderBottom: `1px solid ${hintError ? '#B42318' : focused ? 'var(--accent)' : 'var(--line)'}`,
        transition: 'border-color .2s',
      }}>
        {prefix && <span style={{ fontFamily: 'var(--body)', fontSize: 18, flexShrink: 0 }}>{prefix}</span>}
        {editing?<div id={inputId} style={{padding:'8px 0',fontFamily:'var(--display)',fontSize:18,fontWeight:500,color:'var(--fg-dim)'}}>
          <GuestCopy slot={copyName+'-placeholder'} fallback={fieldPlaceholder??''}>{fieldPlaceholder||'Edit placeholder'}</GuestCopy>
        </div>:<input
          id={inputId} name={name}
          type={type} value={value} onChange={e => onChange(e.target.value)}
          placeholder={fieldPlaceholder} maxLength={maxLength}
          required={!optional} autoComplete={autoComplete} inputMode={inputMode}
          aria-invalid={hintError || undefined}
          aria-describedby={hint ? hintId : undefined}
          onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); onBlur?.(); }}
          style={{
            width: '100%', minWidth: 0, border: 'none', outline: 'none', background: 'transparent',
            color: 'var(--fg)', fontFamily: 'var(--display)', fontSize: 18, fontWeight: 500,
            padding: '8px 0', letterSpacing: -0.1,
            ...(inputStyle?.font?{fontFamily:FONTS[inputStyle.font]}:{}),...(inputStyle?.fontSize?{fontSize:inputStyle.fontSize}:{}),...(inputStyle?.color?{color:inputStyle.color}:{}),
          }}
        />}
        {rightAdornment && <div style={{ position: 'absolute', right: 0, top: 8 }}>{rightAdornment}</div>}
      </div>
      {hint && (
        <div id={hintId} role={hintError ? 'alert' : undefined} style={{ marginTop: 6, fontFamily: 'var(--body)', fontSize: 12, color: hintError ? '#B42318' : 'var(--fg-dim)' }}>{hintError?hint:<GuestCopy slot={copyName+'-hint'}>{hint}</GuestCopy>}</div>
      )}
    </div>
  );
}

function StepHeader({ step, total, title, subtitle, onBack }) {
  const guestPreview=useContext(GuestPreviewContext);
  if(guestPreview?.customHeader)return null;
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
        {onBack ? (
          <button onClick={onBack} style={{
            background: guestPreview?.copyStyles?.['back-button']?.fill??'transparent', border: 'none', color: 'var(--fg)',
            fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: 1.5,
            textTransform: 'uppercase', cursor: 'pointer', padding: 0,
            display: 'flex', alignItems: 'center', gap: 6,
          }}><GuestCopy slot="back-button">← Back</GuestCopy></button>
        ) : <div />}
        <div style={{ fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: 1.5, color: 'var(--fg-dim)' }}>
          {String(step).padStart(2, '0')} / {String(total).padStart(2, '0')}
        </div>
      </div>
      <h1 tabIndex="-1" style={{
        fontFamily: 'var(--display)', fontSize: 34, fontWeight: 700,
        lineHeight: 1.02, letterSpacing: -1.2, color: 'var(--fg)', margin: '0 0 10px',
      }}><GuestCopy slot="heading">{title}</GuestCopy></h1>
      {subtitle && (
        <div style={{ fontFamily: 'var(--body)', fontSize: 14, color: 'var(--fg-dim)', lineHeight: 1.5, marginBottom: 30 }}>
          <GuestCopy slot="description">{subtitle}</GuestCopy>
        </div>
      )}
    </div>
  );
}

function ProgressPips({ step, total }) {
  return (
    <div role="progressbar" aria-label="Personalisation progress" aria-valuemin="0" aria-valuemax={total} aria-valuenow={step} style={{ display: 'flex', gap: 4, padding: '0 24px 14px' }}>
      {Array.from({ length: total }).map((_, i) => (
        <div key={i} style={{
          flex: 1, height: 2,
          background: i < step ? 'var(--accent)' : 'var(--line)',
          transition: 'background .3s',
        }} />
      ))}
    </div>
  );
}

function ConsentRow() {
  return (
    <div style={{ marginTop: 22 }}>
      <div style={{ fontFamily: 'var(--body)', fontSize: 11, lineHeight: 1.45, color: 'var(--fg-dim)', fontStyle: 'italic' }}>
        <GuestCopy slot="consent">By continuing, you agree to be contacted by The Gift Expert regarding this experience and related offerings. Unsubscribe anytime.</GuestCopy>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Gift illustrations
// ─────────────────────────────────────────────────────────────

function GiftThumbnail({src,alt,fit='contain'}){
  const ref=useRef(null);
  useEffect(()=>{
    const img=ref.current;
    let centre=.5;
    const position=()=>{
      if(!img.naturalWidth||fit!=='contain')return;
      const scale=Math.min(img.clientWidth/img.naturalWidth,img.clientHeight/img.naturalHeight);
      const width=img.naturalWidth*scale,space=img.clientWidth-width;
      if(space>0)img.style.objectPosition=Math.max(0,Math.min(100,50+100*(.5-centre)*width/space))+'% 50%';
      else img.style.objectPosition='center';
    };
    const measure=()=>{
      if(!img.naturalWidth)return;
      try{
        const c=document.createElement('canvas'),scale=160/Math.max(img.naturalWidth,img.naturalHeight);
        c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));
        const ctx=c.getContext('2d');ctx.drawImage(img,0,0,c.width,c.height);
        centre=thumbnailCentre(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);
      }catch{centre=.5;}
      position();
    };
    img.style.objectPosition='center';
    img.addEventListener('load',measure);
    if(img.complete)measure();
    const observer=new ResizeObserver(position);observer.observe(img);
    return ()=>{observer.disconnect();img.removeEventListener('load',measure);};
  },[src,fit]);
  return <img ref={ref} alt={alt} src={src} style={{display:'block',width:'100%',height:'100%',objectFit:fit}}/>;
}

function GiftIllustration({ type, name = '', compact = false, stickerImg = null, font, product }) {
  const guestPreview = useContext(GuestPreviewContext);
  const engravingText = useRef(null);
  const [engravingSize, setEngravingSize] = useState(110);
  useEffect(() => {
    let active = true;
    const fit = () => {
      const node = engravingText.current;
      if (!active || !node) return;
      const measured = node.getComputedTextLength();
      const currentSize = Number.parseFloat(getComputedStyle(node).fontSize);
      if (measured > 0 && currentSize > 0) setEngravingSize(Math.min(110, 320 * currentSize / measured));
    };
    fit();
    document.fonts?.ready.then(fit);
    return () => { active = false; };
  }, [name, font?.css]);
  const previewImage = product?.engravingPreviewPhoto || product?.photo || product?.image ||
    EVENT.products.find(item => item.id === type)?.image;
  if (name && previewImage && !product?.stickers) {
    return <EngravingPhoto src={previewImage} alt={product.name+' engraving preview'} text={name} placement={product.engravingPlacement} font={font?.css}/>;
  }
  if(product?.photo||product?.studioProduct||(product&&type!=='adaptor'&&!product.stickers)){
    return <div style={{position:'relative',width:'100%',height:'100%',minHeight:90,display:'grid',placeItems:'center',background:product.photoBackdrop??'transparent',overflow:'hidden'}}>
      {(product.photo||product.image)?<GiftThumbnail alt={product.name} src={product.photo||product.image} fit={product.imageFit}/>:
        <svg viewBox="0 0 64 64" width="44" height="44" role="img" aria-label="No product photo yet" fill="none" stroke={product.colour} strokeWidth="2.5" strokeLinejoin="round">
          <path d="M9 23h46v12H9zM13 35h38v20H13zM32 23v32M32 23C10 23 13 7 22 11c6 2 10 12 10 12Zm0 0c22 0 19-16 10-12-6 2-10 12-10 12Z"/>
        </svg>}
      {name&&<span style={{position:'absolute',bottom:'7%',left:'6%',right:'6%',textAlign:'center',overflowWrap:'anywhere',padding:'4px 8px',borderRadius:6,background:'var(--surface)',color:'var(--fg)',fontFamily:font?.css,fontSize:16}}>{name}</span>}
    </div>;
  }
  const configuredProduct = EVENT.products.find(product => product.id === type);
  if (configuredProduct) {
    return (
      <div style={{ height: '100%', background: guestPreview ? 'var(--bg)' : '#FAF9F8', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', padding: name ? '26px 12px 30px' : 4, boxSizing: 'border-box' }}>
        {name ? (
          <svg viewBox="30 100 880 1370" role="img" aria-label={guestPreview ? `Adaptor preview: ${name}` : `Adaptor preview: ${name} at the top, fixed pre-engraved Nuvei logo below`} style={{ width: '100%', height: '100%', maxHeight: 290 }}>
            <image href={guestPreview?.photo ?? "/images/nuvei-adaptor-studio.png"} x="0" y="0" width="941" height="1672" />
            <text ref={engravingText} x="470" y="350" textAnchor="middle" fill="#d9d9d9" style={{ fontFamily: font?.css, fontSize: engravingSize }}>{name}</text>
            {!guestPreview && <svg x="315" y="1170" width="310" height="123" viewBox="548 178 96 38" aria-label="Fixed Nuvei wordmark">
              <defs>
                <filter id="nuvei-wordmark-grey" colorInterpolationFilters="sRGB">
                  <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -0.2126 -0.7152 -0.0722 0 1" result="ink" />
                  <feFlood floodColor="#b9b9b9" />
                  <feComposite in2="ink" operator="in" />
                </filter>
              </defs>
              <image href="/images/nuvei-adaptor-reference.png" x="0" y="0" width="732" height="372" filter="url(#nuvei-wordmark-grey)" />
            </svg>}
          </svg>
        ) : (
          <img src={guestPreview?.photo ?? configuredProduct.image} alt={guestPreview ? "Travel adaptor reference" : "Black Nuvei travel adaptor reference"} style={{ width: '100%', maxHeight: '100%', objectFit: 'contain' }} />
        )}
        {name && <div style={{ fontSize: 11, color: '#555', textAlign: 'center', marginTop: 6 }}>Product preview</div>}
      </div>
    );
  }
  // ── IMAGE PATHS ──────────────────────────────────────────────
  // Save your images into an `images/` folder in the same repo:
  //   images/tumbler.webp  ← Coffee Tumbler
  //   images/notebook.webp ← Notebook
  //   images/card.webp     ← NETS Prepaid Card
  const imgs = {
    mug:      '/images/tumbler.webp',
    notebook: '/images/notebook.webp',
    card:     '/images/card.webp',
  };
  // Show decoration label only for text personalisation (not sticker IDs)
  const showLabel = name && !name.startsWith('sticker-');

  // Tumbler: engraving overlay — centered on cup body, debossed look
  const engravingOverlay = showLabel && type === 'mug' && (
    <div style={{
      position: 'absolute', top: '50%', left: '50%',
      transform: 'translate(-50%, -50%)',
      fontFamily: 'Arial, sans-serif', fontSize: 11, fontWeight: 400,
      letterSpacing: 0, textTransform: 'uppercase',
      color: 'rgba(185,180,175,0.82)',
      textShadow: '0 -1px 0 rgba(255,255,255,0.18), 0 2px 4px rgba(0,0,0,0.95)',
      pointerEvents: 'none', whiteSpace: 'nowrap',
      mixBlendMode: 'screen',
    }}>
      {name.toUpperCase()}
    </div>
  );

  // NETS card: name left-aligned under "CLUB MEMBER", starting at the 'R'
  const barOverlay = showLabel && type !== 'mug' && (
    <div style={{
      position: 'absolute', top: '62%', left: 0,
      width: '36%', textAlign: 'right',
      fontFamily: 'Arial, sans-serif', fontSize: 11, fontWeight: 400,
      color: '#e1d7b1', letterSpacing: 1,
      textTransform: 'uppercase', pointerEvents: 'none',
    }}>
      {name.toUpperCase()}
    </div>
  );

  // Notebook: sticker overlay — lower-left area per reference image
  const stickerOverlay = stickerImg && type === 'notebook' && (
    <div style={{
      position: 'absolute', top: '66%', left: '44%',
      transform: 'translate(-50%, -50%)',
      width: '18%', pointerEvents: 'none',
    }}>
      <img src={stickerImg} alt="sticker" style={{ width: '100%', objectFit: 'contain', display: 'block' }} />
    </div>
  );

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', background: '#fff', overflow: 'hidden' }}>
      <img
        src={imgs[type]}
        alt={type}
        style={{ width: '100%', height: '100%', objectFit: compact ? 'cover' : 'contain', display: 'block' }}
      />
      {engravingOverlay}
      {stickerOverlay}
      {barOverlay}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Screens
// ─────────────────────────────────────────────────────────────

function WelcomeScreen({ onStart, eventName, venue, lineCopy, mobile }) {
  const guestPreview=useContext(GuestPreviewContext);
  return (
    <div style={{
      height: '100%', display: 'flex', flexDirection: 'column',
      boxSizing: 'border-box', padding: mobile ? '24px 20px 20px' : '40px 24px 24px', position: 'relative', overflow: 'hidden',
    }}>
      {!guestPreview&&<div style={{
        position: 'absolute', inset: 0,
        backgroundImage: 'linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px)',
        backgroundSize: '40px 40px',
        opacity: 0.35, pointerEvents: 'none',
      }} />}<GuestSections>
      <GuestSection id="welcome-hero" label="Welcome header" style={{ position: 'relative', zIndex: 1, flex:1, display:'flex', flexDirection:'column' }}>
        <div style={{ display: 'flex', gap: 6, marginBottom: 24, flexWrap: 'wrap' }}>
          <Tag><GuestCopy slot="live-tag">Live</GuestCopy></Tag>
        </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', position: 'relative', zIndex: 1 }}>
        <h1 tabIndex="-1" style={{
          fontFamily: 'var(--display)', fontSize: 56, fontWeight: 800,
          lineHeight: 0.92, letterSpacing: -2.5, color: 'var(--fg)', textTransform: 'uppercase', margin: 0, outline: 'none',
        }}>
          <GuestCopy slot="heading" fallback={welcomeHeading} format={formatWelcomeHeading} />
        </h1>
        <div style={{
          marginTop: 16, fontFamily: 'var(--mono)', fontSize: 10,
          letterSpacing: 2, textTransform: 'uppercase', color: 'var(--fg)',
        }}>
          <GuestCopy slot="date-label">{guestPreview ? guestPreview.dateLabel || 'Event edition' : `${EVENT.dateLabel}`}</GuestCopy>
        </div>
        <div style={{ marginTop: 22, fontFamily: 'var(--body)', fontSize: 15, color: 'var(--fg-dim)', lineHeight: 1.5, maxWidth: 320 }}>
          <GuestCopy slot="description" fallback={typeof lineCopy==='string'?lineCopy:'Personalise your event gift, then collect it at the booth.'}>{lineCopy}</GuestCopy>
        </div>
      </div></GuestSection>

      <GuestSection id="welcome-actions" label="Start area" style={{ position: 'relative', zIndex: 1 }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          marginBottom: 18, fontFamily: 'var(--mono)', fontSize: 10,
          letterSpacing: 1.5, color: 'var(--fg-dim)', textTransform: 'uppercase',
        }}>
          <GuestCopy slot="event-signature">{'// '+eventName}</GuestCopy>
        </div>
        <Btn onClick={onStart}><GuestCopy slot="start">Start →</GuestCopy></Btn>
        <div style={{
          marginTop: 14, textAlign: 'center',
          fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--fg-dim)', letterSpacing: 1.2,
        }}>
          <GuestCopy slot="welcome-footer">One per guest · Collect on-site</GuestCopy>
        </div>
      </GuestSection></GuestSections>
    </div>
  );
}

const PHONE_CODES = [
  ['+65', 'Singapore'], ['+60', 'Malaysia'], ['+62', 'Indonesia'],
  ['+63', 'Philippines'], ['+66', 'Thailand'], ['+84', 'Vietnam'],
  ['+86', 'China'], ['+852', 'Hong Kong'], ['+886', 'Taiwan'],
  ['+81', 'Japan'], ['+82', 'South Korea'], ['+91', 'India'],
  ['+61', 'Australia'], ['+64', 'New Zealand'], ['+44', 'United Kingdom'],
  ['+1', 'United States / Canada'], ['+49', 'Germany'], ['+33', 'France'],
  ['+971', 'United Arab Emirates'],
];

function DetailsScreen({ data, setData, onNext, onBack, mobile, detailFields=[], coreDetails={} }) {
  const [touched, setTouched] = useState({ email: false, phone: false });
  const [phoneCode, setPhoneCode] = useState(() => PHONE_CODES.find(([code]) => data.phone.startsWith(code))?.[0] || 'other');
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email);
  const validPhone = Boolean(normalisePhone(data.phone));
  const emailError = touched.email && !validEmail;
  const phoneError = touched.phone && !validPhone;
  const valid =
    data.name.trim().length > 0 &&
    (coreDetails.company?.hidden||data.company.trim().length > 0) &&
    validEmail &&
    validPhone && detailFields.every(f=>!f.required||data.customDetails?.[f.id]?.trim());

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', boxSizing: 'border-box', padding: mobile ? '24px 20px 20px' : '40px 24px 24px' }}>
      <StepHeader
        step={1} total={4} onBack={onBack}
        title="Your details."
        subtitle="Enter your details for your personalised gift."
      />
      <GuestSections><GuestSection id="details-fields" label="Details form" style={{ flex: 1, overflowY: 'auto', margin: mobile ? '0 -20px' : '0 -24px', padding: mobile ? '0 20px 20px' : '0 24px 20px' }}>
        <Field label={coreDetails.name?.label||"Full name"} name="name" autoComplete="name" maxLength={100} value={data.name} onChange={v => setData({ ...data, name: v })} placeholder="Jane Tan"/>
        {!coreDetails.company?.hidden&&<Field label={coreDetails.company?.label||"Company"} name="company" autoComplete="organization" maxLength={100} value={data.company} onChange={v => setData({ ...data, company: v })} placeholder="Your company"/>}
        <Field
          label={coreDetails.email?.label||"Company email"} name="email" autoComplete="email" inputMode="email"
          value={data.email} onChange={v => setData({ ...data, email: v })}
          onBlur={() => setTouched(current => ({ ...current, email: true }))}
          placeholder="you@company.com" type="email" maxLength={254}
          hint={emailError ? 'Email invalid' : 'One gift per email address across the whole event.'}
          hintError={emailError}
        />
        <Field
          label={coreDetails.phone?.label||"Mobile"} name="phone" autoComplete={phoneCode === 'other' ? 'tel' : 'tel-national'} inputMode="tel"
          prefix={<span style={{ position: 'relative', display: 'inline-block', width: 60 }}>
            <select aria-label="Country code" value={phoneCode}
            onChange={e => {
              const code = e.target.value;
              if (code === phoneCode) return;
              const local = phoneCode === 'other' ? '' : data.phone.slice(phoneCode.length);
              setPhoneCode(code);
              setData({ ...data, phone: code === 'other' ? '' : code + local });
              setTouched(current => ({ ...current, phone: false }));
            }}
            style={{ width: '100%', minHeight: 44, border: 'none', borderRight: '1px solid var(--line)', background: 'transparent', color: 'transparent', appearance: 'none', fontFamily: 'var(--display)', fontSize: 18, fontWeight: 500, letterSpacing: -0.1, cursor: 'pointer' }}>
            {PHONE_CODES.map(([code, country]) => <option key={code} value={code} style={{ color: '#667085' }}>{country} {code}</option>)}
            <option value="other" style={{ color: '#667085' }}>Other</option>
          </select>
          <span aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: 8, pointerEvents: 'none', color: '#667085', fontFamily: 'var(--display)', fontSize: 18, fontWeight: 500, letterSpacing: -0.1 }}>
            <span>{phoneCode === 'other' ? 'Other' : phoneCode}</span><span style={{ fontSize: 11 }}>⌄</span>
          </span>
          </span>}
          value={phoneCode === 'other' ? data.phone : data.phone.slice(phoneCode.length)}
          onChange={v => setData({ ...data, phone: phoneCode === 'other' ? v : phoneCode + (v.trim().startsWith(phoneCode) ? v.trim().slice(phoneCode.length) : v).replace(/[^0-9]/g, '') })}
          onBlur={() => setTouched(current => ({ ...current, phone: true }))}
          placeholder={phoneCode === '+65' ? '9123 4567' : phoneCode === 'other' ? '+44 7400 123456' : 'Mobile number'} type="tel" maxLength={24}
          hint={phoneError ? (phoneCode === '+65' ? 'Mobile invalid — enter an 8-digit mobile number.' : 'Mobile invalid — check your number and country code.') : (phoneCode === 'other' ? 'Include your country code, e.g. +44 7400 123456.' : 'Contact number for your order.')}
          hintError={phoneError}
        />
        {detailFields.map(f=><Field key={f.id} name={'detail-'+f.id} label={f.label} optional={!f.required} maxLength={MAX_VALUE}
          value={data.customDetails?.[f.id]??''} onChange={value=>setData({...data,customDetails:{...data.customDetails,[f.id]:value}})}/>)}
        {whatsappPickup && <label>
          <input type="checkbox" checked={data.whatsappOptIn === true}
            onChange={event => setData({ ...data, whatsappOptIn: event.target.checked })} />
          Send me a WhatsApp message from The Gift Expert when my gift is ready.
        </label>}
        <ConsentRow />
      </GuestSection>
      <GuestSection id="details-actions" label="Details buttons"><StepNavigation onBack={onBack} onNext={onNext} nextDisabled={!valid} /></GuestSection></GuestSections>
    </div>
  );
}

function readGuestTweaks() {
    try {
      const saved = localStorage.getItem(`lc.tweaks.${EVENT.id}.official-v1`);
      return saved ? { ...TWEAK_DEFAULTS, ...JSON.parse(saved) } : TWEAK_DEFAULTS;
    } catch { return TWEAK_DEFAULTS; }
 }

function GiftCard({ gift, selected, onSelect, showInventory }) {
  const view=useContext(GuestPreviewContext);
  const cardPhoto = gift.photo || gift.image || EVENT.products.find(product => product.id === gift.id)?.image;
  const out = gift.remaining === 0;
  const unknown = !Number.isSafeInteger(gift.remaining);
  const [attempted, setAttempted] = useState(false);
  const reason = unavailableReason(gift, gift.dates?{...gift.dates,timeZone:EVENT.schedule.timeZone}:EVENT.schedule);
  const reasonId = useId();
  return (
    <>
    <button
      onDoubleClick={view?.onGift?()=>view.onGift(gift.id):undefined}
      onClick={() => { if (reason) { setAttempted(true); return; } setAttempted(false); onSelect(gift.id); }}
      aria-disabled={!!reason}
      aria-describedby={attempted && reason ? reasonId : undefined}
      aria-pressed={selected}
      aria-label={`${gift.name}. ${gift.eventClosed ? 'Orders open on the event dates' : unknown ? 'Checking stock' : out ? 'Sold out' : 'Available to personalise'}`}
      style={{
        width: '100%', textAlign: 'left', padding: 0, cursor: out ? 'not-allowed' : 'pointer',
        background: 'var(--surface)', borderRadius: 18,
        border: selected ? '2px solid var(--accent)' : '1px solid var(--line)',
        transition: 'border-color .15s',
        marginBottom: 12, opacity: out ? 0.4 : 1, display: 'block',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'stretch', overflow: 'hidden', borderRadius: 16 }}>
        <div style={{ width: 120, height: 100, alignSelf: 'center', flexShrink: 0, background: gift.id === 'card' ? '#fff' : 'var(--surface-2)', padding: gift.id === 'card' ? 14 : 0, boxSizing: 'border-box' }}>
          {cardPhoto ? <div style={{width:'100%',height:'100%',overflow:'hidden',background:gift.photoBackdrop}}>
            <GiftThumbnail src={cardPhoto} alt={gift.name} fit={gift.imageFit}/>
          </div> : <GiftIllustration type={gift.id} product={gift} />}
        </div>
        <div style={{ flex: 1, padding: '14px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{
              fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: 1.5,
              color: selected ? 'var(--accent-text)' : 'var(--fg-dim)', textTransform: 'uppercase', marginBottom: 4,
            }}>{gift.code}</div>
            <div style={{ fontFamily: 'var(--body)', fontSize: 18, fontWeight: 600, color: 'var(--fg)', letterSpacing: 'normal', fontVariant: 'normal' }}>
              {gift.name}
            </div>
            <div style={{ fontFamily: 'var(--body)', fontSize: 12, color: 'var(--fg-dim)', marginTop: 2 }}>{gift.blurb}</div>
          </div>
          {showInventory && (
            <div style={{
              fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: 1.2, textTransform: 'uppercase',
              color: out ? '#ff4d4d' : 'var(--fg-dim)', marginTop: 6,
            }}>
              {gift.eventClosed ? (gift.dates?reason:'Orders are closed.') : unknown ? 'Checking stock…' : out ? 'Sold out' : `${gift.remaining} available`}
            </div>
          )}
        </div>
      </div>
    </button>
    {attempted && reason && <div id={reasonId} role="alert" style={{ color: '#b42318', fontFamily: 'var(--body)', fontSize: 14, lineHeight: 1.4, marginBottom: 16 }}>{reason}</div>}
    </>
  );
}

function GiftPickerScreen({ gifts, selected, setSelected, onNext, onBack, showInventory, mobile, inventoryError, onRefresh }) {
  const px = mobile ? 20 : 24;
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', boxSizing: 'border-box', padding: mobile ? `24px ${px}px 20px` : `40px ${px}px 24px` }}>
      <StepHeader step={2} total={4} onBack={onBack} title="Your gift." subtitle={gifts.length === 1 ? 'Personalise your event gift.' : `Choose from ${gifts.length} event gifts.`}/>
      {inventoryError && <div role="alert" style={{ marginBottom: 16 }}>{inventoryError}{onRefresh&&<button onClick={onRefresh}>Check again</button>}</div>}
      <GuestSections><GuestSection id="gift-list" label="Gift cards" style={{ flex: 1, overflowY: 'auto', margin: `0 -${px}px`, padding: `0 ${px}px` }}>
        {gifts.map(g => (
          <GiftCard key={g.id} gift={g} selected={selected === g.id} onSelect={setSelected} showInventory={showInventory}/>
        ))}
      </GuestSection>
      <GuestSection id="gift-actions" label="Gift buttons"><StepNavigation onBack={onBack} onNext={onNext} nextDisabled={!selected || !(gifts.find(gift => gift.id === selected)?.remaining > 0)} /></GuestSection></GuestSections>
    </div>
  );
}

function StickerPicker({ stickers, value, onChange }) {
  return (
    <div style={{
      display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)',
      gap: 8, marginBottom: 16,
    }}>
      {stickers.map(s => {
        const selected = value === s.id;
        return (
          /* padding-bottom: 100% trick guarantees square on all browsers/mobile */
          <div key={s.id} style={{
            position: 'relative', paddingBottom: '100%',
            borderRadius: 10,
            boxShadow: selected ? '0 0 0 2.5px var(--accent)' : '0 0 0 1px var(--line)',
            transition: 'box-shadow .15s',
          }}>
            <button onClick={() => onChange(s.id)} aria-pressed={selected} aria-label={`Letter ${s.name}`} style={{
              position: 'absolute', inset: 0,
              padding: 0, border: 'none', background: 'none', cursor: 'pointer',
              borderRadius: 10, overflow: 'hidden',
              width: '100%', height: '100%',
            }}>
              <div style={{
                width: '100%', height: '100%', background: 'var(--surface-2)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {s.img
                  ? <img src={s.img} style={{ width: '80%', height: '80%', objectFit: 'contain' }} alt={s.name} />
                  : <span style={{ fontFamily: 'var(--mono)', fontSize: 9, color: 'var(--fg-dim)' }}>{s.name}</span>
                }
              </div>
            </button>
          </div>
        );
      })}
    </div>
  );
}

function ReviewScreen({ gift, personalisation, font, data, onSubmit, onBack, submitting, submitError, mobile, detailFields=[] }) {
  const guestPreview=useContext(GuestPreviewContext);
  const [checked, setChecked] = useState(false);
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
    <GuestSection id="review-content" label="Review form" style={{ flex: 1, overflowY: 'auto', padding: mobile ? '24px 20px' : '40px 24px' }}>
      <h1 ref={heading} tabIndex={-1} style={{ fontSize: 28 }}><GuestCopy slot="review-heading">Check before submitting.</GuestCopy></h1>
      <p><GuestCopy slot="review-note">Please check the spelling, capitalisation, font and contact number.</GuestCopy></p>
      <TicketRow k="Gift" slot="review-gift" v={gift.name} />
      <TicketRow slot="review-decoration" k={gift.studioProduct?'Personalisation':'Engraving'} v={personalisation.trim().normalize('NFC')} highlight />
      <TicketRow k="Font" slot="review-font" v={font.name} />
      {!guestPreview && <TicketRow k="Bottom" v="Pre-engraved Nuvei logo" />}
      <TicketRow k="For" slot="review-for" v={data.name} />
      <TicketRow k="Contact" slot="review-contact" v={data.phone} />
      <TicketRow k="Email" slot="review-email" v={data.email} />
      {detailFields.map(f=>data.customDetails?.[f.id]?.trim()?<TicketRow key={f.id} k={f.label} v={data.customDetails[f.id].trim()}/>:null)}
      <p>One gift per email address for the whole event. Once submitted, you cannot cancel or change your engraving.</p>
      <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', lineHeight: 1.5 }}>
        <input type="checkbox" checked={checked} disabled={submitting} onChange={event => setChecked(event.target.checked)} style={{ marginTop: 5 }} />
        I have checked my name and font and understand that no cancellation is allowed after submission.
      </label>
    </GuestSection>
    <GuestSection id="review-actions" label="Review buttons" style={{ padding: mobile ? '12px 20px 20px' : '12px 24px 24px', borderTop: '1px solid var(--line)' }}>
      {submitError && <p role="alert">{submitError}</p>}
      <StepNavigation onBack={onBack} onNext={onSubmit} busy={submitting} nextDisabled={!checked || submitting} action="submit" nextLabel={submitting ? 'Submitting…' : 'Submit order →'} />
    </GuestSection>
  </div>;
}

function PersonaliseScreen({ gift, personalisation, setPersonalisation, fontId, setFontId, data, setData, onNext, onBack, submitting, submitError, mobile, studioReview=false, detailFields=[] }) {
  const [reviewing, setReviewing] = useState(false);
  const selectedFont = gift.personalisation.fonts.find(font => font.id === fontId);
  const topValid = !!validatePersonalisation(gift, personalisation, fontId);
  const giftQuestions=gift.detailFields??[];
  const valid = topValid&&giftQuestions.every(f=>!f.required||data.customDetails?.[f.id]?.trim());
  const isSticker = !!gift.stickers;
  const selectedSticker = isSticker ? (gift.stickers.find(s => s.id === personalisation) || null) : null;
  const px = mobile ? 20 : 24;
  if (reviewing||studioReview) return <ReviewScreen detailFields={[...detailFields,...giftQuestions]} gift={gift} personalisation={personalisation} font={selectedFont} data={data} onSubmit={onNext} onBack={() => setReviewing(false)} submitting={submitting} submitError={submitError} mobile={mobile} />;
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
      {/* Scrollable content */}
      <div style={{ flex: 1, overflowY: 'auto', padding: mobile ? `24px ${px}px 16px` : `40px ${px}px 16px` }}>
        <StepHeader step={3} total={4} onBack={onBack} title="Make it yours."/>
        <GuestSections><GuestSection id="product-preview" label="Product preview" style={{
          background: 'var(--surface-2)', borderRadius: 18, aspectRatio: '5/4',
          marginBottom: 22, position: 'relative', overflow: 'hidden',
        }}>
          {!isSticker && (gift.photo || gift.engravingPreviewPhoto || gift.image || EVENT.products.find(item => item.id === gift.id)?.image)
            ? <EngravingPhoto
                src={gift.photo || gift.engravingPreviewPhoto || gift.image || EVENT.products.find(item => item.id === gift.id)?.image}
                alt={gift.name+' engraving preview'}
                text={personalisation || gift.samplePlaceholder || ''}
                placement={gift.engravingPlacement}
                font={selectedFont?.css}
              />
            : <GiftIllustration type={gift.id} product={gift}
                name={isSticker ? '' : (personalisation || gift.samplePlaceholder)}
                stickerImg={selectedSticker?.img || null} font={selectedFont}/>}
        </GuestSection>

        <GuestSection id="decoration-fields" label="Personalisation field">{isSticker ? (
          <StickerPicker stickers={gift.stickers} value={personalisation} onChange={setPersonalisation} />
        ) : (
          <><Field
            label={gift.inputLabel||(gift.studioProduct?'Personalisation text':'Top engraving')} name="decoration" copyName={gift.inputLabel||gift.inputPlaceholder?'gift-input-'+gift.id:'decoration'} autoComplete="off" value={personalisation}
            onChange={setPersonalisation}
            placeholder={gift.inputPlaceholder||"e.g. Jane or Catherine"}
            hint={gift.studioProduct?'Enter a single line of text for the sample preview.':personalisation.length > 0 && !topValid ? 'Enter text without Chinese characters.' : 'Text resizes to fit. Chinese characters are not supported.'}
            hintError={personalisation.length > 0 && !topValid}
          />
          </>
        )}
          {giftQuestions.map(f=><Field key={f.id} name={'gift-question-'+f.id} label={f.label} optional={!f.required} maxLength={MAX_VALUE}
            value={data.customDetails?.[f.id]??''} onChange={value=>setData({...data,customDetails:{...data.customDetails,[f.id]:value}})}/>)}
        </GuestSection>
        <GuestSection id="font-options" label="Font options"><fieldset style={{ border: 0, padding: 0, margin: '8px 0 16px' }}>
          <legend style={{ fontSize: 13, marginBottom: 10 }}><GuestCopy slot="font-label">{gift.studioProduct?'Text font':'Engraving font'}</GuestCopy></legend>
          {gift.personalisation.fonts.map(font => (
            <label key={font.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: 8, minHeight: 36, margin: 0, padding: 0, cursor: 'pointer', fontFamily: font.css }}>
              <input type="radio" style={{ width: 16, height: 16, flex: '0 0 16px', margin: 0 }} name="engraving-font" value={font.id} checked={fontId === font.id} onChange={() => setFontId(font.id)} />
              {font.name}
            </label>
          ))}
          <p style={{ fontSize: 12, color: 'var(--fg-dim)' }}><GuestCopy slot="font-note">{gift.studioProduct?'Sample placement only. Check production placement separately.':'Preview only. Final engraving may vary.'}</GuestCopy></p>
        </fieldset></GuestSection></GuestSections>
      </div>

      {/* Sticky Confirm at bottom */}
      <GuestSection id="personalise-actions" label="Personalise buttons" style={{ padding: `12px ${px}px ${mobile ? 20 : 24}px`, borderTop: '1px solid var(--line)' }}>
        {submitError && (
          <div role="alert" aria-live="assertive" style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--error)', letterSpacing: 1.2, marginBottom: 10, textAlign: 'center' }}>
            {submitError}
          </div>
        )}
        <StepNavigation onBack={onBack} onNext={() => setReviewing(true)} busy={submitting} nextDisabled={!valid} nextLabel="Review order →" action="review" />
      </GuestSection>
    </div>
  );
}

function TicketRow({ k, v, highlight, smallCaps,slot }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '8px 0' }}>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: 1.5, color: 'var(--fg-dim)', textTransform: 'uppercase' }}>{slot?<GuestCopy slot={slot}>{k}</GuestCopy>:k}</div>
      <div style={{
        fontFamily: 'var(--display)',
        fontSize: highlight ? 16 : 14, fontWeight: highlight ? 700 : 500,
        letterSpacing: -0.2,
        color: highlight ? 'var(--accent-text)' : 'var(--fg)',
        textAlign: 'right',
        fontVariant: smallCaps ? 'small-caps' : 'normal',
      }}>{v}</div>
    </div>
  );
}

function TicketScreen({ ticket, gift, personalisation, fontId, data, onCollect, mobile, trackingToken }) {
  const guestPreview=useContext(GuestPreviewContext);
  const [status, setStatus] = useState('Queued');
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    let stopped = false;
    let pending = false;
    const refresh = async () => {
      if (pending || !trackingToken) return;
      pending = true;
      try {
        const result = await airtableRequest('get-order-status', { trackingToken });
        if (!stopped) { setStatus(result.status); setOffline(false); }
      } catch { if (!stopped) setOffline(true); }
      finally { pending = false; }
    };
    refresh();
    const interval = setInterval(refresh, 15000);
    return () => { stopped = true; clearInterval(interval); };
  }, [trackingToken]);
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', overflowY: 'auto', boxSizing: 'border-box', padding: mobile ? '24px 20px 20px' : '40px 24px 24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 30, flexShrink: 0 }}>
        <Tag><GuestCopy slot="ticket-tag">Ticket</GuestCopy></Tag>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: 1.5, color: 'var(--fg-dim)' }}>04 / 04</div>
      </div>

      <GuestSections><GuestSection id="ticket-card" label="Ticket card" style={{
        background: 'var(--surface)', borderRadius: 22, flexShrink: 0,
        border: '1px solid var(--line)', padding: 24,
        position: 'relative', overflow: 'hidden',
      }}>
        <div style={{
          fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: 1.5,
          color: 'var(--fg-dim)', textTransform: 'uppercase',
          display: 'flex', justifyContent: 'space-between', marginBottom: 18,
        }}>
          <GuestCopy slot="ticket-brand">The Gift Expert</GuestCopy>
        </div>
        <h1 tabIndex="-1" style={{
          fontFamily: 'ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace', fontSize: mobile ? 22 : 25, fontWeight: 600,
          lineHeight: 1.4, letterSpacing: 'normal', fontVariantLigatures: 'none', overflowWrap: 'anywhere', color: 'var(--fg)', margin: '0 0 8px', outline: 'none',
        }}>{ticket}</h1>
        <div style={{ fontFamily: 'var(--body)', fontSize: 13, color: 'var(--fg-dim)', marginBottom: 22 }}>
          <GuestCopy slot="ticket-note">Order reference · Save this screen for collection.</GuestCopy>
        </div>
        <div style={{ borderTop: '1px dashed var(--line)', margin: '0 -24px 20px' }} />
        <TicketRow slot="ticket-gift" k="Gift" v={gift.name} />
        <TicketRow slot="ticket-decoration" k={gift.studioProduct?'Personalisation':'Top'} v={(gift.stickers
          ? (gift.stickers.find(s => s.id === personalisation)?.name ?? personalisation)
          : personalisation) || '—'} highlight />
        {!guestPreview && <TicketRow k="Bottom" v="Pre-engraved Nuvei logo" />}
        <TicketRow slot="ticket-font" k="Font" v={gift.personalisation.fonts.find(font => font.id === fontId)?.name} />
        <TicketRow slot="ticket-for" k="For" v={data.name} />
        <TicketRow slot="ticket-contact" k="Contact" v={data.phone} />
      </GuestSection>

      <GuestSection id="ticket-status" label="Status card" role="status" aria-live="polite" style={{
        marginTop: 20, padding: '18px 20px', flexShrink: 0,
        background: 'var(--surface)', color: 'var(--fg)',
        borderRadius: 14, border: '1px solid var(--line)',
      }}>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: 1.5, textTransform: 'uppercase', opacity: 0.7, marginBottom: 4 }}><GuestCopy slot="status-label">Status</GuestCopy></div>
        <div style={{ fontFamily: 'var(--display)', fontSize: 20, fontWeight: 700, letterSpacing: -0.5 }}>
          {{ Queued: 'Order received', Decorating: 'Engraving in progress', Ready: 'Ready for collection', Collected: 'Collected' }[status] || 'Order received'}
        </div>
        <div style={{ marginTop: 4, fontFamily: 'var(--body)', fontSize: 13, opacity: 0.75 }}>
          {offline ? 'Your order is saved. Ask the booth team for a status update.' : <GuestCopy slot="collection-note">Show your order reference when collecting at the booth.</GuestCopy>}
        </div>
      </GuestSection>

      <div style={{ flex: 1 }} />
      <GuestSection id="ticket-actions" label="Ticket button" style={{ flexShrink: 0, marginTop: 16 }}><Btn onClick={onCollect} variant="dark"><GuestCopy slot="collection-button">I've saved my reference ✓</GuestCopy></Btn></GuestSection></GuestSections>
    </div>
  );
}

function DoneScreen({ onRestart, data, gift, personalisation, mobile }) {
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', boxSizing: 'border-box', padding: mobile ? '24px 20px 20px' : '40px 24px 24px' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <GuestSections><GuestSection id="done-message" label="Thank-you message"><Tag style={{ display:'inline-block', alignSelf: 'flex-start', marginBottom: 24 }}><GuestCopy slot="done-tag">Order received</GuestCopy></Tag>
        <h1 tabIndex="-1" style={{
          fontFamily: 'var(--display)', fontSize: 48, fontWeight: 800,
          lineHeight: 0.95, letterSpacing: -2, color: 'var(--fg)', textTransform: 'uppercase', margin: '0 0 18px', outline: 'none',
        }}>
          <GuestCopy slot="done-heading">Thanks,</GuestCopy><br/>
          <span style={{ color: 'var(--accent-text)', fontStyle: 'italic', fontWeight: 500, textTransform: 'none' }}>
            {data.name.split(' ')[0]}.
          </span>
        </h1>
        <div style={{ fontFamily: 'var(--body)', fontSize: 15, color: 'var(--fg-dim)', lineHeight: 1.5, marginBottom: 12 }}>
          {whatsappPickup ? (data.whatsappOptIn ? 'Your pickup notification will arrive on WhatsApp.' : 'Your order is saved. Check your collection ticket for updates.') : <GuestCopy slot="done-note" fallback="Your {gift} order is saved. We’ll send you an SMS when it’s ready to collect at the booth." values={{gift:gift.name}}>Your <b style={{ color: 'var(--fg)' }}>{gift.name}</b> order is saved. We’ll send you an SMS when it’s ready to collect at the booth.</GuestCopy>}
        </div>
        </GuestSection><GuestSection id="done-promo" label="Social and contact card" optional><div style={{ fontFamily: 'var(--body)', fontSize: 15, color: 'var(--fg-dim)', lineHeight: 1.5, marginBottom: 30 }}>
          <GuestCopy slot="social-note">Thank you for joining us.</GuestCopy>
        </div>
        <div style={{ background: 'var(--surface)', borderRadius: 14, padding: 16, border: '1px solid var(--line)' }}>
          <div style={{ fontFamily: 'var(--display)', fontSize: 16, fontWeight: 600, color: 'var(--fg)', letterSpacing: -0.2, marginBottom: 8 }}>
            <GuestCopy slot="contact-note">Bring the TGE Live Experience to your next event.</GuestCopy>
          </div>
          <a href={CONFIG.CONTACT_FORM_URL} target="_blank" rel="noopener noreferrer"
            style={{ fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: 1.2, color: 'var(--accent-text)', textDecoration: 'none', textTransform: 'uppercase' }}>
            <GuestCopy slot="contact-label">Get in Touch →</GuestCopy>
          </a>
        </div></GuestSection></GuestSections>
      </div>
      <GuestSection id="done-actions" label="Return button"><Btn onClick={onRestart} variant="ghost"><GuestCopy slot="return-button">Back to start</GuestCopy></Btn></GuestSection>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Tweaks panel
// ─────────────────────────────────────────────────────────────

function TweaksPanel({ tweaks, setTweak, visible }) {
  const [open, setOpen] = useState(true);
  if (!visible) return null;

  const inputStyle = {
    width: '100%', boxSizing: 'border-box', background: '#0a0a0a',
    border: '1px solid #2a2a2a', color: '#fff', padding: '7px 9px',
    borderRadius: 4, fontSize: 11, fontFamily: 'JetBrains Mono, monospace', outline: 'none',
  };

  const TSection = ({ label, children }) => (
    <div>
      <div style={{ fontSize: 9, letterSpacing: 1.6, color: '#888', marginBottom: 6, textTransform: 'uppercase' }}>{label}</div>
      {children}
    </div>
  );

  const Chips = ({ value, options, onChange }) => (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      {options.map(o => (
        <button key={o.v} onClick={() => onChange(o.v)} style={{
          fontSize: 10, padding: '5px 9px', borderRadius: 4, cursor: 'pointer',
          background: value === o.v ? '#d4ff3a' : '#1a1a1a',
          color: value === o.v ? '#0a0a0a' : '#ccc',
          border: '1px solid ' + (value === o.v ? '#d4ff3a' : '#2a2a2a'),
          fontFamily: 'JetBrains Mono, monospace', letterSpacing: 0.8, textTransform: 'uppercase',
        }}>{o.l}</button>
      ))}
    </div>
  );

  return (
    <div style={{
      position: 'fixed', bottom: 16, right: 16, zIndex: 999,
      width: open ? 300 : 48,
      background: '#111', color: '#fff', borderRadius: 14,
      border: '1px solid #2a2a2a', overflow: 'hidden',
      fontFamily: 'JetBrains Mono, ui-monospace, monospace',
      boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
      transition: 'width .2s',
    }}>
      <button onClick={() => setOpen(!open)} style={{
        width: '100%', background: '#1a1a1a', border: 'none', color: '#fff',
        padding: '10px 14px', textAlign: 'left', cursor: 'pointer',
        fontFamily: 'inherit', fontSize: 11, letterSpacing: 1.5,
        textTransform: 'uppercase', display: 'flex',
        justifyContent: 'space-between', alignItems: 'center',
      }}>
        <span>{open ? 'Tweaks' : '⚙'}</span>
        {open && <span style={{ opacity: 0.5 }}>−</span>}
      </button>
      {open && (
        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <TSection label="Style">
            <Chips value={tweaks.style} options={[
              { v: 'neon', l: 'Neon' }, { v: 'acid', l: 'Acid' },
              { v: 'cream', l: 'Cream' }, { v: 'mono', l: 'Mono' }, { v: 'nuvei', l: 'Neutral' },
            ]} onChange={v => setTweak({ style: v })} />
          </TSection>
          <TSection label="Accent">
            <div style={{ display: 'flex', gap: 6 }}>
              {[EVENT.theme.signalBlue, EVENT.theme.coreNavy, '#38bedc', '#d4ff3a', '#ffffff'].map(c => (
                <button key={c} onClick={() => setTweak({ accent: c })} style={{
                  width: 28, height: 28, borderRadius: 6, cursor: 'pointer',
                  background: c, border: tweaks.accent === c ? '2px solid #fff' : '1px solid #333',
                }} />
              ))}
            </div>
          </TSection>
          <TSection label="Inventory">
            <Chips value={tweaks.showInventory ? 'on' : 'off'} options={[
              { v: 'on', l: 'Visible' }, { v: 'off', l: 'Hidden' },
            ]} onChange={v => setTweak({ showInventory: v === 'on' })} />
          </TSection>
          <TSection label="Event name">
            <input value={tweaks.eventName} onChange={e => setTweak({ eventName: e.target.value })} style={inputStyle}/>
          </TSection>
          <TSection label="Venue">
            <input value={tweaks.venue} onChange={e => setTweak({ venue: e.target.value })} style={inputStyle}/>
          </TSection>
          <TSection label="Low stock threshold">
            <input type="number" value={tweaks.lowStock} onChange={e => setTweak({ lowStock: Number(e.target.value) })} style={inputStyle}/>
          </TSection>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Initial data
// ─────────────────────────────────────────────────────────────

const INITIAL_GIFTS = EVENT.products;

// ─────────────────────────────────────────────────────────────
// App
// ─────────────────────────────────────────────────────────────

export default function App() {
  const [publishedRoster,setPublishedRoster]=useState(false);
  const [dates,setDates]=useState(null);
  const [giftRules,setGiftRules]=useState([]);
  const [activeSite,setActiveSite]=useState(bundledSite);
  const [designStatus,setDesignStatus]=useState('loading');
  const [publishedRevision,setPublishedRevision]=useState(null);
  const loadedRevision=useRef(null);
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),25000);
    let mounted=true;
    async function loadDesign(){
      try{
        const response=await fetch('/api/redemptions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'get-live-design'}),signal:controller.signal});
        if(!response.ok)throw Error('Design unavailable');
        const {design,rules,rosterPublished,dates,revision}=await response.json();
        const site=design?cleanDraft(design):bundledSite;
        if(!mounted)return;
        setActiveSite(site&&dates?{...site,event:{...site.event,...dates}}:site);
        setGiftRules(rules??[]);
        loadedRevision.current=revision??'';
        setPublishedRoster(rosterPublished===true);
        setDesignStatus('ready');
      }catch{
        if(mounted)setDesignStatus('error');
      }finally{clearTimeout(timer);}
    }
    if(publishedRevision===null || publishedRevision!==loadedRevision.current)loadDesign();
    return ()=>{mounted=false;clearTimeout(timer);controller.abort();};
  },[publishedRevision]);
  const [tweaks, setTweaksState] = useState(readGuestTweaks);
  const setTweak = (patch) => {
    const next = { ...tweaks, ...patch };
    setTweaksState(next);
    localStorage.setItem(`lc.tweaks.${EVENT.id}.official-v1`, JSON.stringify(next));
    window.parent.postMessage({ type: '__edit_mode_set_keys', edits: patch }, window.location.origin);
  };

  useEffect(() => {
    document.documentElement.style.setProperty('--accent', tweaks.accent);
    document.documentElement.style.setProperty('--brand-blue', '#413D39');
    document.documentElement.style.setProperty('--brand-navy', '#363330');
    document.documentElement.style.setProperty('--brand-white', EVENT.theme.warmWhite);
    document.documentElement.style.setProperty('--brand-grey', EVENT.theme.supportGrey);
  }, [tweaks.accent]);

  const [screenW, setScreenW] = useState(() => window.innerWidth);
  useEffect(() => {
    const handler = () => setScreenW(window.innerWidth);
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, []);
  const isPhone = screenW <= 600;

  const [tweaksVisible, setTweaksVisible] = useState(false);
  useEffect(() => {
    const handler = (e) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      if (e.data?.type === '__activate_edit_mode') setTweaksVisible(true);
      if (e.data?.type === '__deactivate_edit_mode') setTweaksVisible(false);
    };
    window.addEventListener('message', handler);
    window.parent.postMessage({ type: '__edit_mode_available' }, window.location.origin);
    return () => window.removeEventListener('message', handler);
  }, []);

  const [step, setStep] = useState(0);
  const [data, setData] = useState({ name: '', company: '', email: '', phone: '+65' });
  const [selectedGiftId, setSelectedGiftId] = useState(null);
  const [personalisation, setPersonalisation] = useState('');
  const [fontId, setFontId] = useState(EVENT.products[0].personalisation.fonts[0].id);
  const submissionInFlight = useRef(false);
  const retryRequest = useRef(null);
  const [ticket, setTicket] = useState('');
  const [trackingToken, setTrackingToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  useEffect(() => {
    if (selectedGiftId) {
      setPersonalisation(''); // reset when gift changes
      setData(prev=>({...prev,customDetails:Object.fromEntries(approvedGuestDetails.map(f=>[f.id,prev.customDetails?.[f.id]??'']))}));
      setFontId((giftRules.find(p=>p.id===selectedGiftId)?.fonts??EVENT.products.find(product => product.id === selectedGiftId)?.personalisation.fonts??EVENT.products[0].personalisation.fonts)[0].id);
    }
  }, [selectedGiftId,giftRules]);

  const [inventory, setInventory] = useState({});
  const [inventoryError, setInventoryError] = useState('');
  const [eventClosed, setEventClosed] = useState(false);
  const inventoryInFlight = useRef(false);
  const refreshInventory = async () => {
    if (inventoryInFlight.current) return;
    inventoryInFlight.current = true;
    try {
      const result = await airtableRequest('get-availability');
      if (!Array.isArray(result.products)) throw new Error('Invalid availability');
      setInventory(Object.fromEntries(result.products.map(product => [product.id, product.remaining])));
      setEventClosed(result.eventClosed === true);
      setDates(result.dates??null);
      setPublishedRevision(result.revision??'');
      setInventoryError('');
    } catch {
      setInventory({});
      setInventoryError('Stock cannot be checked right now. Please try again or ask the event team.');
    } finally { inventoryInFlight.current = false; }
  };
  useEffect(() => {
    refreshInventory();
    const interval = setInterval(refreshInventory, 30000);
    return () => clearInterval(interval);
  }, []);
  const catalogue=publishedRoster?giftRules.map(rule=>{
    const base=INITIAL_GIFTS.find(g=>g.id===rule.id);
    if(base)return {...base,name:rule.name||base.name,code:rule.code||base.code};
    return {id:rule.id,name:rule.name,code:rule.code,personalisation:{...INITIAL_GIFTS[0].personalisation,fonts:rule.fonts}};
  }):INITIAL_GIFTS;
  const gifts = catalogue.map(base => {
    const rule=giftRules.find(r=>r.id===base.id);
    const gift=rule?{...base,detailFields:rule.detailFields,personalisation:{...base.personalisation,fonts:rule.fonts}}:base;
    const variants=activeSite?.event.variants??[];
    const d=variants.find(v=>v.id===gift.id)||variants.find(v=>v.name.trim().toLowerCase()===gift.name.trim().toLowerCase());
    const presentation=d?{colour:d.colour??gift.colour,method:d.method??gift.method,photo:d.photo||gift.image,engravingPreviewPhoto:d.photo||gift.engravingPreviewPhoto,
      photoBackdrop:d.photoBackdrop,imageFit:d.imageFit,engravingPlacement:d.engravingPlacement??gift.engravingPlacement,
      blurb:d.description||gift.blurb,inputLabel:d.inputLabel||gift.inputLabel,inputPlaceholder:d.inputPlaceholder||gift.inputPlaceholder}:{};
    return {...gift,...presentation,remaining:inventory[gift.id],eventClosed,dates};
  });
  const selectedGift = gifts.find(g => g.id === selectedGiftId);

  const go = (s) => {
    if (submissionInFlight.current || ticket) return;
    setStep(s);
  };
  const restart = () => {
    setData({ name: '', company: '', email: '', phone: '+65' });
    setSelectedGiftId(null);
    setPersonalisation('');
    setFontId(EVENT.products[0].personalisation.fonts[0].id);
    setTicket('');
    setTrackingToken('');
    retryRequest.current = null;
    setSubmitError('');
    setStep(0);
  };

  useEffect(() => {
    const frame = requestAnimationFrame(() => document.querySelector('.screen h1')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [step]);

  useEffect(() => {
    if (step === 0 || step === 4 || submitting) return;
    const timeoutMs = step === 5 ? 60_000 : 10 * 60_000;
    let timeout;
    const resetTimer = () => {
      clearTimeout(timeout);
      timeout = setTimeout(restart, timeoutMs);
    };
    const events = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((eventName) => window.addEventListener(eventName, resetTimer, { passive: true }));
    resetTimer();
    return () => {
      clearTimeout(timeout);
      events.forEach((eventName) => window.removeEventListener(eventName, resetTimer));
    };
  }, [step, submitting]);

  const submitRedemption = async () => {
    const validated = validatePersonalisation(selectedGift, personalisation, fontId);
    if (submissionInFlight.current || !validated) return;
    submissionInFlight.current = true;
    setSubmitting(true);
    setSubmitError('');
    try {
      const activeDetails=[...approvedGuestDetails,...publicDetailFields(selectedGift.detailFields)];
      const fields = {
        Name:       data.name,
        Company:    data.company,
        Email:      data.email,
        Phone:      data.phone,
        ...(whatsappPickup && { whatsappOptIn: data.whatsappOptIn === true }),
        Gift:       selectedGift.name.toLowerCase(),
        Decoration: validated.decoration,
        Font: fontId,
        ...(activeDetails.length?{customDetails:Object.fromEntries(activeDetails.map(f=>[f.id,data.customDetails?.[f.id]??'']))}:{}),
      };
      const fingerprint = JSON.stringify(fields);
      if (retryRequest.current?.fingerprint !== fingerprint) retryRequest.current = { fingerprint, id: createRequestId() };
      const requestId = retryRequest.current.id;
      const result = await withSubmissionRetry(() => submitToAirtable(fields, requestId));
      setTicket(result.ticket);
      setTrackingToken(result.trackingToken);
      refreshInventory();
      setPersonalisation(validated.decoration);
      setStep(4);
    } catch (error) {
      if (error.code === 'gift-removed') { setSelectedGiftId(null); setStep(2); setInventoryError('The gift list changed. Refresh to see the current gifts.'); refreshInventory(); }
      else if (error.code === 'sold-out') { setSubmitError('This gift has sold out. Please ask the event team.'); refreshInventory(); }
      else if (error.code === 'duplicate-email') setSubmitError('This email has already been used. Ask the event team to find your order; do not submit another email.');
      else if (error.code === 'event-closed') setSubmitError('Orders are only accepted on the event dates. Please check with the event team.');
      else if (error.status === 409) setSubmitError('Your request changed or was already used. Please ask the event team for help.');
      else if (error.status === 429) setSubmitError('The service is busy. Please wait a minute and try again.');
      else if (error.status === 422) setSubmitError('Please check your details and personalisation, then try again.');
      else if (error.name === 'AbortError') setSubmitError('The request timed out. Please check your connection and try again.');
      else setSubmitError('Could not submit your order. Please check your connection and try again.');
    }
    submissionInFlight.current = false;
    setSubmitting(false);
  };

  const screenMap = {
    0: <WelcomeScreen
          eventName={activeSite?eventVisuals(activeSite.event).name:tweaks.eventName} venue={tweaks.venue}
          lineCopy={<>Choose your gift and personalisation, then collect it at the booth.</>}
          onStart={() => go(1)} mobile={isPhone} />,
    1: <DetailsScreen coreDetails={approvedCoreGuestDetails} detailFields={approvedGuestDetails} data={data} setData={setData} onNext={() => go(2)} onBack={() => go(0)} mobile={isPhone} />,
    2: <GiftPickerScreen gifts={gifts} selected={selectedGiftId} setSelected={setSelectedGiftId}
          inventoryError={inventoryError} onRefresh={refreshInventory}
          showInventory={tweaks.showInventory} onNext={() => go(3)} onBack={() => go(1)} mobile={isPhone} />,
    3: <PersonaliseScreen setData={setData} detailFields={approvedGuestDetails} gift={selectedGift} personalisation={personalisation}
          data={data}
          fontId={fontId} setFontId={setFontId}
          setPersonalisation={setPersonalisation} onNext={submitRedemption} onBack={() => go(2)}
          submitting={submitting} submitError={submitError} mobile={isPhone} />,
    4: <TicketScreen ticket={ticket} gift={selectedGift} personalisation={personalisation}
          trackingToken={trackingToken}
          fontId={fontId}
          data={data} onCollect={() => setStep(5)} mobile={isPhone} />,
    5: <DoneScreen data={data} gift={selectedGift} personalisation={personalisation} onRestart={restart} mobile={isPhone} />,
  };

  if(step===3&&!selectedGift)screenMap[3]=screenMap[2];
  const designedPage=activeSite?.pages.find(p=>p.id===SITE_IDS[step]);
  const hasArt=!!designedPage?.useDesign;
  const hasAction=designedPage?.layers.some(l=>l.id==='button-copy'&&l.kind==='text'&&l.text.trim());
  const publishedTheme=activeSite?.guestTheme ?? NEUTRAL_THEME;
  const pageWallpaper=activeSite?wallpaperFor(activeSite,designedPage):null;
  const showPips = step >= 1 && step <= 3;

  const label = `0${step+1} ${['Welcome','Details','Gift','Personalise','Ticket','Done'][step]}`;
  const pips = showPips ? <div style={{ paddingBottom: isPhone ? 16 : 24 }}><ProgressPips step={step} total={4} /></div>
                        : <div style={{ height: isPhone ? 16 : 24, flexShrink: 0 }} />;
  if(designStatus==='loading')return <main role="status">Loading event…</main>;
  if(designStatus==='error')return <main role="alert">The event could not be loaded. <button onClick={()=>window.location.reload()}>Retry</button></main>;
  if(step<4 && publishedRevision===null){
    if(inventoryError)return <main role="alert">{inventoryError} <button onClick={refreshInventory}>Retry</button></main>;
    return <main role="status">Checking event availability…</main>;
  }
  if(step<4 && eventClosed && !dates)return <main><h1>Gift claims are closed</h1><p>There is no event open for claims right now.</p></main>;
  const panels = <TweaksPanel tweaks={tweaks} setTweak={setTweak} visible={tweaksVisible} />;

  return (
    <div data-screen-label={label} className={`style-${tweaks.style}`}
      style={{
        position: 'fixed', inset: 0, zIndex: 10,
        background: isPhone ? 'var(--bg)' : (publishedTheme?.frame??'#E9E6E2'),
        ...(publishedTheme?guestVariables(publishedTheme):{}),
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
      <div style={{
        width: '100%',
        maxWidth: isPhone ? undefined : 480,
        height: isPhone ? '100%' : 'min(860px, calc(100% - 48px))',
        backgroundColor: publishedTheme?pageColour(publishedTheme,designedPage):'var(--bg)', color: 'var(--fg)',
        ...wallpaperStyle(pageWallpaper),
        display: 'flex', flexDirection: 'column', overflow: 'hidden',
        borderRadius: isPhone ? 0 : 24,
        boxShadow: isPhone ? 'none' : '0 32px 80px rgba(0,0,0,0.5)',
      }}>
        <GuestPreviewContext.Provider value={activeSite?{customHeader:hasArt,copy:designedPage?.copy,copyStyles:designedPage?.copyStyles,sections:designedPage?.sections,sectionOrder:designedPage?.sectionOrder,dateLabel:eventVisuals(activeSite.event).dateLabel,photo:EVENT.products[0].image}:null}>
          <GuestLayout step={step} screen={screenMap[step]} pips={pips} start={()=>go(1)}
            designHasAction={hasAction} renderStart={()=><Btn onClick={()=>go(1)}><GuestCopy slot="start">Start →</GuestCopy></Btn>}
            renderDesign={hasArt?(goNext)=><PublishedArtwork page={designedPage} photo={EVENT.products[0].image} welcome={step===0} onAction={goNext} transparent/>:null}/>
        </GuestPreviewContext.Provider>
      </div>
      {panels}
    </div>
  );
}

// A colour-only preview using the actual customer screen components.
// Never mount App here: it polls live stock and can submit real redemptions.
export function GuestSitePreview({step,onStep,theme,event,photo,mobile=true,renderDesign,designHasAction,copy,onCopy,selectedCopy,selectedSection,onCopyBox,onBackdrop,wallpaper,backgroundOverride,copyStyles,sections,sectionOrder,onSection,onGift,studioReview=false,detailFields=[],coreDetails={},productId,onProductChange}) {
  const toGift=p=>({...p,photo:studioGiftPhoto(p,photo),detailFields:(p.detailFields??[]).filter(f=>f.label.trim()),studioProduct:true,remaining:Math.min(p.daily,p.total),eventClosed:false,
    blurb:p.description||INITIAL_GIFTS.find(product=>product.id===p.id)?.blurb||'',samplePlaceholder:'Alex',
    personalisation:{preserveCase:true,fonts:giftFonts(p,INITIAL_GIFTS)}});
  const gifts=event.variants.filter(p=>p.name.trim()).map(toGift);
  const gift=gifts.find(p=>p.id===productId)??gifts[0]??toGift({id:'unconfigured',name:'Event gift',total:0,colour:'#343B3A'});
  const [previewSelection,setPreviewSelection]=useState(null);
  const selectProduct=id=>{
    setPreviewSelection(id);
    if(id!==gift.id){
      setPersonalisation('Alex');
      setData(prev=>({...prev,customDetails:Object.fromEntries(detailFields.map(f=>[f.id,prev.customDetails?.[f.id]??'']))}));
    }
    onProductChange?.(id);
  };

  const [data,setData]=useState({name:'Alex Tan',company:'Sample Company',email:'alex@example.invalid',phone:'+6590000000'});
  const [personalisation,setPersonalisation]=useState('Alex');
  const [chosenFont,setFontId]=useState(null);
  const fontId=gift.personalisation.fonts.find(f=>f.id===chosenFont)?.id??gift.personalisation.fonts[0].id;
  const {name:eventName,dateLabel}=eventVisuals(event);
  const variables=guestVariables(theme);
  const common={mobile,gift,data,fontId,personalisation};
  const screens=[
    <WelcomeScreen mobile={mobile} eventName={eventName} lineCopy="Personalise your event gift, then collect it at the booth." onStart={()=>onStep(1)}/>,
    <DetailsScreen {...common} coreDetails={coreDetails} detailFields={detailFields} setData={setData} onNext={()=>onStep(2)} onBack={()=>onStep(0)}/>,
    <GiftPickerScreen {...common} gifts={gifts} selected={previewSelection===gift.id?gift.id:null} setSelected={selectProduct} showInventory={readGuestTweaks().showInventory} inventoryError={gifts.length?'':'Add a product in Event setup to preview this page.'} onNext={()=>onStep(3)} onBack={()=>onStep(1)}/>,
    <PersonaliseScreen {...common} setData={setData} detailFields={detailFields} studioReview={studioReview} setPersonalisation={setPersonalisation} setFontId={setFontId} onNext={()=>onStep(4)} onBack={()=>onStep(2)}/>,
    <TicketScreen {...common} ticket="SAMPLE-EV-024" onCollect={()=>onStep(5)}/>,
    <DoneScreen {...common} onRestart={()=>onStep(0)}/>,
  ];
  return <GuestPreviewContext.Provider value={{photo,dateLabel,customHeader:!!renderDesign,copy,onCopy,selectedCopy,selectedSection,onCopyBox,copyStyles,sections,sectionOrder,onSection,onGift}}>
    <div className={'ts-guest-stage'+(mobile?'':' ts-guest-desktop')} style={{...variables,background:theme.frame}} onClickCapture={e=>{if(e.target.closest('a'))e.preventDefault()}}>
      <div className="ts-guest-frame" style={{backgroundColor:backgroundOverride??theme.background,color:theme.text,...wallpaperStyle(wallpaper)}} data-preview-screen={step}
        onClick={onBackdrop?e=>{
          if(e.defaultPrevented||e.target.closest('button,a,input,textarea,select,label,[contenteditable],[data-site-copy],[data-guest-section],.ts-layer,.ts-edit-stage'))return;
          if(e.target===e.currentTarget||!e.target.textContent.trim()||Array.from(e.target.childNodes).every(n=>n.nodeType!==3||!n.textContent.trim()))onBackdrop();
        }:undefined}>
        <GuestLayout step={step} screen={screens[step]} start={()=>onStep(1)} designHasAction={designHasAction}
          renderDesign={renderDesign} renderStart={()=><Btn onClick={()=>onStep(1)}><GuestCopy slot="start">Start →</GuestCopy></Btn>}
          pips={step>=1&&step<=3?<div style={{paddingBottom:mobile?16:24,flexShrink:0}}><ProgressPips step={step} total={4}/></div>:<div style={{height:16,flexShrink:0}}/>}/>
      </div>
    </div>
  </GuestPreviewContext.Provider>;
}
