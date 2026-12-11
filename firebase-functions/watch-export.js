const exportStamp = head => JSON.stringify([head?.revision ?? '', head?.orderSequence ?? 0]);

// Bound each request so an abandoned dashboard never leaves a permanent listener.
async function watchExport(head, stamp, timeoutMs = 15000) {
  let unsubscribe, timer;
  try {
    return await new Promise((resolve, reject) => {
      let received = false;
      timer = setTimeout(() => received ? resolve({current:true}) : reject(Error('Event listener unavailable')), timeoutMs);
      unsubscribe = head.onSnapshot(snapshot => {
        if (snapshot.metadata?.fromCache) return;
        received = true;
        if (exportStamp(snapshot.data()) !== stamp) resolve({current:false});
      }, reject);
    });
  } finally {
    clearTimeout(timer);
    unsubscribe?.();
  }
}
module.exports = {exportStamp, watchExport};
