// Full synthetic native/legacy backup fixtures and honest post-commit field status.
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
 await context.addInitScript(()=>{window.showDirectoryPicker=async()=>{throw Error('Synthetic picker must not be called');};const open=indexedDB.open.bind(indexedDB);indexedDB.open=(name,...args)=>{if(name==='journal-external-folder-v1')throw Error('Synthetic folder metadata unavailable');return open(name,...args);};});
 const page=await context.newPage();page.on('dialog',dialog=>dialog.accept());await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.waitForFunction(()=>document.querySelector('#appVersion').textContent!=='—',null,{polling:100});await context.setOffline(true);
 const images=await page.evaluate(()=>['red','blue'].map(color=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=2;const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,2,2);return canvas.toDataURL('image/png');}));
 const choose=(selector,value)=>page.locator(selector).setInputFiles({name:'synthetic-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
 const stored=()=>page.evaluate(()=>localStorage.getItem('cellar.bottles.v1'));
 const photo=id=>page.evaluate(id=>new Promise((resolve,reject)=>{const open=indexedDB.open('cellar.photos.v1',1);open.onsuccess=()=>{const db=open.result,request=db.transaction('photos').objectStore('photos').get(id);request.onerror=()=>reject(request.error);request.onsuccess=()=>{db.close();if(!request.result)return resolve(null);const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(request.result);};};open.onerror=()=>reject(open.error);}),id);
 const keys=()=>page.evaluate(()=>new Promise((resolve,reject)=>{const open=indexedDB.open('cellar.photos.v1',1);open.onsuccess=()=>{const db=open.result,request=db.transaction('photos').objectStore('photos').getAllKeys();request.onsuccess=()=>{db.close();resolve(request.result);};request.onerror=()=>reject(request.error);};open.onerror=()=>reject(open.error);}));


 const collection=()=>page.evaluate(()=>CellarInboxCore.readCollection(localStorage));
 const note=()=>page.evaluate(()=>localStorage.getItem('cellar.notes.v1'));
 const corrections=()=>page.evaluate(()=>CellarVoiceMemory.exportData());
 async function importFile(value){await page.evaluate(()=>document.querySelector('#toast').textContent='');await choose('#importInput',value);await page.waitForFunction(()=>document.querySelector('#toast').textContent.startsWith('Imported '),null,{polling:100});return page.locator('#toast').textContent();}
 async function block(keys){await page.evaluate(keys=>{window.blockedFixtureKeys=keys;if(!window.realFixtureSet){window.realFixtureSet=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(window.blockedFixtureKeys.includes(key))throw Error('Synthetic field quota');return window.realFixtureSet.call(this,key,value);};}},keys);}
 const full=(id,extra={})=>({id,category:'wine',type:'White',subtype:'Chablis',name:'Synthetic '+id,cellar:false,wantToTry:false,rating:4.75,notes:'Synthetic personal tasting notes',tastingSources:[{title:'Synthetic source',url:'https://example.test/tasting',summary:'Synthetic source summary'}],photo:'',photoId:'',price:60.5,priceYear:2025,yearBought:2024,yearDrank:2026,createdAt:1000,updatedAt:2000,...extra});
 const receipt={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',path:'inbox/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.json',sha:'a'.repeat(40),acceptedAt:1000};
 const oldCorrection={phrase:'synthetic house',name:'Original synthetic name',type:'White',subtype:'Chablis'};
 if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('#settingsBtn').click();
 await importFile({app:'cellar',kind:'photos',version:1,photos:{'legacy-v5-photo':images[0]}});
 await importFile({app:'cellar',version:5,exportedAt:'2026-12-08T00:00:00Z',photos:'separate',bottles:[full('seed',{photoId:'legacy-v5-photo'})],notes:'Original synthetic scratchpad',voiceCorrections:{version:1,entries:[oldCorrection]}});assert.equal(await photo('legacy-v5-photo'),images[0]);assert.deepEqual((await collection()).bottles.find(b=>b.id==='seed'),full('seed',{photoId:'legacy-v5-photo'}));
 await importFile([full('legacy-array',{category:'sake',type:'Junmai',subtype:'',photo:images[0],photoId:'legacy-array'})]);
 assert.equal(await note(),'Original synthetic scratchpad');assert.equal((await corrections()).entries[0].name,oldCorrection.name);
 await importFile({app:'cellar',version:3,exportedAt:'2026-12-08T00:00:00Z',bottles:[full('legacy-v3',{category:'liquor',type:'Bourbon',subtype:'',photo:images[1],photoId:'legacy-v3'})],notes:'Legacy v3 synthetic scratchpad'});
 assert.equal(await note(),'Legacy v3 synthetic scratchpad');assert.equal((await corrections()).entries[0].name,oldCorrection.name);
 const legacyCollection=await collection();for(const id of ['legacy-array','legacy-v3']){const bottle=legacyCollection.bottles.find(b=>b.id===id),expected=full(id,id==='legacy-array'?{category:'sake',type:'Junmai',subtype:''}:{category:'liquor',type:'Bourbon',subtype:''});assert.ok(bottle.photoId);assert.deepEqual(bottle,{...expected,photo:'',photoId:bottle.photoId});assert.equal(await photo(bottle.photoId),id==='legacy-array'?images[0]:images[1]);}
 await importFile({app:'cellar',kind:'photos',version:1,photos:{'current-photo':images[0]}});
 const current=label=>({app:'cellar',version:6,exportedAt:'2026-12-08T00:00:00Z',photos:'separate',bottles:[full('current',{name:'Synthetic current '+label,photoId:'current-photo'})],notes:'Synthetic current scratchpad '+label,deliveryReceipts:[receipt],voiceCorrections:{version:1,entries:[{...oldCorrection,name:'Incoming must not override local mapping'},{phrase:'synthetic '+label,name:'Synthetic '+label,type:'Red',subtype:'Cabernet Sauvignon'}]}});
 let previousNote=await note();
 for(const [label,blocked] of [['notes',['cellar.notes.v1']],['corrections',['cellar.voiceCorrections.v1']],['both',['cellar.notes.v1','cellar.voiceCorrections.v1']],['metadata',['cellar.notes.savedAt.v1']]]){
  await block(blocked);const beforeCorrections=await corrections(),beforeTime=await page.evaluate(()=>localStorage.getItem('cellar.notes.savedAt.v1'));const fixture=current(label),status=await importFile(fixture),saved=await collection(),bottle=saved.bottles.find(b=>b.id==='current');
  assert.deepEqual(bottle,fixture.bottles[0]);assert.equal(await photo(bottle.photoId),images[0]);assert.equal(saved.receipts.length,1);
  if(blocked.includes('cellar.notes.v1')){assert.equal(await note(),previousNote);assert.match(status,/Notes not restored/);}else{assert.equal(await note(),fixture.notes);previousNote=fixture.notes;}
  if(blocked.includes('cellar.voiceCorrections.v1')){assert.deepEqual(await corrections(),beforeCorrections);assert.match(status,/Corrections not restored/);}else{assert.ok((await corrections()).entries.some(e=>e.phrase==='synthetic '+label));}
  if(label==='metadata'){assert.match(status,/saved time/);assert.equal(await page.evaluate(()=>localStorage.getItem('cellar.notes.savedAt.v1')),beforeTime);}
  assert.equal((await corrections()).entries.find(e=>e.phrase==='synthetic house').name,oldCorrection.name);
 }
 await block([]);const retry=current('both'),retryStatus=await importFile(retry);assert.equal(await note(),retry.notes);assert.ok((await corrections()).entries.some(e=>e.phrase==='synthetic both'));assert.equal((await collection()).receipts.length,1);assert.equal((await collection()).bottles.length,4);assert.ok(!/not restored/.test(retryStatus));
 // A folder-metadata read failure must not conceal successful manual restoration.
 await page.locator('#autoBackupBtn').click();await page.locator('dialog input[type=file]').waitFor({state:'attached'});
 const payload={bottles:[full('automatic',{photoId:'automatic-photo'})],receipts:[],notes:'Synthetic automatic scratchpad',voiceCorrections:{version:1,entries:[oldCorrection]},photos:[{id:'automatic-photo',image:images[1]}]};
 const envelope={format:'local-auto-backup',version:1,app:'cellar',savedAt:'2026-12-08T00:00:00Z',seq:1,digest:createHash('sha256').update(JSON.stringify(payload)).digest('hex'),data:payload};
 await page.evaluate(()=>document.querySelector('dialog [role=status]').textContent='');await choose('dialog input[type=file]',envelope);await page.waitForFunction(()=>CellarInboxCore.readCollection(localStorage).bottles[0]?.id==='automatic'&&document.querySelector('dialog [role=status]').textContent.startsWith('Backup restored.')&&document.querySelector('dialog [role=status]').textContent.includes('Synthetic folder metadata unavailable'),null,{polling:100});
 const restoreStatus=await page.locator('dialog [role=status]').textContent();assert.ok(restoreStatus.startsWith('Backup restored.'));assert.equal(await note(),payload.notes);const restored=await collection();assert.equal(restored.bottles[0].id,'automatic');assert.equal(await photo(restored.bottles[0].photoId),images[1]);assert.equal(restored.receipts.length,1);
 console.log(JSON.stringify({passed:true,viewport:'390x844',fullLegacyArray:true,fullLegacyV3:true,fullLegacyV5:true,fullCurrentV6:true,notesCorrectionPartialStatus:true,notesMetadataStatus:true,retryPreservesReceiptsAndPhotos:true,manualRestoreFolderMetadataStatus:true}));await context.close();
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
