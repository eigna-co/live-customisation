import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import setup from '../firebase-functions/airtable-template-setup.js';
const [draftPath,configPath,outPath,flag]=process.argv.slice(2);
if(!draftPath||!configPath||!outPath||(flag&&flag!=='--apply')||
  [draftPath,configPath,'firebase-functions/event-config.json'].some(x=>resolve(x)===resolve(outPath)))
  throw Error('Usage: node scripts/sync-staging-airtable.mjs template.json staging-event.json reviewed-staging.json [--apply]');
const draft=JSON.parse(await readFile(draftPath,'utf8'));
const config=JSON.parse(await readFile(configPath,'utf8'));
if(draft.version!==2||!Array.isArray(draft.pages)||!Array.isArray(config.products))throw Error('Expected an Event Studio template and staging event configuration.');
const apply=flag==='--apply';
if(apply){
  try{await readFile(outPath);throw Error('The output file already exists. Choose a new file.');}
  catch(error){if(error.code!=='ENOENT')throw error;}
}
const result=await setup.setupAirtableTemplate({draft:{...draft,detailFields:config.detailFields??[],coreDetails:config.coreDetails??{}},config,baseId:process.env.STAGING_AIRTABLE_BASE,tableId:process.env.STAGING_AIRTABLE_TABLE,
  token:process.env.STAGING_AIRTABLE_TOKEN,apply});
console.log(JSON.stringify({columns:result.plan.map(f=>({question:f.label,column:f.airtableColumn,action:f.action})),gift:result.gift,applied:apply},null,2));
if(apply){
  await writeFile(outPath,JSON.stringify({...config,products:result.products,coreDetails:result.coreDetails,detailFields:result.detailFields,airtableTarget:result.airtableTarget},null,2)+'\n',{flag:'wx'});
  console.log('Saved staging configuration. No guest orders or catalogue choices were sent.');
}else console.log('Plan only. No writes. Re-run with --apply only after confirming the staging target and plan.');
