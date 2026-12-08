import React from 'react';
import {createRoot} from 'react-dom/client';
import TemplateStudio from './template-studio';
import photo from '../images/nuvei-adaptor-studio.png';
createRoot(document.getElementById('root')).render(<TemplateStudio photo={photo}/>);
