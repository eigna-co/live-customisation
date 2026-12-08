import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './app';
import StaffScreen from './staff';

createRoot(document.getElementById('root')).render(new URLSearchParams(window.location.search).get('staff') === '1' ? <StaffScreen/> : <App/>);

// Set --app-height for accurate mobile viewport (excludes browser chrome)
function setAppHeight() {
  document.documentElement.style.setProperty('--app-height', window.innerHeight + 'px');
}
setAppHeight();
window.addEventListener('resize', setAppHeight);
window.addEventListener('orientationchange', () => setTimeout(setAppHeight, 100));

// Layout is fully CSS-driven — no scale transform needed
