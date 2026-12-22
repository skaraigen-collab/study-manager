const encoder=new TextEncoder(),decoder=new TextDecoder();
export function base64(a){let result='';for(let i=0;i<a.length;i+=8192)result+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(result)}
export function unbase64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
export async function derive(pass,salt){if(pass.length<12)throw Error('パスフレーズは12文字以上にしてください。');const raw=await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
export async function encrypt(data,key,salt){const iv=crypto.getRandomValues(new Uint8Array(12));const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(data)));return {version:1,salt:base64(salt),iv:base64(iv),cipher:base64(new Uint8Array(cipher))}}
export async function decrypt(box,key){if(box.version!==1)throw Error('未対応の暗号化バージョン');return JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unbase64(box.iv)},key,unbase64(box.cipher))))}
