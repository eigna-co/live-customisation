import React from 'react';

const paths={
  Undo:'M8 4 3 9l5 5 M4 9h9a7 7 0 0 1 7 7v3',
  Redo:'m16 4 5 5-5 5 M20 9h-9a7 7 0 0 0-7 7v3',
  'Add text':'M4 7V4h16v3 M12 4v16 M8 20h8',
  'Add image':'M3 3h18v18H3z M3 17l6-6 4 4 3-3 5 5 M16 7h.01'
};
export default function IconButton({label,...props}){
  return <button type="button" className="ts-icon-button" title={label} aria-label={label} {...props}>
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[label]}/></svg>
  </button>;
}
