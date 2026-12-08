const test=require('node:test');
const assert=require('node:assert/strict');
const {fakeDb}=require('./fake-db');
const {loadStudio,saveStudio,guestDesign}=require('../firebase-functions/live-studio');
test('studio publication survives a reload, hides private settings and detects stale saves',async()=>{
  const db=fakeDb(),root='events/test';
  const draft={version:2,pages:[{id:'welcome',copy:{heading:'Live\ncustom\nBooth'}}],event:{variants:[]},coreDetails:{private:true}};
  const fail=(status,message)=>{throw Error(status+' '+message)};
  assert.equal((await loadStudio(db,root)).draft,null);
  const first=await saveStudio(db,root,{revision:'',draft},fail);
  assert.deepEqual(await loadStudio(db,root),{...first,draft});
  assert.deepEqual(await saveStudio(db,root,{revision:'',draft},fail),first);
  assert.equal(guestDesign(draft).coreDetails,undefined);
  await assert.rejects(saveStudio(db,root,{revision:'',draft:{...draft,wallpaper:null}},fail),/409/);
});
