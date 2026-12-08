import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import model from '../src/template-model.js';

const [input,output]=process.argv.slice(2);
if(!input||!output||resolve(input)===resolve(output)){
  console.error('Usage: node scripts/prepare-site-template.mjs event-template.json src/published-site.json');
  process.exit(1);
}
const raw=await readFile(input,'utf8');
if(Buffer.byteLength(raw)>8*1024*1024)throw Error('Template exceeds 8 MB.');
const draft=model.cleanDraft(JSON.parse(raw));
const core=['welcome','details','gift','personalise','ticket','done'];
const extras=draft.pages.filter(p=>!core.includes(p.id));
const outputDoc={version:2,guestTheme:draft.guestTheme,wallpaper:draft.wallpaper,
  event:{name:draft.event.name,start:draft.event.start,end:draft.event.end},
  pages:draft.pages.filter(p=>core.includes(p.id))};
if(!outputDoc.pages.length)throw Error('The template needs at least one existing guest screen.');
const serial=JSON.stringify(outputDoc,null,2)+'\n';
await writeFile(output,serial);
console.log('Saved the local guest-site snapshot. No deployment was performed.');
if(extras.length)console.log(extras.length+' extra design page(s) are preview-only; the required guest flow is unchanged.');
