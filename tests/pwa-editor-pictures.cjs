// Ordinary native-import interleavings with synthetic held photo-open callbacks.
// Uses the optional Playwright/CHROMIUM_PATH setup documented in README.md.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.resolve(path.join(__dirname,'..'));
const server=http.createServer((request,response)=>{
 if(new URL(request.url,'http://localhost').pathname.endsWith('/delivery-key.json')){response.statusCode=403;return response.end();}
 const target=path.resolve(root,decodeURIComponent(new URL(request.url,'http://localhost').pathname.slice(1))||'index.html');
 if(!target.startsWith(root+path.sep)){response.statusCode=403;return response.end();}
 try{response.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'})[path.extname(target)]||'application/octet-stream');response.end(fs.readFileSync(target));}catch{response.statusCode=404;response.end();}
});
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({headless: true, ...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {})});
    const context = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block'});
    await context.route('https://**', route => route.abort());
    const first = await context.newPage(), second = await context.newPage();
    let replaceChanged = false, changedPrompts = 0;
    first.on('dialog', dialog => {
      if (dialog.message().includes('changed or was deleted')) { changedPrompts += 1; return replaceChanged ? dialog.accept() : dialog.dismiss(); }
      return dialog.accept();
    });
    second.on('dialog', dialog => dialog.accept());
    for (const page of [first, second]) {
      await page.goto('http://127.0.0.1:' + server.address().port + '/');
      await page.waitForFunction(() => document.querySelector('#appVersion').textContent !== '—');
    }
    await context.setOffline(true);
    const images = await first.evaluate(() => ['red', 'blue'].map(color => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 2;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = color; ctx.fillRect(0, 0, 2, 2);
      return canvas.toDataURL('image/png');
    }));
    async function importFile(page, value) {
      await page.evaluate(() => document.querySelector('#toast').textContent = '');
      await page.locator('#importInput').setInputFiles({name: 'synthetic.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value))});
      await page.waitForFunction(() => document.querySelector('#toast').textContent.startsWith('Imported '));
    }
    const collection = () => first.evaluate(() => CellarInboxCore.readCollection(localStorage));
    const photo = id => first.evaluate(id => new Promise((resolve, reject) => {
      const open = indexedDB.open('cellar.photos.v1', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result, request = db.transaction('photos').objectStore('photos').get(id);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          db.close(); if (!request.result) return resolve(null);
          const reader = new FileReader(); reader.onerror = () => reject(reader.error); reader.onload = () => resolve(reader.result); reader.readAsDataURL(request.result);
        };
      };
    }), id);
    if(await first.locator('#detailModal').isVisible()&&!(await first.locator('#entryModal').isVisible()))await first.locator('#detailModal [data-close]').last().click();await first.locator('#settingsBtn').click();
    await importFile(first, {bottles: [{id: 'shared', name: 'Synthetic original', category: 'wine', type: 'Red', notes: 'Original synthetic note', photo: images[0]}]});
    if(await second.locator('#detailModal').isVisible()&&!(await second.locator('#entryModal').isVisible()))await second.locator('#detailModal [data-close]').last().click();await second.locator('#settingsBtn').click();
    if (process.argv.includes('--delete')) {
      const sharedPhoto = (await collection()).bottles[0].photoId;
      await first.locator('#settingsModal .sheet-header [data-close]').click();
      if(await first.locator('#detailModal').isVisible()&&!(await first.locator('#entryModal').isVisible()))await first.locator('#detailModal [data-close]').last().click();await first.locator('.card[data-id="shared"] .card-main').click();if(await first.locator('#detailEditBtn').isVisible())await first.locator('#detailEditBtn').click();
      await importFile(second, {bottles: [{id: 'survivor', name: 'Synthetic concurrent survivor', category: 'wine', type: 'Red', photoId: sharedPhoto}]});
      const readableBeforeDelete = await first.evaluate(() => localStorage.getItem('cellar.bottles.v1'));
      await first.evaluate(() => localStorage.setItem('cellar.bottles.v1', '{unreadable'));
      await first.locator('#deleteBtn').click();
      await first.waitForFunction(() => document.querySelector('#toast').textContent.includes('Could not read the current collection'));
      assert.equal(await first.evaluate(() => localStorage.getItem('cellar.bottles.v1')), '{unreadable');
      assert.equal(await first.locator('#entryModal').getAttribute('aria-hidden'), 'false');
      await first.evaluate(raw => localStorage.setItem('cellar.bottles.v1', raw), readableBeforeDelete);
      await first.locator('#deleteBtn').click();
      await first.waitForFunction(() => document.querySelector('#entryModal').getAttribute('aria-hidden') === 'true');
      assert.ok((await collection()).bottles.some(bottle => bottle.id === 'survivor'), 'delete must retain unrelated records saved by another tab');
      assert.ok(!(await collection()).bottles.some(bottle => bottle.id === 'shared'));
      assert.equal(await photo(sharedPhoto), images[0], 'concurrent survivor keeps its shared photo');
      console.log(JSON.stringify({passed: true, staleDeleteKeepsUnrelated: true, sharedPhotoKept: true, unreadableDeleteNoWrites: true}));
    } else if (process.argv.includes('--pictures')) {
      // The first tab still has the old opaque photo ID after this replacement.
      await importFile(second, {bottles: [{id: 'shared', name: 'Synthetic newer', category: 'wine', type: 'Red', notes: 'Newer synthetic note', photo: images[1]}, {id: 'unrelated', name: 'Synthetic unrelated', category: 'wine', type: 'White'}]});
      const current = (await collection()).bottles[0], before = JSON.stringify(await collection());
      assert.equal(await photo(current.photoId), images[1]);
      await importFile(first, {app: 'cellar', kind: 'photos', version: 1, photos: {shared: images[0]}});
      assert.equal(await photo(current.photoId), images[0], 'legacy alias must target the current stored bottle photo');
      assert.equal(JSON.stringify(await collection()), before, 'Pictures never changes collection metadata');
      assert.equal(await first.locator('#statCount').textContent(), '2');
      assert.equal(await first.locator('.card').count(), 2);
      // Hold opening the photo DB, then replace the bottle before the transaction.
      await first.evaluate(() => {
        window.pendingPhotoOpens = []; window.holdPhotoOpen = true;
        const open = indexedDB.open.bind(indexedDB);
        indexedDB.open = function(name, ...args) {
          const request = open(name, ...args);
          if (name === 'cellar.photos.v1' && window.holdPhotoOpen) Object.defineProperty(request, 'onsuccess', {
            configurable: true, set(handler) { request.addEventListener('success', event => window.pendingPhotoOpens.push(() => handler.call(request, event))); }
          });
          return request;
        };
      });
      await first.evaluate(() => document.querySelector('#toast').textContent = '');
      await first.locator('#importInput').setInputFiles({name: 'held-pictures.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({kind: 'photos', photos: {shared: images[1]}}))});
      await first.waitForFunction(() => window.pendingPhotoOpens.length > 0);
      await importFile(second, {bottles: [{id: 'shared', name: 'Synthetic transaction-time replacement', category: 'wine', type: 'Red', photo: images[0]}]});
      await first.evaluate(() => {window.holdPhotoOpen = false; window.pendingPhotoOpens.splice(0).forEach(run => run());});
      await first.waitForFunction(() => document.querySelector('#toast').textContent.startsWith('Imported '));
      const latest = (await collection()).bottles[0];
      assert.equal(await photo(latest.photoId), images[1], 'alias is resolved at transaction time');
      // Explicit IDs can recover Pictures while the collection remains unreadable.
      const readable = await first.evaluate(() => localStorage.getItem('cellar.bottles.v1'));
      await first.evaluate(() => localStorage.setItem('cellar.bottles.v1', '{unreadable'));
      await importFile(first, {kind: 'photos', photos: {[latest.photoId]: images[0]}});
      assert.equal(await first.evaluate(() => localStorage.getItem('cellar.bottles.v1')), '{unreadable');
      assert.equal(await photo(latest.photoId), images[0]);
      assert.match(await first.locator('#toast').textContent(), /Collection unreadable; legacy bottle links were not updated/);
      await first.evaluate(raw => localStorage.setItem('cellar.bottles.v1', raw), readable);
      console.log(JSON.stringify({passed: true, staleTabLegacyPictureAlias: true, transactionTimeAlias: true, collectionUnchanged: true, unreadableExplicitPhotoRecovery: true}));
    } else {
      await first.locator('#settingsModal .sheet-header [data-close]').click();
      if(await first.locator('#detailModal').isVisible()&&!(await first.locator('#entryModal').isVisible()))await first.locator('#detailModal [data-close]').last().click();await first.locator('.card[data-id="shared"] .card-main').click();if(await first.locator('#detailEditBtn').isVisible())await first.locator('#detailEditBtn').click();
      await first.waitForFunction(() => document.querySelector('#photoPreview img').src.startsWith('data:image/'));
      await first.locator('#entryForm [name=name]').fill('Synthetic user draft');
      await importFile(second, {bottles: [{id: 'shared', name: 'Synthetic newer', category: 'wine', type: 'Red', notes: 'Newer synthetic note', photo: images[1]}]});
      const newer = (await collection()).bottles[0];
      await first.locator('#entryForm [type=submit]').click();
      await first.waitForFunction(() => !document.querySelector('#entryForm [type=submit]').disabled);
      assert.equal((await collection()).bottles[0].notes, 'Newer synthetic note', 'declining changed-record replacement keeps newer details');
      assert.equal(await photo(newer.photoId), images[1]);
      assert.equal(await first.locator('#entryModal').getAttribute('aria-hidden'), 'false');
      assert.equal(await first.locator('#entryForm [name=name]').inputValue(), 'Synthetic user draft');
      replaceChanged = true;
      await first.locator('#entryForm [type=submit]').click();
      await first.waitForFunction(() => document.querySelector('#entryModal').getAttribute('aria-hidden') === 'true');
      assert.equal((await collection()).bottles[0].name, 'Synthetic user draft');
      assert.equal((await collection()).bottles[0].notes, 'Original synthetic note', 'explicit replacement keeps the established full-form contract');
      // A deleted bottle must not be resurrected by a stale editor without consent.
      replaceChanged = false;
      if(await first.locator('#detailModal').isVisible()&&!(await first.locator('#entryModal').isVisible()))await first.locator('#detailModal [data-close]').last().click();await first.locator('.card[data-id="shared"] .card-main').click();if(await first.locator('#detailEditBtn').isVisible())await first.locator('#detailEditBtn').click();
      await first.waitForFunction(() => document.querySelector('#photoPreview img').src.startsWith('data:image/'));
      await second.locator('#settingsModal .sheet-header [data-close]').click();
      if(await second.locator('#detailModal').isVisible()&&!(await second.locator('#entryModal').isVisible()))await second.locator('#detailModal [data-close]').last().click();await second.locator('.card[data-id="shared"] .card-main').click();if(await second.locator('#detailEditBtn').isVisible())await second.locator('#detailEditBtn').click();
      await second.locator('#deleteBtn').click();
      await second.waitForFunction(() => document.querySelector('#entryModal').getAttribute('aria-hidden') === 'true');
      await first.locator('#entryForm [type=submit]').click();
      assert.equal((await collection()).bottles.length, 0);
      assert.equal(await first.locator('#entryModal').getAttribute('aria-hidden'), 'false');
      await first.keyboard.press('Escape');
      // Missing legacy timestamps do not create spurious changed-detail prompts.
      await first.evaluate(() => localStorage.setItem('cellar.bottles.v1', JSON.stringify([{id: 'legacy', name: 'Synthetic legacy', category: 'wine', type: 'Red'}])));
      await context.setOffline(false); await first.reload();
      await first.waitForFunction(() => document.querySelector('#appVersion').textContent !== '—'); await context.setOffline(true);
      const promptsBefore = changedPrompts;
      if(await first.locator('#detailModal').isVisible()&&!(await first.locator('#entryModal').isVisible()))await first.locator('#detailModal [data-close]').last().click();await first.locator('.card[data-id="legacy"] .card-main').click();if(await first.locator('#detailEditBtn').isVisible())await first.locator('#detailEditBtn').click();
      await first.locator('#entryForm [name=name]').fill('Synthetic legacy edit');
      await first.locator('#entryForm [type=submit]').click();
      await first.waitForFunction(() => document.querySelector('#entryModal').getAttribute('aria-hidden') === 'true');
      assert.equal(changedPrompts, promptsBefore);
      assert.equal((await collection()).bottles[0].name, 'Synthetic legacy edit');
      console.log(JSON.stringify({passed: true, staleSameIdCancelKeepsNewer: true, draftAndPhotoKept: true, explicitReplacementRetained: true, deletedRecordNotResurrected: true, legacyTimestampDefaultsCompatible: true}));
    }
    await context.close();
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
