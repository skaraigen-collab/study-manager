import {derive,decrypt,unbase64} from './crypto.js';
import {blank,validate,mergeInitial,assertRevision,newId,safeURL,aliases,homeGroups,periods,cloud,encodeCloud,migrationPlan} from './model.js?v=2';
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
function btn(text,fn,cls=''){const e=el('button',text,cls);e.type='button';e.onclick=fn;return e}
function link(text,url){const u=safeURL(url);if(!u)return el('span',url?'URL未確認':'未登録','muted');let a=el('a',text);a.href=u;a.target='_blank';a.rel='noopener noreferrer';return a}
function put(target,...children){target.replaceChildren(...children)}
const fieldsApp=[['name','アプリ名'],['category','教科'],['url','公開URL'],['repo','コード（GitHub）'],['questions','出題ロジック','textarea'],['review','復習ロジック','textarea'],['promotion','進級・クリアロジック','textarea'],['speed','速度基準','textarea'],['rationale','参考教材・設計根拠（確認状況も記載）','textarea'],['source','実装の根拠URL']];
const fieldsChild=[['name','名前'],['memo','プロフィール・メモ','textarea']];
const prec=['不明','確定','概算','期間'];
const fieldsRecord=[['appId','アプリ','app'],['start','開始日（例：2026-12-14）'],['startPrecision','開始日の確度','precision'],['end','終了日'],['endPrecision','終了日の確度','precision'],['age','取り組み時の年齢（例：6歳）'],['achievement','到達記録','textarea'],['achievementDate','到達日・期間'],['achievementPrecision','到達日の確度','precision'],['memo','学習メモ','textarea']];
const fieldsHist=[['date','変更日'],['note','変更内容','textarea'],['source','根拠URL']];
let initial, sdk,auth,db,user=null,data=null,revision=0,dirty=false,busy=false,appId='',childId='',view='apps',opEpoch=0,editCallback,deleteCallback;
const config={apiKey:"AIzaSyClX1vzLw0IwXLQdPqXutwUf2LRWK9khyU",authDomain:"learning-games-52903.firebaseapp.com",projectId:"learning-games-52903",storageBucket:"learning-games-52903.firebasestorage.app",messagingSenderId:"549307980261",appId:"1:549307980261:web:ce91736f108649539df70c"};
function ref(){return sdk.doc(db,'users',user.uid,'apps','study-manager')}
function status(t){$('status').textContent=t;$('syncStatus').textContent=t}
function setBusy(b){busy=b;for(const id of ['save','reload','import','export','addApp','addChild'])$(id).disabled=b}
function changed(){dirty=true;status('未保存の変更があります。同期保存を押してください。');render()}
function gate(){
 data=null;dirty=false;revision=0;view='apps';appId='';childId='';$('workspace').hidden=true;$('gate').hidden=false;$('editor').close();$('account').replaceChildren();const controls=$('gateControls');
 if(!user){put(controls,btn('Google でログイン',async()=>{try{await sdk.signInWithPopup(auth,new sdk.GoogleAuthProvider())}catch(e){status('ログインできませんでした：'+e.message)}},'primary'));return}
 put($('account'),el('span','Google ログイン済み','muted'),btn('ログアウト',logout));
 put(controls,el('p','記録を取得しています…'));openCloud();
}
async function logout(){if(busy)return;if(dirty&&!confirm('未保存の変更を破棄してログアウトしますか？'))return;await sdk.signOut(auth)}
function payload(snap){return cloud(snap.exists()?snap.data():null)}
function display(d,rev,isNew=false){data=d;revision=rev;dirty=isNew;$('gate').hidden=true;$('workspace').hidden=false;status(isNew?'初回設定です。必要に応じて記録を取り込んでください。':'最新記録を取得しました。');render()}
async function openCloud(){
 const epoch=opEpoch;try{
 const p=payload(await sdk.getDocFromServer(ref()));if(epoch!==opEpoch)return;
 if(!p){display(aliases(blank(initial)),0,true);return}
 if(p.kind==='plain'){display(aliases(p.data),p.rev);return}
 migrationGate(p);
 }catch(e){if(epoch===opEpoch){status('取得できませんでした：'+e.message);put($('gateControls'),btn('再試行',openCloud),btn('ログアウト',logout))}}
}
function migrationGate(p){
 const pass=el('input');pass.type='password';pass.autocomplete='current-password';pass.setAttribute('aria-label','旧パスフレーズ');
 const label=el('label','旧パスフレーズ（今回のみ）');label.append(pass);
 const go=btn('記録を移行する',async()=>{
 const epoch=opEpoch;go.disabled=true;pass.disabled=true;const old=pass.value;pass.value='';
 try{
 const d=aliases(validate(await decrypt(p.box,await derive(old,unbase64(p.box.salt)))));if(epoch!==opEpoch)return;
 const target=ref(),backupRef=sdk.doc(db,'users',user.uid,'apps','study-manager-legacy-backup');
 const next=await sdk.runTransaction(db,async tx=>{
 const current=payload(await tx.get(target)),backup=await tx.get(backupRef);
 if(epoch!==opEpoch)throw Error('アカウントが変更されました');
 const plan=migrationPlan(current,p,backup.exists()?backup.data():null,d);
 if(plan.backup)tx.set(backupRef,{...plan.backup,createdAt:sdk.serverTimestamp()});
 tx.set(target,{...plan.main,updatedAt:sdk.serverTimestamp()});return plan.main.rev;
 });
 if(epoch!==opEpoch)return;display(d,next);status('記録を移行しました。旧暗号化データも本人限定の場所に保存しました。');
 }catch(e){if(epoch===opEpoch)status(e.message==='sync-conflict'?'別端末で更新されました。再取得してください。':'移行できませんでした。元の記録は変更されていません。旧パスフレーズを確認してください。')}
 finally{go.disabled=false;pass.disabled=false}
 },'primary');
 put($('gateControls'),el('p','既存の暗号化記録を安全に移行します。この操作は初回のみです。今後は Google ログインだけで利用できます。'),label,go,btn('再取得',openCloud),btn('ログアウト',logout));status('');
}
async function save(){
 if(busy||!data)return;setBusy(true);const epoch=opEpoch,expected=revision,target=ref(),snapshot=validate(data);try{
 const encoded=encodeCloud(snapshot);const next=await sdk.runTransaction(db,async tx=>{const current=payload(await tx.get(target));assertRevision(current?.rev||0,expected);if(current?.kind==='legacy')throw Error('移行が必要です');if(epoch!==opEpoch)throw Error('アカウントが変更されました');tx.set(target,{rev:expected+1,payload:encoded,updatedAt:sdk.serverTimestamp()});return expected+1});
 if(epoch!==opEpoch)return;revision=next;dirty=JSON.stringify(data)!==JSON.stringify(snapshot);status(dirty?'保存中に変更されました。もう一度同期保存してください。':'同期保存しました。');
 }catch(e){if(epoch===opEpoch)status(e.message==='sync-conflict'?'別端末で更新されています。バックアップを保存し、最新を取得して変更を確認してください。':'同期保存できませんでした：'+e.message)}finally{setBusy(false)}
}
async function reload(){if(busy||!data)return;if(dirty&&!confirm('未保存変更が失われます。先にバックアップを保存することを推奨します。最新を取得しますか？'))return;setBusy(true);let epoch=opEpoch;try{let p=payload(await sdk.getDocFromServer(ref()));if(epoch!==opEpoch)return;if(!p||p.kind!=='plain')throw Error('最新の台帳を取得できません。');revision=p.rev;data=aliases(p.data);dirty=false;status('最新記録を取得しました。');render()}catch(e){if(epoch===opEpoch)status('取得できませんでした：'+e.message)}finally{setBusy(false)}}
function download(name,obj){const u=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));let a=el('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function backup(){if(!data||busy)return;download('study-manager-private-backup.json',{type:'private-backup',data:validate(data)});status('バックアップを作成しました（暗号化なし・取り扱い注意）。')}
async function importFile(file){if(!file||!data||busy)return;setBusy(true);let epoch=opEpoch;try{let v=JSON.parse(await file.text()),next;if(v.type==='initial-records'){next=mergeInitial(data,v)}else if(v.type==='encrypted-backup'||v.type==='private-backup'){if(v.type==='encrypted-backup'){const pass=prompt('旧バックアップのパスフレーズを入力してください。');if(!pass)return;next=validate(await decrypt(v.box,await derive(pass,unbase64(v.box.salt))))}else next=validate(v.data);if(!confirm('バックアップで現在の台帳を置き換えますか？ 先に現在のバックアップを保存してください。'))return}else throw Error('未対応のファイル形式です。');if(epoch!==opEpoch)return;data=aliases(next);changed()}catch(e){if(epoch===opEpoch)status('取り込みできませんでした：'+e.message)}finally{$('file').value='';setBusy(false)}}
function edit(title,fields,values,onSave,onDelete){
if(busy)return;const root=$('fields');root.replaceChildren();$('editTitle').textContent=title;editCallback=onSave;deleteCallback=onDelete;$('remove').hidden=!onDelete;
for(const [name,label,type] of fields){let l=el('label',label),input;
if(type==='precision'||type==='app'){input=el('select');const options=type==='precision'?prec.map(v=>({id:v,name:v})):data.apps;for(const opt of options){let o=el('option',opt.name);o.value=opt.id;input.append(o)}}else{input=el(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type='text'}
input.name=name;input.value=values[name]|| (type==='precision'?'不明':type==='app'?(data.apps[0]?.id||''):'');input.required=['name','note','appId'].includes(name);l.append(input);root.append(l)}
$('editor').showModal()
}
function section(label,value){let s=el('section',undefined,'section');s.append(el('h3',label),el('p',value||'未登録'));return s}
function navigate(v){view=v;render();window.scrollTo(0,0)}
function card(a){
 const c=el('article',undefined,'compact-card'),actions=el('div',undefined,'card-actions');
 actions.append(btn('詳細',()=>{appId=a.id;navigate('detail')}),link('URL',a.url));
 c.append(el('h3',a.name),...['T','Y'].map(x=>el('p',x+' '+periods(data,a.id,x),'period')),actions);return c;
}
function renderApps(){
 const groups=homeGroups(data.apps);put($('appList'),...groups.slice(0,2).map(g=>{let col=el('section',undefined,'subject-column');col.append(el('h2',g.name,'subject-title'),...g.apps.map(card));return col}));
 const other=$('otherApps');other.hidden=!groups[2].apps.length;let grid=el('div',undefined,'other-grid');grid.append(...groups[2].apps.map(card));put(other,el('h2','その他','subject-title'),grid);
}
function renderDetail(){
 const a=data.apps.find(a=>a.id===appId),d=$('detail');if(!a){put(d,el('p','アプリがありません。'));return}
let top=el('div',undefined,'titlebar'),heading=el('div');heading.append(el('span',a.category,'badge'),el('h1',a.name));top.append(heading,btn('仕様を編集',()=>edit('アプリ仕様',fieldsApp,a,v=>{Object.assign(a,v);changed()},()=>{if(data.records.some(r=>r.appId===a.id))throw Error('学習記録があるアプリは削除できません。');data.apps=data.apps.filter(x=>x!==a);changed()})));
let links=el('div',undefined,'links');links.append(link('アプリを開く ↗',a.url),link('GitHub コード ↗',a.repo),link('確認時点のソース ↗',a.source));let hist=el('section',undefined,'section'),hd=el('div',undefined,'sidehead');hd.append(el('h3','仕様変更履歴'),btn('＋ 変更履歴',()=>edit('変更履歴',fieldsHist,{date:new Date().toLocaleDateString('sv-SE')},v=>{a.history.unshift(v);changed()})));hist.append(hd);
for(const h of a.history){let row=el('div',undefined,'history-row'),bar=el('div',undefined,'sidehead');bar.append(el('strong',h.date||'日付不明'),btn('編集',()=>edit('変更履歴',fieldsHist,h,v=>{Object.assign(h,v);changed()},()=>{a.history=a.history.filter(x=>x!==h);changed()})));row.append(bar,el('p',h.note),link('変更の根拠',h.source));hist.append(row)}
const records=el('section',undefined,'section');records.append(el('h3','取り組み記録'));
 for(const c of data.children){let bar=el('div',undefined,'sidehead');bar.append(el('strong',c.name),btn('＋ 記録',()=>edit('取り組み記録',fieldsRecord,{appId:a.id},v=>{data.records.push({id:newId(),childId:c.id,...v});changed()})));records.append(bar);for(const r of data.records.filter(r=>r.childId===c.id&&r.appId===a.id))records.append(recordRow(r,a.name))}
 if(!data.children.length)records.append(btn('子ども登録',()=>navigate('records')));
 put(d,top,links,records,...fieldsApp.slice(4,9).map(([k,label])=>section(label,a[k])),hist)
}
function dateText(v,p){return v?(p&&p!=='確定'?'（'+p+'）':'')+v:'未登録'}
function renderRecords(){const tabs=$('children'),root=$('records');if(!data.children.some(c=>c.id===childId))childId=data.children[0]?.id||'';put(tabs,...data.children.map(c=>btn(c.name,()=>{childId=c.id;renderRecords()},c.id===childId?'active':'')));let c=data.children.find(c=>c.id===childId);if(!c){put(root,el('p','子どもを登録するか、初期記録ファイルを取り込んでください。'));return}
let h=el('div',undefined,'sidehead');h.append(el('h3',c.name),btn('プロフィール編集',()=>edit('子どもプロフィール',fieldsChild,c,v=>{Object.assign(c,v);changed()},()=>{if(data.records.some(r=>r.childId===c.id))throw Error('学習記録がある子どもは削除できません。');data.children=data.children.filter(x=>x!==c);changed()})),btn('＋ 取り組み記録',()=>{if(!data.apps.length){status('先にアプリを登録してください。');return}edit('取り組み記録',fieldsRecord,{},v=>{data.records.push({id:newId(),childId:c.id,...v});changed()})}));put(root,h,el('p',c.memo,'muted'));
for(const r of data.records.filter(r=>r.childId===c.id)){const a=data.apps.find(a=>a.id===r.appId);root.append(recordRow(r,a?.name||'アプリ不明'))}if(!data.records.some(r=>r.childId===c.id))root.append(el('p','まだ取り組み記録がありません。','muted'))}
function recordRow(r,name){let row=el('div',undefined,'record'),content=el('div');content.append(el('strong',name),el('p','開始 '+dateText(r.start,r.startPrecision)+'　終了 '+dateText(r.end,r.endPrecision),'meta'),el('p','年齢：'+(r.age||'未登録')+'　到達日：'+dateText(r.achievementDate,r.achievementPrecision),'meta'),el('p',r.achievement||'到達記録未登録'),el('p',r.memo||'','muted'));row.append(content,btn('編集',()=>edit('取り組み記録',fieldsRecord,r,v=>{Object.assign(r,v);changed()},()=>{data.records=data.records.filter(x=>x!==r);changed()})));return row}
function render(){if(!data)return;$('appsView').hidden=view!=='apps';$('detailView').hidden=view!=='detail';$('recordsView').hidden=view!=='records';if(view==='apps')renderApps();if(view==='detail')renderDetail();if(view==='records')renderRecords()}
$('back').onclick=$('backRecords').onclick=()=>navigate('apps');$('showRecords').onclick=()=>navigate('records');
$('save').onclick=save;$('reload').onclick=reload;$('export').onclick=backup;$('import').onclick=()=>$('file').click();$('file').onchange=e=>importFile(e.target.files[0]);$('cancel').onclick=()=>$('editor').close();
$('editForm').onsubmit=e=>{e.preventDefault();try{editCallback(Object.fromEntries(new FormData(e.target)));$('editor').close()}catch(e){status(e.message)}};
$('remove').onclick=()=>{if(confirm('この項目を削除しますか？（同期保存するまでクラウドには反映されません）'))try{deleteCallback();$('editor').close()}catch(e){alert(e.message)}};
$('addApp').onclick=()=>edit('アプリ追加',fieldsApp,{},v=>{let id=newId();data.apps.push({id,...v,history:[]});appId=id;view='detail';changed()});
$('addChild').onclick=()=>edit('子ども登録',fieldsChild,{},v=>{let id=newId();data.children.push({id,...v});childId=id;changed()});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
try{initial=await fetch('./apps.json?v=2').then(r=>{if(!r.ok)throw Error('仕様一覧を読み込めません');return r.json()});validate(blank(initial));const base='https://www.gstatic.com/firebasejs/12.11.0/';const [a,b,c]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);sdk={...b,...c};const app=a.initializeApp(config,'study-manager');auth=b.getAuth(app);db=c.getFirestore(app);await b.setPersistence(auth,b.browserLocalPersistence);b.onAuthStateChanged(auth,u=>{opEpoch++;user=u;gate();status(u?'記録を取得しています…':'Google ログインが必要です。')},e=>status('認証の初期化に失敗：'+e.message))}catch(e){status('初期化できませんでした：'+e.message)}
