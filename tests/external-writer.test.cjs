// Synthetic external file handles; no real folder, permission, browser backup copies or private data.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {webcrypto}=require('node:crypto'),{JSDOM}=require('jsdom');
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
async function until(check,label){const end=Date.now()+3000;do{if(await check()===true)return;await tick();}while(Date.now()<end);assert.fail(label);}
async function setup(){
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'');
 const dom=new JSDOM(html,{url:'https://example.test/wine/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,files=new Map(),metadata=new Map(),streams=[];let mode='',heldReject,permission='granted';
 const folder={name:'Synthetic external folder',async queryPermission(){return permission;},async requestPermission(){permission='granted';return permission;},async isSameEntry(other){return other===folder;},async getFileHandle(name,options={}){
  if(!files.has(name)){if(!options.create)throw new w.DOMException('Missing synthetic file','NotFoundError');files.set(name,'');}
  return {async getFile(){const text=files.get(name);return {size:Buffer.byteLength(text),text:async()=>text};},async createWritable(){const failure=mode;mode='';const record={name,failure,aborted:false,closed:false};streams.push(record);let body='';return {
   async write(text){body=text;if(failure==='write')throw Error('Synthetic write interruption');},
   async close(){if(failure==='close')throw Error('Synthetic close interruption');if(failure==='hold'){await new Promise((_,reject)=>heldReject=reject);}files.set(name,failure==='verify'?body.slice(0,-1):body);record.closed=true;},
   async abort(){record.aborted=true;}
  };}};
 }};
 // Metadata shim stores only handle/token/enabled, as real IndexedDB stores a permission handle.
 w.indexedDB={open(name){if(name!=='journal-external-folder-v1')throw Error('Unexpected photo database in no-photo fixture');const request={};queueMicrotask(()=>{request.result={createObjectStore(){},close(){},transaction(){const tx={objectStore(){return {get:key=>({result:metadata.get(key)}),put:(value,key)=>{metadata.set(key,value);return {result:key};},delete:key=>{metadata.delete(key);return {result:undefined};}};}};queueMicrotask(()=>tx.oncomplete?.());return tx;}};request.onupgradeneeded?.();request.onsuccess?.();});return request;}};
 w.TextEncoder=TextEncoder;Object.defineProperty(w,'crypto',{value:webcrypto});w.showDirectoryPicker=async()=>folder;w.confirm=()=>true;w.fetch=async()=>{throw Error('No network in external-writer fixture');};w.scrollTo=()=>{};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const receipt={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',path:'inbox/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.json',sha:'a'.repeat(40),acceptedAt:1000};
 w.localStorage.setItem('cellar.bottles.v1',JSON.stringify({version:2,bottles:[{id:'synthetic',name:'Synthetic writer bottle',category:'wine',type:'Red'}],receipts:[receipt]}));w.localStorage.setItem('cellar.notes.v1','Original synthetic note');
 for(const file of ['inbox-core.js','auto-backup.js','app.js','voice-parser.js','voice-memory.js'])w.eval(fs.readFileSync(path.join(__dirname,'..',file),'utf8'));await tick();
 const $=id=>w.document.getElementById(id),button=text=>[...w.document.querySelectorAll('dialog button')].find(b=>b.textContent===text);
 function closeScreens(){for(const d of w.document.querySelectorAll('dialog[open]'))d.close();for(const m of [...w.document.querySelectorAll('.modal:not(.hidden)')].reverse())m.querySelector('[data-close]').click();}
 async function panel(){closeScreens();$('settingsBtn').click();$('autoBackupBtn').click();await until(()=>!!button(!metadata.has('cellar')?'Choose backup folder':metadata.get('cellar').enabled?'Pause Auto Backup':'Reconnect or resume folder'),'backup panel');}
 async function note(value){closeScreens();$('notesBtn').click();const area=$('notesArea');area.focus();area.value=value;area.blur();await tick();}
 const notesInFiles=()=>[...files.values()].map(text=>{try{return JSON.parse(text).data.notes;}catch{return 'invalid';}});
 const status=()=>w.document.querySelector('dialog [role=status]')?.textContent||'';
 await panel();button('Choose backup folder').click();await until(()=>files.size===1&&streams.some(s=>s.closed),'first external save');await note('Synthetic version A');await until(()=>notesInFiles().includes('Synthetic version A')&&files.size===2,'second distinct version');
 return {dom,w,files,metadata,streams,note,panel,button,status,notesInFiles,setMode:value=>mode=value,revoke:()=>permission='denied',release:()=>heldReject(Error('Synthetic held close interruption')),held:()=>!!heldReject};
}
test('external write/close failures retain both prior files and allow a later distinct save',async()=>{const c=await setup();try{
 const before=new Map(c.files);for(const failure of ['write','close']){c.setMode(failure);await c.note('Synthetic '+failure+' failure');await c.panel();await until(()=>c.streams.some(s=>s.failure===failure&&s.aborted),'stream aborted');assert.deepEqual(c.files,before);assert.equal(c.w.localStorage.getItem('cellar.notes.v1'),'Synthetic '+failure+' failure');}
 await c.note('Synthetic after interruption');await until(()=>c.notesInFiles().includes('Synthetic after interruption'),'queue recovered');assert.equal(c.files.size,2);assert.ok(c.notesInFiles().includes('Synthetic version A'));
 assert.deepEqual([...c.metadata.keys()],['cellar']);assert.deepEqual(Object.keys(c.metadata.get('cellar')).sort(),['enabled','handle','token']);assert.ok(!Object.keys(c.w.localStorage).some(k=>k.includes('backup')));
 }finally{c.dom.window.close();}});
test('pause prevents queued writes after an interrupted in-flight close; reconnect resumes',async()=>{const c=await setup();try{
 const before=new Map(c.files);c.setMode('hold');await c.note('Synthetic in-flight');await until(c.held,'held close');await c.note('Synthetic queued');await c.panel();c.button('Pause Auto Backup').click();await until(()=>c.metadata.get('cellar').enabled===false,'paused metadata');c.release();await until(()=>c.streams.some(s=>s.failure==='hold'&&s.aborted),'held stream aborted');await tick();assert.deepEqual(c.files,before);
 await c.panel();c.button('Reconnect or resume folder').click();await until(()=>c.notesInFiles().includes('Synthetic queued'),'resume writes latest local data');assert.equal(c.files.size,2);
 c.revoke();const safe=new Map(c.files);await c.note('Synthetic revoked permission');await tick();assert.deepEqual(c.files,safe);
 }finally{c.dom.window.close();}});
test('failed read-back retains one healthy version and manual recovery works without overwriting the damaged slot',async()=>{const c=await setup();try{
 const good=[...c.files].find(([,text])=>JSON.parse(text).data.notes==='Synthetic version A');c.setMode('verify');await c.note('Synthetic read-back failure');await c.panel();await until(()=>c.streams.some(s=>s.failure==='verify'&&s.closed),'corrupted read-back fixture');assert.equal(c.files.get(good[0]),good[1]);const before=new Map(c.files);
 const input=c.w.document.querySelector('dialog input[type=file]');Object.defineProperty(input,'files',{value:[{size:good[1].length,text:async()=>good[1]}]});await input.onchange();assert.equal(c.w.localStorage.getItem('cellar.notes.v1'),'Synthetic version A');assert.equal(c.w.CellarInboxCore.readCollection(c.w.localStorage).receipts.length,1);assert.match(c.status(),/^Backup restored\./);assert.deepEqual(c.files,before);
 }finally{c.dom.window.close();}});
