const test=require('node:test');
const assert=require('node:assert/strict');
const {exportStamp,watchExport}=require('../firebase-functions/watch-export');
function documentFeed(){
  let notify,fail,subscriptions=0;
  return {onSnapshot(next,error){notify=next;fail=error;subscriptions++;return ()=>{subscriptions--;}},
    publish:head=>notify({data:()=>head}),disconnect:()=>fail(Error('disconnected')),count:()=>subscriptions};
}
test('an active export watch detects the next committed order without a timer tick', async()=>{
  const feed=documentFeed(),head={revision:'event',orderSequence:1};
  const result=watchExport(feed,exportStamp(head));
  feed.publish(head);
  feed.publish({...head,orderSequence:2});
  assert.deepEqual(await result,{current:false});assert.equal(feed.count(),0);
});
test('a reconnect detects an order already committed; listener failures fail closed',async()=>{
  const feed=documentFeed(),stamp=exportStamp({revision:'one'});
  const result=watchExport(feed,stamp);feed.publish({revision:'two'});
  assert.deepEqual(await result,{current:false});
  const failed=watchExport(feed,stamp);feed.disconnect();
  await assert.rejects(failed,/disconnected/);assert.equal(feed.count(),0);
});
test('an idle listener renews after a confirmed snapshot and rejects a silent connection',async()=>{
  const feed=documentFeed(),stamp=exportStamp({});
  const result=watchExport(feed,stamp,15);feed.publish({});
  assert.deepEqual(await result,{current:true});assert.equal(feed.count(),0);
  await assert.rejects(watchExport(feed,stamp,15),/unavailable/);assert.equal(feed.count(),0);
});
