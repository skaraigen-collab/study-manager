import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {blank,validate,mergeInitial,assertRevision,safeURL} from './model.js';
import {derive,encrypt,decrypt,unbase64} from './crypto.js';
const apps=JSON.parse(readFileSync(new URL('./apps.json',import.meta.url),'utf8'));
test('eight source apps, public URLs and source history',()=>{const d=validate(blank(apps));assert.equal(d.apps.length,8);assert.ok(d.apps.every(a=>safeURL(a.source)&&safeURL(a.url)&&a.history.length));assert.equal(d.children.length,0);assert.equal(d.records.length,0)});
const seed={version:1,type:'initial-records',children:[{id:'sample',name:'テスト',memo:''}],records:[{id:'r1',childId:'sample',appId:'hikizan-boss',start:'2026-01-01頃',startPrecision:'概算',end:'',endPrecision:'不明',age:'',achievement:'',achievementDate:'',achievementPrecision:'不明',memo:''}]};
test('initial import preserves date precision and is idempotent',()=>{let d=mergeInitial(blank(apps),seed);assert.equal(d.records[0].startPrecision,'概算');assert.deepEqual(mergeInitial(d,seed),d)});
test('orphan rejected',()=>{assert.throws(()=>mergeInitial(blank(apps),{...seed,records:[{...seed.records[0],appId:'unknown'}]}))});
test('unsafe links rejected',()=>{assert.equal(safeURL('javascript:alert(1)'),'');assert.equal(safeURL('http://example.com'),'')});
test('concurrent revision protection',()=>{assert.doesNotThrow(()=>assertRevision(2,2));assert.throws(()=>assertRevision(3,2),/sync-conflict/)});
test('encryption roundtrip, different nonces, wrong password rejection, no plaintext',async()=>{let salt=crypto.getRandomValues(new Uint8Array(16)),k=await derive('correct-long-passphrase',salt),data=mergeInitial(blank(apps),seed);let box=await encrypt(data,k,salt),box2=await encrypt(data,k,salt);assert.notEqual(box.iv,box2.iv);assert.ok(!JSON.stringify(box).includes('テスト'));const other=await derive('wrong-long-passphrase',unbase64(box.salt));await assert.rejects(decrypt(box,other));assert.deepEqual(await decrypt(box,k),data)});
import {aliases,homeGroups,periods,cloud,encodeCloud,migrationPlan} from './model.js';
test('fixed home ordering and remaining apps preserved',()=>{
 const g=homeGroups([...apps].reverse());
 assert.deepEqual(g[0].apps.map(a=>a.name),['スラスラアイドル','スラスラスター']);
 assert.deepEqual(g[1].apps.map(a=>a.name),['足し算ヒーロー','足し算ボス','引き算侍','引き算ボス','足し算マッチョ']);
 assert.equal(g[2].apps.length,1);assert.equal(g.flatMap(g=>g.apps).length,apps.length);
});
test('aliases preserve every ID, date, memo and record',()=>{
 const d=mergeInitial(blank(apps),{...seed,children:[{id:'child-1',name:'old-profile-1',memo:'retained'},{id:'child-2',name:'old-profile-2',memo:''}],records:[{...seed.records[0],childId:'child-1'}]});
 const next=aliases(d);assert.deepEqual(next.children.map(c=>c.name),['T','Y']);assert.deepEqual(next.records,d.records);assert.equal(next.children[0].memo,'retained');
 assert.equal(periods(next,'hikizan-boss','T'),'26/1/1頃〜');assert.equal(periods(next,'hikizan-boss','Y'),'—');
 next.records[0].start='';next.records[0].achievementDate='2026-12-14〜20頃';next.records[0].achievementPrecision='期間';assert.equal(periods(next,'hikizan-boss','T'),'達成 26/12/14〜20頃');
});
test('legacy migration preserves original cipher and all records, rejects concurrent updates and incompatible backup',async()=>{
 const d=mergeInitial(blank(apps),seed),salt=crypto.getRandomValues(new Uint8Array(16)),k=await derive('test-legacy-passphrase',salt),box=await encrypt(d,k,salt),raw={rev:7,payload:JSON.stringify(box)};
 const p=cloud(raw),decoded=aliases(await decrypt(p.box,k)),plan=migrationPlan(p,p,null,decoded);
 assert.deepEqual(plan.backup,raw);assert.equal(plan.main.rev,8);assert.deepEqual(cloud(plan.main).data,decoded);
 assert.equal(migrationPlan(p,p,raw,decoded).backup,null);
 assert.throws(()=>migrationPlan({...p,rev:8},p,null,decoded),/sync-conflict/);
 assert.throws(()=>migrationPlan(p,p,{...raw,payload:'different'},decoded));
 assert.throws(()=>migrationPlan(cloud(plan.main),p,null,decoded),/sync-conflict/);
 assert.throws(()=>cloud({rev:2,payload:'{}'}));
 assert.deepEqual(cloud({rev:1,payload:encodeCloud(decoded)}).data.records,d.records);
});
