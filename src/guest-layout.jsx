import React from 'react';
import layoutStyles from './guest-layout.css';

export const SITE_IDS=['welcome','details','gift','personalise','ticket','done'];
export function guestVariables(theme){
  return {'--bg':theme.background,'--surface':theme.panel,'--surface-2':theme.surface,
    '--fg':theme.text,'--fg-dim':theme.muted,'--accent':theme.accent,'--accent-text':theme.accent,'--button-fg':theme.buttonText,
    '--line':theme.text+'2E','--error':'#A32614','--display':"'Inter Tight',system-ui,sans-serif",
    '--body':"'Inter Tight',system-ui,sans-serif",'--mono':"'JetBrains Mono',ui-monospace,monospace"};
}
export default function GuestLayout({step,screen,pips,renderDesign,start,renderStart,designHasAction}){
  return <><style>{layoutStyles}</style>
    {renderDesign?<div key={step} className="ts-guest-custom">
      {renderDesign(step===0?start:undefined)}
      {step===0&&!designHasAction?<div style={{padding:'14px 20px'}}>{renderStart()}</div>:null}
      {step>0?<div className="ts-guest-functional" aria-label="Original guest controls">{screen}</div>:null}
    </div>:<div className="ts-guest-body"><div key={step} className="screen" style={{position:'absolute',inset:0}}>{screen}</div></div>}
    {pips}
  </>;
}
