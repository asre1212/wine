// Local synthetic file-control compatibility check, independent of folder permissions.
// Uses the same optional Playwright/CHROMIUM_PATH setup as pwa-update-isolation.cjs.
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
 const page=await context.newPage();let confirmations=0;page.on('dialog',dialog=>{confirmations++;dialog.accept();});
 await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.waitForFunction(()=>document.querySelector('#appVersion').textContent!=='—',null,{polling:100});
 await context.setOffline(true);if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('#settingsBtn').click();await page.locator('#autoBackupBtn').click();await page.locator('dialog input[type=file]').waitFor({state:'attached'});
 const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lD8AAAAASUVORK5CYII=';
 const payload={bottles:[{id:'automatic-synthetic',name:'Synthetic automatic recovery',category:'wine',type:'White',subtype:'Chablis',photoId:'automatic-photo'}],receipts:[],notes:'Synthetic automatic note',voiceCorrections:{version:1,entries:[]},photos:[{id:'automatic-photo',image}]};
 const envelope={format:'local-auto-backup',version:1,app:'cellar',savedAt:'2026-12-08T00:00:00Z',seq:1,digest:createHash('sha256').update(JSON.stringify(payload)).digest('hex'),data:payload};
 const choose=(selector,value)=>page.locator(selector).setInputFiles({name:'synthetic-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
 await choose('dialog input[type=file]',envelope);await page.waitForFunction(()=>document.querySelector('dialog [role=status]').textContent==='Backup restored.',null,{polling:100});
 assert.equal(confirmations,1);assert.equal(await page.evaluate(()=>localStorage.getItem('cellar.notes.v1')),payload.notes);
 await page.evaluate(()=>{window.recoveryWrites=0;window.recoveryPhotoOpens=0;const set=Storage.prototype.setItem;Storage.prototype.setItem=function(...args){window.recoveryWrites++;return set.apply(this,args);};const open=indexedDB.open.bind(indexedDB);indexedDB.open=(...args)=>{if(args[0]==='cellar.photos.v1')window.recoveryPhotoOpens++;return open(...args);};});
 const snapshot=await page.evaluate(()=>JSON.stringify({...localStorage}));
 for(const digest of ['0'.repeat(64),'incomplete']){
  await choose('dialog input[type=file]',{...envelope,digest});await page.waitForFunction(()=>document.querySelector('dialog [role=status]').textContent.includes('failed verification'),null,{polling:100});
  assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage})),snapshot);assert.equal(confirmations,1);
  assert.deepEqual(await page.evaluate(()=>({writes:window.recoveryWrites,photoOpens:window.recoveryPhotoOpens})),{writes:0,photoOpens:0});
 }
 await page.locator('dialog').getByRole('button',{name:'Close',exact:true}).click();
 await choose('#importInput',{app:'cellar',version:6,bottles:[{id:'native-synthetic',name:'Synthetic native recovery',category:'wine',type:'Red'}],notes:'Synthetic native note',voiceCorrections:{version:1,entries:[]},deliveryReceipts:[]});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('cellar.bottles.v1')).length===2,null,{polling:100});
 await choose('#importInput',[{id:'legacy-synthetic',name:'Synthetic legacy recovery',category:'sake',type:'Junmai',photo:image}]);
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('cellar.bottles.v1')).length===3,null,{polling:100});
 assert.equal(await page.evaluate(()=>localStorage.getItem('cellar.notes.v1')),'Synthetic native note');
 // Both recovery routes retain photos, and the existing separate/manual exports remain usable.
 async function exported(button){const [download]=await Promise.all([page.waitForEvent('download'),page.locator(button).click()]);const stream=await download.createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);return JSON.parse(Buffer.concat(chunks).toString());}
 const pictures=await exported('#exportPhotosBtn');assert.equal(pictures.kind,'photos');assert.equal(Object.keys(pictures.photos).length,2);assert.ok(Object.values(pictures.photos).every(value=>value===image));
 const native=await exported('#exportJsonBtn');assert.equal(native.version,6);assert.equal(native.photos,'separate');assert.equal(native.bottles.length,3);assert.equal(native.bottles.filter(b=>b.photoId).length,2);
 assert.notEqual(native.bottles.find(b=>b.id==='automatic-synthetic').photoId,'automatic-photo');
 await choose('#importInput',pictures);await page.waitForFunction(()=>document.querySelector('#toast').textContent==='Imported 2 pictures',null,{polling:100});

 console.log(JSON.stringify({passed:true,viewport:'390x844',offlineFileControls:true,currentAutomatic:true,noConnectedFolder:true,invalidDigestNoWrites:true,nativeCurrent:true,legacyArray:true,automaticAndLegacyPhotos:true,manualPhotoExportImport:true}));await context.close();
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
