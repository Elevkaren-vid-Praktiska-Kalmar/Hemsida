const test=require('node:test'),assert=require('node:assert/strict'),t=require('../utils/totp');
test('TOTP RFC 6238 SHA1 vectors, adjacent steps and recovery codes',()=>{
 const s=t.base32(Buffer.from('12345678901234567890'));assert.equal(s,'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');assert.equal(t.codeAt(s,1),'287082');assert.equal(t.verify(s,'287082',59000),1);assert.equal(t.verify(s,'287082',150000),null);assert.equal(t.verify(s,'abc',59000),null);assert.equal(t.codeAt(s,Math.floor(1111111109/30)),'081804');
 const codes=t.recoveryCodes();assert.equal(codes.length,8);assert.equal(new Set(codes).size,8);assert.ok(codes.every(c=>t.recoveryDigest(c)===t.recoveryDigest(c.toLowerCase().replaceAll('-',''))));assert.equal(t.recoveryDigest('123456'),null);
});
test('encrypted secrets are bound to account and authenticated',()=>{const old=process.env.JWT_SECRET;process.env.JWT_SECRET='unit-test-key';try{const s=t.secret(),a=t.seal(s,'a');assert.notEqual(a,s);assert.equal(t.unseal(a,'a'),s);assert.throws(()=>t.unseal(a,'b'));assert.notEqual(t.seal(s,'a'),a);}finally{if(old===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=old;}});
