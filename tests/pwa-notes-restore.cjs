// Wine native/legacy/photo import and automatic-restore recovery with local synthetic fixtures.
// Uses the optional Playwright/CHROMIUM_PATH setup documented in README.md.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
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
 const snapshot=()=>page.evaluate(()=>JSON.stringify({...localStorage}));
 async function importFile(value){await page.evaluate(()=>document.querySelector('#toast').textContent='');await choose('#importInput',value);}
 async function collectionQuota(key){await page.evaluate(key=>{window.syntheticBlockedKey=key;if(!window.realStorageSet){window.realStorageSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===window.syntheticBlockedKey)throw Error('Synthetic '+k+' quota');return window.realStorageSet.call(this,k,v);};}},key);}
 async function photoQuota(method,failAt){await page.evaluate(({method,failAt})=>{window.realPhotoMethod=IDBObjectStore.prototype[method];let count=0;IDBObjectStore.prototype[method]=function(...args){if(this.name==='photos'&&++count===failAt)throw Error('Synthetic photo quota');return window.realPhotoMethod.apply(this,args);};}, {method,failAt});}
 async function restorePhotoMethod(method){await page.evaluate(method=>IDBObjectStore.prototype[method]=window.realPhotoMethod,method);}
 if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('#settingsBtn').click();
 await importFile([{id:'original',name:'Synthetic original',category:'wine',type:'Red',photo:images[0]}]);await page.waitForFunction(()=>document.querySelector('#toast').textContent==='Imported 1 bottles',null,{polling:100});
 const originalPhoto=(await collection()).bottles[0].photoId,initial=await stored(),initialKeys=await keys();
 await collectionQuota('cellar.bottles.v1');
 await importFile([{id:'original',name:'Synthetic incoming replacement',category:'wine',type:'Red',photo:images[1]}]);await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('Could not save locally'),null,{polling:100});
 assert.equal(await stored(),initial);assert.equal(await photo(originalPhoto),images[0]);assert.deepEqual(await keys(),initialKeys);
 await collectionQuota(null);
 await photoQuota('add',2);
 await importFile([{id:'original',name:'Synthetic first image',category:'wine',type:'Red',photo:images[1]},{id:'second',name:'Synthetic second image',category:'wine',type:'White',photo:images[1]}]);
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('could not be saved'),null,{polling:100});
 assert.equal(await stored(),initial);assert.equal(await photo(originalPhoto),images[0]);assert.deepEqual(await keys(),initialKeys);await restorePhotoMethod('add');
 const photoPackage={app:'cellar',kind:'photos',version:1,photos:{original:images[1],'pictures-first':images[1]}};
 await photoQuota('put',2);await importFile(photoPackage);await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('could not be saved'),null,{polling:100});
 assert.equal(await photo(originalPhoto),images[0]);assert.equal(await photo('pictures-first'),null);assert.deepEqual(await keys(),initialKeys);await restorePhotoMethod('put');
 await importFile(photoPackage);await page.waitForFunction(()=>document.querySelector('#toast').textContent==='Imported 2 pictures',null,{polling:100});assert.equal(await photo(originalPhoto),images[1]);assert.equal(await photo('pictures-first'),images[1]);
 // Exact current photo keys take precedence over a legacy bottle-key alias in the same file.
 await importFile({app:'cellar',kind:'photos',version:1,photos:{original:images[0],[originalPhoto]:images[1]}});await page.waitForFunction(()=>document.querySelector('#toast').textContent==='Imported 2 pictures',null,{polling:100});assert.equal(await photo(originalPhoto),images[1]);
 const receipt={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',path:'inbox/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.json',sha:'a'.repeat(40),acceptedAt:1};
 await importFile({app:'cellar',version:6,bottles:[{id:'pictures-first-bottle',name:'Synthetic pictures-first bottle',category:'wine',type:'White',photoId:'pictures-first'}],notes:'Existing synthetic notes',voiceCorrections:{version:1,entries:[]},deliveryReceipts:[receipt]});
 await page.waitForFunction(()=>CellarInboxCore.readCollection(localStorage).bottles.length===2,null,{polling:100});assert.equal((await collection()).receipts.length,1);assert.equal(await photo('pictures-first'),images[1]);
 const payload={bottles:[{id:'automatic',name:'Synthetic automatic replacement',category:'wine',type:'White',photoId:'automatic-photo'}],receipts:[],notes:'New automatic synthetic notes',voiceCorrections:{version:1,entries:[{phrase:'synthetic phrase',name:'Synthetic name',type:'Red',subtype:''}]},photos:[{id:'automatic-photo',image:images[0]}]};
 const envelope={format:'local-auto-backup',version:1,app:'cellar',savedAt:'2026-12-08T00:00:00Z',seq:1,digest:createHash('sha256').update(JSON.stringify(payload)).digest('hex'),data:payload};
 await page.locator('#settingsModal .sheet-header [data-close]').click();await page.locator('#notesBtn').click();
 await page.evaluate(()=>{window.pendingNotes=[];const timer=setTimeout.bind(window);window.setTimeout=(fn,ms,...args)=>ms===400?(window.pendingNotes.push(()=>fn(...args)), -window.pendingNotes.length):timer(fn,ms,...args);});
 await page.locator('#notesArea').fill('Synthetic pre-restore pending draft');await page.locator('#notesModal .sheet-header [data-close]').click();if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('#settingsBtn').click();
 await page.locator('#autoBackupBtn').click();await page.locator('dialog input[type=file]').waitFor({state:'attached'});const beforeAutomatic=await snapshot(),beforeAutomaticKeys=await keys();
 // Automatic restore uses the same all-or-nothing staging transaction for multiple photos.
 const multi={...payload,bottles:payload.bottles.concat({id:'automatic-second',name:'Synthetic second restore',category:'wine',type:'Red',photoId:'automatic-second-photo'}),photos:payload.photos.concat({id:'automatic-second-photo',image:images[1]})};
 const multiEnvelope={...envelope,data:multi,digest:createHash('sha256').update(JSON.stringify(multi)).digest('hex')};
 await photoQuota('add',2);await choose('dialog input[type=file]',multiEnvelope);await page.waitForFunction(()=>document.querySelector('dialog [role=status]').textContent.includes('Synthetic photo quota'),null,{polling:100});assert.equal(await snapshot(),beforeAutomatic);assert.deepEqual(await keys(),beforeAutomaticKeys);await restorePhotoMethod('add');
 for(const key of ['cellar.bottles.v1','cellar.notes.v1','cellar.voiceCorrections.v1']){
  await collectionQuota(key);await choose('dialog input[type=file]',envelope);await page.waitForFunction(key=>document.querySelector('dialog [role=status]').textContent.includes('Synthetic '+key+' quota'),key,{polling:100});
  assert.equal(await snapshot(),beforeAutomatic);assert.deepEqual(await keys(),beforeAutomaticKeys);assert.equal((await collection()).receipts.length,1);
 }
 await collectionQuota(null);await choose('dialog input[type=file]',envelope);await page.waitForFunction(()=>document.querySelector('dialog [role=status]').textContent==='Backup restored.',null,{polling:100});
 const restored=await collection();assert.equal(restored.bottles.length,1);assert.equal(restored.receipts.length,1);assert.equal(await photo(restored.bottles[0].photoId),images[0]);assert.equal(await page.evaluate(()=>localStorage.getItem('cellar.notes.v1')),payload.notes);
 await page.evaluate(()=>window.pendingNotes.splice(0).forEach(run=>run()));assert.equal(await page.evaluate(()=>localStorage.getItem('cellar.notes.v1')),payload.notes,'pending pre-restore debounce must not overwrite restored notes');
 await page.keyboard.press('Escape');await page.keyboard.press('Escape');await page.locator('#notesBtn').click();await page.locator('#notesArea').fill('Synthetic pending native draft');await page.locator('#notesModal .sheet-header [data-close]').click();if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('#settingsBtn').click();await importFile({bottles:[],notes:'Synthetic native restored notes'});await page.waitForFunction(()=>document.querySelector('#toast').textContent.startsWith('Imported 0 bottles'));await page.evaluate(()=>window.pendingNotes.splice(0).forEach(run=>run()));assert.equal(await page.evaluate(()=>localStorage.getItem('cellar.notes.v1')),'Synthetic native restored notes');assert.equal(await page.locator('#notesArea').inputValue(),'Synthetic native restored notes');
 console.log(JSON.stringify({passed:true,pendingNotesRestoreKept:true,nativeRestoredNotesKept:true,viewport:'390x844',offlineFileControls:true,legacyCollectionFailurePreservesPhoto:true,inlinePhotoBatchFailureAtomic:true,separatePicturesBatchFailureAtomic:true,picturesFirstNativeCompatibility:true,legacyPictureKeysAfterStaging:true,exactPhotoKeyPrecedence:true,automaticCollectionNotesCorrectionsRollback:true,automaticPhotoBatchFailureAtomic:true,automaticRetry:true,receiptsPreserved:true}));await context.close();
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
