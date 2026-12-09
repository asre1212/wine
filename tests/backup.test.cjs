// Synthetic recovery fixtures through Wine's existing file controls. No external folder or network.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{webcrypto,createHash}=require('node:crypto');
const {JSDOM}=require('jsdom'),{IDBFactory}=require('fake-indexeddb');
const tick=()=>new Promise(r=>setTimeout(r,20));
const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const bottle=(id='synthetic-restored')=>({id,name:'Synthetic recovery bottle',category:'wine',type:'White',subtype:'Chablis',photoId:''});
const data=()=>({bottles:[bottle()],receipts:[],notes:'Synthetic recovery notes',voiceCorrections:{version:1,entries:[]},photos:[]});
const envelope=payload=>({format:'local-auto-backup',version:1,app:'cellar',savedAt:'2026-12-08T00:00:00Z',seq:1,digest:hash(payload),data:payload});
async function setup(){
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'');
 const dom=new JSDOM(html,{url:'https://example.test/wine/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;
 let writes=0,opens=0,confirmations=0;
 w.TextEncoder=TextEncoder;Object.defineProperty(w,'crypto',{value:webcrypto});w.indexedDB=new IDBFactory();
 const open=w.indexedDB.open.bind(w.indexedDB);w.indexedDB.open=(...args)=>{opens++;return open(...args);};
 const set=w.Storage.prototype.setItem;w.Storage.prototype.setItem=function(...args){writes++;return set.apply(this,args);};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 w.confirm=()=>{confirmations++;return true;};w.fetch=async()=>{throw Error('Unexpected network');};w.scrollTo=()=>{};
 w.URL.createObjectURL=()=> 'blob:synthetic';w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
 for(const file of ['inbox-core.js','auto-backup.js','app.js','voice-parser.js','voice-memory.js'])w.eval(fs.readFileSync(path.join(__dirname,'..',file),'utf8'));
 await tick();
 const $=id=>w.document.getElementById(id);
 async function recover(item){$('autoBackupBtn').click();await tick();const input=w.document.querySelector('dialog input[type=file]');const text=JSON.stringify(item);Object.defineProperty(input,'files',{configurable:true,value:[{size:text.length,text:async()=>text}]});await input.onchange();await tick();}
 async function importNative(item){Object.defineProperty($('importInput'),'files',{configurable:true,value:[new w.File([JSON.stringify(item)],'synthetic.json',{type:'application/json'})]});$('importInput').dispatchEvent(new w.Event('change',{bubbles:true}));await tick();await tick();}
 return {dom,w,$,recover,importNative,reset(){writes=opens=confirmations=0;},counts:()=>({writes,opens,confirmations})};
}
test('verified current automatic backup restores through Wine without a connected folder',async()=>{
 const c=await setup();try{const payload=data();assert.equal(payload.bottles[0].createdAt,undefined);c.reset();await c.recover(envelope(payload));
 assert.equal(c.w.CellarInboxCore.readCollection(c.w.localStorage).bottles[0].name,payload.bottles[0].name);
 assert.equal(c.w.localStorage.getItem('cellar.notes.v1'),payload.notes);assert.equal(c.counts().confirmations,1);assert.ok(c.counts().writes>0);
 assert.match(c.w.document.querySelector('dialog [role=status]').textContent,/Backup restored/);
 assert.equal(c.w.showDirectoryPicker,undefined);
 }finally{c.dom.window.close();}
});
test('incomplete or mismatched stored digests are rejected before confirmation or any local writes',async()=>{
 const c=await setup();try{c.w.localStorage.setItem('cellar.notes.v1','Existing synthetic note');
 for(const digest of [undefined,null,17,'not-a-digest','0'.repeat(64)]){c.reset();await c.recover({...envelope(data()),digest});
 assert.deepEqual(c.counts(),{writes:0,opens:0,confirmations:0});assert.equal(c.w.localStorage.getItem('cellar.notes.v1'),'Existing synthetic note');
 assert.equal(c.w.CellarInboxCore.readCollection(c.w.localStorage).bottles.length,0);
 assert.match(c.w.document.querySelector('dialog [role=status]').textContent,/verification/);
 }
 }finally{c.dom.window.close();}
});
test('native current backup and supported legacy bottle arrays still import without automatic-backup digests',async()=>{
 const c=await setup();try{
 await c.importNative({app:'cellar',version:6,bottles:[bottle('native-current')],notes:'Native synthetic notes',voiceCorrections:{version:1,entries:[]},deliveryReceipts:[]});
 assert.equal(c.w.CellarInboxCore.readCollection(c.w.localStorage).bottles.length,1);assert.equal(c.w.localStorage.getItem('cellar.notes.v1'),'Native synthetic notes');
 await c.importNative([{id:'legacy-array',name:'Synthetic legacy bottle',category:'sake',type:'Junmai'}]);
 assert.equal(c.w.CellarInboxCore.readCollection(c.w.localStorage).bottles.length,2);assert.equal(c.w.localStorage.getItem('cellar.notes.v1'),'Native synthetic notes');
 }finally{c.dom.window.close();}
});
