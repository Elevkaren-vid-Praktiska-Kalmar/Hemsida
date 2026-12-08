const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname,'..',f),'utf8');
test('no automatic example news',()=>assert.doesNotMatch(read('config/seed.js'),/Post\.(create|countDocuments)|valkommen-till-elevkaren/));
test('reset needs superadmin and confirmation',()=>{
  const code=read('routes/admin.js'); const reset=code.slice(code.indexOf("router.delete('/analytics'"),code.indexOf("router.put('/analytics/settings'"));
  assert.match(reset,/requirePermission\('analytics'\)/); assert.match(reset,/req.user.role !== 'superadmin'/); assert.match(reset,/RADERA STATISTIK/);
  for(const name of ['AnalyticsDaily','AnalyticsVisitorDay','AnalyticsRecentEvent']) assert.ok(reset.includes(name+'.deleteMany'));
});
test('browser data uses cookie and excludes hashes',()=>{
  const code=read('routes/public.js'); const route=code.slice(code.indexOf("router.post('/analytics/privacy'"),code.indexOf('// Membership details pass through'));
  assert.match(route,/req.cookies\?\.site_analytics_id/); assert.match(route,/visitorHash: \{ \$in: hashes \}/); assert.match(route,/select\('-_id type path target seconds createdAt expiresAt'\)/); assert.doesNotMatch(route,/AnalyticsDaily\.deleteMany/);
});
test('notice defaults off and respects page and cooldown',()=>{
  assert.match(read('models/Setting.js'),/noticeEnabled: \{ type: Boolean, default: false \}/);
  const code=read('js/app.js'); assert.match(code,/!S.noticeEnabled/); assert.match(code,/S.noticePages\?\.some/); assert.match(code,/Date.now\(\) - last < interval/);
});
test('analytics writes serialized even after failure',async()=>{
  const {withAnalyticsWrite}=require('../utils/analytics-write'); const order=[];
  const first=withAnalyticsWrite(async()=>{order.push(1); await Promise.resolve(); order.push(2); throw Error('test');});
  const second=withAnalyticsWrite(async()=>order.push(3)); await assert.rejects(first); await second; assert.deepEqual(order,[1,2,3]);
});
test('changed scripts parse',()=>{for(const f of ['config/seed.js','models/Setting.js','routes/admin.js','routes/public.js','js/app.js','admin/admin.js','utils/analytics-write.js']) assert.doesNotThrow(()=>new vm.Script(read(f),{filename:f}));});
