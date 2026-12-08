'use strict';
// Serialize writes and administrative resets inside the single API Durable Object.
let tail = Promise.resolve();
function withAnalyticsWrite(work) {
  const result = tail.then(work);
  tail = result.catch(() => {});
  return result;
}
module.exports = { withAnalyticsWrite };
