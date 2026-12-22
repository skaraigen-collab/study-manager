const str=x=>typeof x==='string';
export const newId=()=>crypto.randomUUID();
export const blank=apps=>({version:1,apps:structuredClone(apps),children:[],records:[]});
const appFields=['id','name','category','url','repo','questions','review','promotion','speed','rationale','source'];
const childFields=['id','name','memo'];
const recordFields=['id','childId','appId','start','startPrecision','end','endPrecision','age','achievement','achievementDate','achievementPrecision','memo'];
const unique=a=>new Set(a.map(x=>x.id)).size===a.length;
export function safeURL(v){try{const u=new URL(v);return u.protocol==='https:'?u.href:''}catch{return ''}}
function checkRows(arr,fields){return Array.isArray(arr)&&arr.every(x=>x&&fields.every(k=>str(x[k])))}
export function validate(d){
if(!d||d.version!==1||!checkRows(d.apps,appFields)||!d.apps.every(a=>checkRows(a.history,['date','note','source']))||!checkRows(d.children,childFields)||!checkRows(d.records,recordFields)||![d.apps,d.children,d.records].every(unique)||!d.records.every(r=>d.apps.some(a=>a.id===r.appId)&&d.children.some(c=>c.id===r.childId)))throw Error('記録の形式が正しくありません。');
return structuredClone(d)
}
export function mergeInitial(d,seed){
if(seed?.version!==1||seed.type!=='initial-records'||!checkRows(seed.children,childFields)||!checkRows(seed.records,recordFields))throw Error('初期記録の形式が正しくありません。');
const next=structuredClone(d);for(const c of seed.children)if(!next.children.some(x=>x.id===c.id))next.children.push(c);for(const r of seed.records)if(!next.records.some(x=>x.id===r.id))next.records.push(r);return validate(next)
}
export function assertRevision(actual,expected){if(actual!==expected)throw Error('sync-conflict')}

// Preserve IDs and every record; only the requested display labels change.
export const groups=[{name:'国語',ids:['surasura-idol','surasura-star']},{name:'算数',ids:['tashizan-master','tashizan-boss','hikizan-zamurai','hikizan-boss','tashizan-maccho']}];
export function aliases(input){
 const d=validate(input);
 for(const c of d.children){if(c.id==='child-1')c.name='T';if(c.id==='child-2')c.name='Y'}
 for(const a of d.apps)if(a.id==='tashizan-master')a.name='足し算ヒーロー';
 return d;
}
export function homeGroups(apps){const ids=groups.flatMap(g=>g.ids);return [...groups.map(g=>({name:g.name,apps:g.ids.map(id=>apps.find(a=>a.id===id)).filter(Boolean)})),{name:'その他',apps:apps.filter(a=>!ids.includes(a.id))}]}
function short(v,p){if(!v)return '';let s=v.replace(/^(\d{4})-0?(\d{1,2})-0?(\d{1,2})/,(_,y,m,d)=>y.slice(2)+'/'+m+'/'+d);return p==='概算'&&!s.includes('頃')?s+'頃':s}
export function periods(d,app,alias){
 const c=d.children.find(c=>c.id===(alias==='T'?'child-1':'child-2'))||d.children.find(c=>c.name===alias);
 if(!c)return '—';
 const rr=d.records.filter(r=>r.childId===c.id&&r.appId===app);
 if(!rr.length)return '—';
 const parts=rr.map(r=>{let s=short(r.start,r.startPrecision),e=short(r.end,r.endPrecision);return s||e?(s||'')+'〜'+(e||''):r.achievementDate?'達成 '+short(r.achievementDate,r.achievementPrecision):'期間不明'});
 return parts[0]+(parts.length>1?' 他'+(parts.length-1)+'件':'');
}
export function cloud(raw){
 if(raw==null)return null;
 if(!Number.isInteger(raw.rev)||raw.rev<1||typeof raw.payload!=='string')throw Error('クラウドデータの形式が不明です。');
 const v=JSON.parse(raw.payload);
 if(v?.format==='study-manager-v2')return {rev:raw.rev,kind:'plain',data:validate(v.data),raw:raw.payload};
 if(v?.version===1&&['salt','iv','cipher'].every(k=>typeof v[k]==='string'&&v[k]))return {rev:raw.rev,kind:'legacy',box:v,raw:raw.payload};
 throw Error('未対応のクラウド形式です。');
}
export function encodeCloud(d){
 const encoded=JSON.stringify({format:'study-manager-v2',data:validate(d)});
 if(new TextEncoder().encode(encoded).length>900000)throw Error('保存容量が上限に近いため、バックアップ後に整理してください。');
 return encoded;
}
export function migrationPlan(current,expected,backup,d){
 if(!current||current.kind!=='legacy'||current.rev!==expected.rev||current.raw!==expected.raw)throw Error('sync-conflict');
 if(backup&&(backup.rev!==current.rev||backup.payload!==current.raw))throw Error('既存の移行バックアップと一致しません。');
 return {backup:backup?null:{rev:current.rev,payload:current.raw},main:{rev:current.rev+1,payload:encodeCloud(d)}};
}
