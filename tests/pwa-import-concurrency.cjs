// Ordinary native-import interleavings with synthetic held photo-open callbacks.
// Uses the optional Playwright/CHROMIUM_PATH setup documented in README.md.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.resolve(process.env.WINE_APP_ROOT||path.join(__dirname,'..'));
const server=http.createServer((request,response)=>{
 if(new URL(request.url,'http://localhost').pathname.endsWith('/delivery-key.json')){response.statusCode=403;return response.end();}
 const target=path.resolve(root,decodeURIComponent(new URL(request.url,'http://localhost').pathname.slice(1))||'index.html');
 if(!target.startsWith(root+path.sep)){response.statusCode=403;return response.end();}
 try{response.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'})[path.extname(target)]||'application/octet-stream');response.end(fs.readFileSync(target));}catch{response.statusCode=404;response.end();}
});
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});await context.route('https://**',route=>route.abort());
 const page=await context.newPage();page.on('dialog',dialog=>dialog.accept());await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.waitForFunction(()=>document.querySelector('#appVersion').textContent!=='—',null,{polling:100});await context.setOffline(true);
 const images=await page.evaluate(()=>['red','blue'].map(color=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=2;const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,2,2);return canvas.toDataURL('image/png');}));
 const choose=(selector,value)=>page.locator(selector).setInputFiles({name:'synthetic-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
 const stored=()=>page.evaluate(()=>localStorage.getItem('cellar.bottles.v1'));
 const photo=id=>page.evaluate(id=>new Promise((resolve,reject)=>{const open=indexedDB.open('cellar.photos.v1',1);open.onsuccess=()=>{const db=open.result,request=db.transaction('photos').objectStore('photos').get(id);request.onerror=()=>reject(request.error);request.onsuccess=()=>{db.close();if(!request.result)return resolve(null);const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(request.result);};};open.onerror=()=>reject(open.error);}),id);
 const keys=()=>page.evaluate(()=>new Promise((resolve,reject)=>{const open=indexedDB.open('cellar.photos.v1',1);open.onsuccess=()=>{const db=open.result,request=db.transaction('photos').objectStore('photos').getAllKeys();request.onsuccess=()=>{db.close();resolve(request.result);};request.onerror=()=>reject(request.error);};open.onerror=()=>reject(open.error);}));


 const collection=()=>page.evaluate(()=>CellarInboxCore.readCollection(localStorage));
 async function file(value){await page.evaluate(()=>document.querySelector('#toast').textContent='');await choose('#importInput',value);}
 async function imported(){await page.waitForFunction(()=>document.querySelector('#toast').textContent.startsWith('Imported '),null,{polling:100});}
 await page.locator('#settingsBtn').click();await file({app:'cellar',version:6,bottles:[{id:'seed',name:'Synthetic seed',category:'wine',type:'Red',photo:images[0]}],notes:'Original synthetic notes',voiceCorrections:{version:1,entries:[]}});await imported();const originalSeed=(await collection()).bottles.find(b=>b.id==='seed'),originalKeys=await keys();
 await page.evaluate(()=>{window.holdPhotoOpen=false;window.heldPhotoOpens=[];const open=indexedDB.open.bind(indexedDB);indexedDB.open=function(name,...args){const request=open(name,...args);if(name==='cellar.photos.v1'&&window.holdPhotoOpen){Object.defineProperty(request,'onsuccess',{configurable:true,set(handler){request.addEventListener('success',event=>window.heldPhotoOpens.push(()=>handler.call(request,event)));}});}return request;};});
 async function hold(){await page.evaluate(()=>window.holdPhotoOpen=true);}
 async function held(){await page.waitForFunction(()=>window.heldPhotoOpens.length>0,null,{polling:100});}
 async function release(){await page.evaluate(()=>{window.holdPhotoOpen=false;for(const run of window.heldPhotoOpens.splice(0))run();});}
 const a={app:'cellar',version:6,bottles:[{id:'seed',name:'Synthetic slow replacement',category:'wine',type:'Red',photo:images[1]}],deliveryReceipts:[]};
 await hold();await file(a);await held();await file({bottles:[{id:'second',name:'Synthetic newer import',category:'sake',type:'Junmai'}]});await imported();await page.evaluate(()=>document.querySelector('#toast').textContent='');await release();
 await page.waitForFunction(()=>/Collection changed|^Imported /.test(document.querySelector('#toast').textContent),null,{polling:100});let records=await collection();assert.ok(records.bottles.some(b=>b.id==='second'));assert.equal(records.bottles.find(b=>b.id==='seed').name,'Synthetic seed');assert.equal(await photo(originalSeed.photoId),images[0]);assert.deepEqual(await keys(),originalKeys);
 await file(a);await imported();assert.equal((await collection()).bottles.length,2);assert.equal(await photo((await collection()).bottles.find(b=>b.id==='seed').photoId),images[1]);
 // A tab already stale before import must retain another tab's completed import.
 await context.setOffline(false);const other=await context.newPage();other.on('dialog',d=>d.accept());await other.goto('http://127.0.0.1:'+server.address().port+'/');await other.waitForFunction(()=>document.querySelector('#appVersion').textContent!=='—');await context.setOffline(true);
 await other.locator('#settingsBtn').click();await other.locator('#importInput').setInputFiles({name:'other-tab.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({bottles:[{id:'other-tab',name:'Synthetic other tab',category:'wine',type:'Red'}]}))});await other.waitForFunction(()=>document.querySelector('#toast').textContent.startsWith('Imported '));
 await file({bottles:[{id:'stale-tab',name:'Synthetic stale tab',category:'wine',type:'White'}]});await imported();assert.ok((await collection()).bottles.some(b=>b.id==='other-tab'));assert.ok((await collection()).bottles.some(b=>b.id==='stale-tab'));await other.close();
 const readable=await stored();await page.evaluate(()=>localStorage.setItem('cellar.bottles.v1','{unreadable'));await file({bottles:[{id:'must-not-write',name:'Synthetic refused import'}]});await page.waitForFunction(()=>document.querySelector('#toast').textContent==='That backup file is not valid');assert.equal(await stored(),'{unreadable');await page.evaluate(raw=>localStorage.setItem('cellar.bottles.v1',raw),readable);
 // User typing after confirmation is newer than a delayed backup's optional scratchpad.
 await page.evaluate(()=>{window.heldNoteTimers=[];window.pauseNoteTimers=true;const set=window.setTimeout.bind(window);window.setTimeout=(callback,delay,...args)=>{if(delay===400&&window.pauseNoteTimers){window.heldNoteTimers.push(()=>callback(...args));return -window.heldNoteTimers.length;}return set(callback,delay,...args);};});
 await hold();await file({bottles:[{id:'notes-case',name:'Synthetic note interleaving',category:'wine',type:'White',photo:images[1]}],notes:'Older synthetic backup note'});await held();await page.locator('#settingsModal [data-close]').last().click();await page.locator('#notesBtn').click();await page.locator('#notesArea').fill('New synthetic user draft');await release();await imported();
 assert.notEqual(await page.evaluate(()=>localStorage.getItem('cellar.notes.v1')),'Older synthetic backup note');assert.equal(await page.locator('#notesArea').inputValue(),'New synthetic user draft');assert.match(await page.locator('#toast').textContent(),/Newer notes kept/);
 await page.evaluate(()=>{window.pauseNoteTimers=false;for(const run of window.heldNoteTimers.splice(0))run();});assert.equal(await page.evaluate(()=>localStorage.getItem('cellar.notes.v1')),'New synthetic user draft');await page.locator('#notesModal [data-close]').last().click();
 // A newly taught mapping must not be replaced by a stale import plan.
 await page.locator('#settingsBtn').click();await hold();await file({bottles:[{id:'correction-case',name:'Synthetic correction interleaving',category:'wine',type:'Red',photo:images[0]}],voiceCorrections:{version:1,entries:[{phrase:'synthetic incoming',name:'Incoming synthetic name',type:'Red'}]}});await held();
 await page.locator('#settingsModal .sheet-header [data-close]').click();await page.locator('#addBtn').click();await page.locator('#voice-open').click();await page.locator('#voice-memory summary').first().click();await page.locator('#voice-memory-phrase').fill('synthetic new local');await page.locator('#voice-memory-name').fill('New local synthetic name');await page.locator('#voice-memory-type').selectOption('White');await page.locator('#voice-memory-style').selectOption('Chablis');await page.locator('#voice-memory-save').click();await page.waitForFunction(()=>document.querySelector('#voice-memory-status').textContent.includes('Remembered on this device'),null,{polling:100});await release();await imported();assert.ok((await page.evaluate(()=>CellarVoiceMemory.list())).some(e=>e.phrase==='synthetic new local'));assert.match(await page.locator('#toast').textContent(),/Newer corrections kept/);
 console.log(JSON.stringify({passed:true,concurrentImportConflictsVisible:true,newerCollectionPreserved:true,onlyStagedPhotosCleaned:true,newerNoteDraftKept:true,newerCorrectionKept:true,retryByIdWorks:true,preexistingStaleTabPreserved:true,unreadableCollectionUnchanged:true}));await context.close();
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
