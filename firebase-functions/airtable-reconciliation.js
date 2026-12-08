const { syncOrder } = require('./airtable-mirror');
const event = require('./event-config.json');
// Recover only unverified/missed work. Never creates gift orders or sends SMS.
async function reconcileOrders({ db, now = Date.now, sync = syncOrder }) {
  const snapshot = await db.collection(`events/${event.id}/orders`).get();
  let processed = 0;
  for (const item of snapshot.docs) {
    if (processed >= 10) break;
    const ref = db.doc(`events/${event.id}/orders/${item.id}`);
    const claimed = await db.runTransaction(async tx => {
      const current = await tx.get(ref);
      if (!current.exists) return false;
      const order = current.data(), at = now();
      if (order.mirrorState === 'Synced' && order.mirrorVerifiedVersion === order.version) return false;
      if (order.mirrorState === 'Processing' && at - (order.mirrorStartedAt || at) < 120000) return false;
      if (at - (order.createdAt || at) < 120000 || at - (order.mirrorRecoveryAt || 0) < 300000 || (order.mirrorRecoveryAttempts || 0) >= 3) return false;
      // Existing uncertain-create marker is preserved: syncOrder will look up,
      // never blindly repeat an ambiguous POST.
      tx.update(ref, { mirrorState: 'Pending', mirrorRecoveryAt: at, mirrorRecoveryAttempts: (order.mirrorRecoveryAttempts || 0) + 1 });
      return true;
    });
    if (claimed) { processed++; await sync({ db, orderRef: ref }); }
  }
  return { processed };
}
module.exports = { reconcileOrders };
