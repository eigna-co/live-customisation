// Operational config preparation for an isolated staging event; no external API calls.
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import detailModel from '../firebase-functions/detail-fields.js';
const [draftPath,eventPath,output]=process.argv.slice(2);
if(!draftPath||!eventPath||!output||[draftPath,eventPath,'firebase-functions/event-config.json'].some(x=>resolve(x)===resolve(output)))
  throw Error('Usage: node scripts/prepare-detail-fields.mjs event-template.json staging-event.json reviewed-staging-event.json (use a separate output file)');
const staged=JSON.parse(await readFile(eventPath,'utf8'));
const draft=JSON.parse(await readFile(draftPath,'utf8'));
if(draft.version!==2||!Array.isArray(draft.pages)||!Array.isArray(staged.products))throw Error('Use an exported Event Studio template and an event configuration.');
const reviewed=detailModel.approvedDetailFields(staged.detailFields);
await writeFile(output,JSON.stringify({...staged,detailFields:reviewed},null,2)+'\n',{flag:'wx'});
console.log('Wrote a reviewed staging-config candidate. Check columns and deploy only to approved staging. No Airtable changes made.');
