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
