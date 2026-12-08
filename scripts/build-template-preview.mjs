import {build} from 'esbuild';
import {writeFile,mkdir} from 'node:fs/promises';
const {outputFiles}=await build({entryPoints:['src/template-preview.jsx'],bundle:true,minify:true,write:false,loader:{'.css':'text','.png':'dataurl'},define:{'process.env.NODE_ENV':'"production"'}});
const code=outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
await mkdir('template-preview',{recursive:true});
await writeFile('template-preview/Event Studio.html','<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Event Studio • Live Personalisation</title><style>body{margin:0}html{color-scheme:light}</style></head><body><div id="root"></div><script>'+code+'</script></body></html>');
