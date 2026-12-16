// Ordinary native-import interleavings with synthetic held photo-open callbacks.
// Uses the optional Playwright/CHROMIUM_PATH setup documented in README.md.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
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
    for (const page of [first, second]) {
      page.on('dialog', dialog => dialog.accept());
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
    async function exported(button) {
      const [download] = await Promise.all([first.waitForEvent('download'), first.locator(button).click()]);
      const stream = await download.createReadStream(), chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      return JSON.parse(Buffer.concat(chunks).toString());
    }
    const collection = () => first.evaluate(() => CellarInboxCore.readCollection(localStorage));
    if(await first.locator('#detailModal').isVisible()&&!(await first.locator('#entryModal').isVisible()))await first.locator('#detailModal [data-close]').last().click();await first.locator('#settingsBtn').click();
    await importFile(first, {bottles: [{id: 'old', name: 'Synthetic original', category: 'wine', type: 'Red', photo: images[0]}]});
    if (process.argv.includes('--photo')) {
      await first.evaluate(() => {
        window.pendingPhotoOpens = []; window.holdPhotoOpen = false; window.photoReadEnds = 0;
        const open = indexedDB.open.bind(indexedDB), read = FileReader.prototype.readAsDataURL;
        FileReader.prototype.readAsDataURL = function(blob) {this.addEventListener('loadend', () => window.photoReadEnds++); return read.call(this, blob);};
        indexedDB.open = function(name, ...args) {
          const request = open(name, ...args);
          if (name === 'cellar.photos.v1' && window.holdPhotoOpen) Object.defineProperty(request, 'onsuccess', {
            configurable: true, set(handler) {request.addEventListener('success', event => window.pendingPhotoOpens.push(() => handler.call(request, event)));}
          });
          return request;
        };
      });
      await first.locator('#settingsModal .sheet-header [data-close]').click();
      for (const remove of [false, true]) {
        await first.evaluate(() => {window.holdPhotoOpen = true; window.photoReadEnds = 0;});
        if(await first.locator('#detailModal').isVisible()&&!(await first.locator('#entryModal').isVisible()))await first.locator('#detailModal [data-close]').last().click();await first.locator('.card[data-id="old"] .card-main').click();if(await first.locator('#detailEditBtn').isVisible())await first.locator('#detailEditBtn').click();
        await first.waitForFunction(() => window.pendingPhotoOpens.length > 0);
        await first.locator('#photoLibraryInput').setInputFiles({name: 'picked.png', mimeType: 'image/png', buffer: Buffer.from(images[remove ? 0 : 1].split(',')[1], 'base64')});
        await first.waitForFunction(() => document.querySelector('#toast').textContent === 'Picture added');
        const picked = await first.locator('#photoPreview img').getAttribute('src');
        if (remove) await first.locator('#removePhotoBtn').click();
        await first.evaluate(() => {window.holdPhotoOpen = false; window.pendingPhotoOpens.splice(0).forEach(run => run());});
        await first.waitForFunction(() => window.photoReadEnds > 0);
        // loadend listeners precede the loadPhoto promise continuation; wait one task.
        await first.evaluate(() => new Promise(resolve => setTimeout(resolve, 0)));
        if (remove) assert.equal(await first.locator('#photoPreview').isVisible(), false, 'late saved preview must not undo Remove');
        else assert.equal(await first.locator('#photoPreview img').getAttribute('src'), picked, 'late saved preview must not replace newly picked image');
        await first.locator('#entryForm [type=submit]').click();
        await first.waitForFunction(() => document.querySelector('#entryModal').getAttribute('aria-hidden') === 'true');
        if (remove) assert.equal((await collection()).bottles[0].photoId, '');
        else {
          if(await first.locator('#detailModal').isVisible()&&!(await first.locator('#entryModal').isVisible()))await first.locator('#detailModal [data-close]').last().click();await first.locator('#settingsBtn').click();
          const savedPictures = await exported('#exportPhotosBtn');
          assert.equal(savedPictures.photos[(await collection()).bottles[0].photoId], picked, 'the picked preview is the durable saved image');
          await first.locator('#settingsModal .sheet-header [data-close]').click();
        }
      }
      console.log(JSON.stringify({passed: true, delayedSavedPreviewKeepsPickedDraft: true, delayedSavedPreviewKeepsRemoval: true}));
    } else {
      const receipt = {id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', path: 'inbox/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.json', sha: 'a'.repeat(40), acceptedAt: 1};
      if(await second.locator('#detailModal').isVisible()&&!(await second.locator('#entryModal').isVisible()))await second.locator('#detailModal [data-close]').last().click();await second.locator('#settingsBtn').click();
      await importFile(second, {bottles: [{id: 'new', name: 'Synthetic newer bottle', category: 'wine', type: 'White', photo: images[1]}], notes: 'Synthetic current note', deliveryReceipts: [receipt], voiceCorrections: {version: 1, entries: [{phrase: 'synthetic new mapping', name: 'Synthetic mapped wine', type: 'White'}]}});
      const before = await first.evaluate(() => JSON.stringify({...localStorage}));
      if (process.argv.includes('--missing')) {
        await context.setOffline(false); await first.reload();
        await first.waitForFunction(() => document.querySelector('#appVersion').textContent !== '—'); await context.setOffline(true);
        if(await first.locator('#detailModal').isVisible()&&!(await first.locator('#entryModal').isVisible()))await first.locator('#detailModal [data-close]').last().click();await first.locator('#settingsBtn').click();
        const blocked = (await collection()).bottles.find(bottle => bottle.id === 'new').photoId;
        await first.evaluate(blocked => {const get = IDBObjectStore.prototype.get; IDBObjectStore.prototype.get = function(key) {if (this.name === 'photos' && key === blocked) throw Error('Synthetic unreadable picture'); return get.call(this, key);};}, blocked);
        const partial = await exported('#exportPhotosBtn');
        assert.equal(Object.keys(partial.photos).length, 1);
        assert.match(await first.locator('#toast').textContent(), /1 could not be read/);
        assert.equal(await first.evaluate(() => JSON.stringify({...localStorage})), before);
        // A supported legacy inline image can recover a shared key whose DB read failed.
        await first.evaluate(({blocked, image}) => {
          const data = CellarInboxCore.readCollection(localStorage);
          data.bottles.push({id: 'legacy-inline', name: 'Synthetic legacy inline', category: 'wine', type: 'White', photoId: blocked, photo: image});
          localStorage.setItem('cellar.bottles.v1', JSON.stringify(data));
        }, {blocked, image: images[1]});
        const legacyBytes = await first.evaluate(() => localStorage.getItem('cellar.bottles.v1'));
        const recoveredShared = await exported('#exportPhotosBtn');
        assert.equal(Object.keys(recoveredShared.photos).length, 2, 'a failed duplicate read must not hide a good inline copy');
        assert.equal(recoveredShared.photos[blocked], images[1]);
        assert.doesNotMatch(await first.locator('#toast').textContent(), /could not be read/);
        assert.equal(await first.evaluate(() => localStorage.getItem('cellar.bottles.v1')), legacyBytes);
        console.log(JSON.stringify({passed: true, partialPicturesRecoverable: true, partialWarningVisible: true, legacySharedFallbackKept: true, noStorageWrites: true}));
      } else if (process.argv.includes('--pictures')) {
        const pictures = await exported('#exportPhotosBtn');
        assert.equal(Object.keys(pictures.photos).length, 2, 'Pictures must include newer rows saved by the other tab');
        const raw = await first.evaluate(() => localStorage.getItem('cellar.bottles.v1'));
        await first.evaluate(() => localStorage.setItem('cellar.bottles.v1', '{unreadable'));
        const recovered = await exported('#exportPhotosBtn');
        assert.equal(Object.keys(recovered.photos).length, 1, 'last loaded known photo remains recoverable');
        assert.match(await first.locator('#toast').textContent(), /last loaded collection/);
        assert.equal(await first.evaluate(() => localStorage.getItem('cellar.bottles.v1')), '{unreadable');
        await first.evaluate(raw => localStorage.setItem('cellar.bottles.v1', raw), raw);
        console.log(JSON.stringify({passed: true, stalePicturesCurrentRows: true, unreadableKnownPicturesRecovery: true}));
      } else if (process.argv.includes('--excel') || process.argv.includes('--excel-failure')) {
        await first.evaluate(() => window.XLSX = {
          utils: {book_new: () => ({sheets: []}), json_to_sheet: rows => rows, book_append_sheet: (book, rows, name) => book.sheets.push({name, rows})},
          write: book => new TextEncoder().encode(JSON.stringify(book))
        });
        if (process.argv.includes('--excel-failure')) {
          await first.evaluate(() => window.XLSX.write = () => {throw Error('Synthetic writer failure');});
          let downloads = 0; first.on('download', () => downloads++);
          await first.locator('#exportXlsxBtn').click();
          await first.waitForFunction(() => /Excel export|Spreadsheet could not/.test(document.querySelector('#toast').textContent));
          assert.match(await first.locator('#toast').textContent(), /Spreadsheet could not be exported/);
          assert.equal(downloads, 0); assert.equal(await first.evaluate(() => JSON.stringify({...localStorage})), before);
          console.log(JSON.stringify({passed: true, writerFailureExplainedWithoutNetworkAdvice: true, noDownloadOrStorageWrites: true}));
          await context.close(); return;
        }
        const workbook = await exported('#exportXlsxBtn');
        assert.equal(workbook.sheets.find(sheet => sheet.name === 'Wine').rows.length, 2);
        assert.ok(workbook.sheets.find(sheet => sheet.name === 'Wine').rows.every(row => row.Picture === 'Export Pictures separately'));
        await first.evaluate(() => localStorage.setItem('cellar.bottles.v1', '{unreadable'));
        let downloads = 0; first.on('download', () => downloads++);
        await first.locator('#exportXlsxBtn').click();
        await first.waitForFunction(() => document.querySelector('#toast').textContent.includes('No backup exported'));
        assert.equal(downloads, 0); assert.equal(await first.evaluate(() => localStorage.getItem('cellar.bottles.v1')), '{unreadable');
        console.log(JSON.stringify({passed: true, staleExcelCurrentRows: true, mockedWriterInterfaceOnly: true}));
      } else {
        const native = await exported('#exportJsonBtn');
        assert.equal(native.bottles.length, 2, 'native backup must include newer rows saved by the other tab');
        assert.equal(native.deliveryReceipts.length, 1); assert.equal(native.notes, 'Synthetic current note');
        assert.ok(native.voiceCorrections.entries.some(entry => entry.phrase === 'synthetic new mapping'));
        assert.equal(await first.evaluate(() => JSON.stringify({...localStorage})), before, 'export does not write storage');
        const pictures = await exported('#exportPhotosBtn');
        const recovery = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block'});
        await recovery.route('https://**', route => route.abort());
        const recovered = await recovery.newPage(); recovered.on('dialog', dialog => dialog.accept());
        await recovered.goto('http://127.0.0.1:' + server.address().port + '/');
        await recovered.waitForFunction(() => document.querySelector('#appVersion').textContent !== '—'); await recovery.setOffline(true);
        if(await recovered.locator('#detailModal').isVisible()&&!(await recovered.locator('#entryModal').isVisible()))await recovered.locator('#detailModal [data-close]').last().click();await recovered.locator('#settingsBtn').click(); await importFile(recovered, native); await importFile(recovered, pictures);
        const restored = await recovered.evaluate(() => ({collection: CellarInboxCore.readCollection(localStorage), notes: localStorage.getItem('cellar.notes.v1'), corrections: CellarVoiceMemory.list()}));
        assert.equal(restored.collection.bottles.length, 2); assert.equal(restored.collection.receipts.length, 1); assert.equal(restored.notes, native.notes);
        assert.ok(restored.corrections.some(entry => entry.phrase === 'synthetic new mapping'));
        assert.equal(Object.keys(pictures.photos).length, restored.collection.bottles.filter(bottle => bottle.photoId).length);
        await recovery.close();
        await first.evaluate(() => localStorage.setItem('cellar.bottles.v1', '{unreadable'));
        let downloads = 0; first.on('download', () => downloads++);
        await first.locator('#exportJsonBtn').click();
        await first.waitForFunction(() => document.querySelector('#toast').textContent.includes('No backup exported'));
        assert.equal(downloads, 0); assert.equal(await first.evaluate(() => localStorage.getItem('cellar.bottles.v1')), '{unreadable');
        console.log(JSON.stringify({passed: true, staleNativeCurrentRows: true, receiptsNotesCorrectionsKept: true, freshNativePicturesRoundtrip: true, unreadableNativeNoExportOrWrites: true}));
      }
    }
    await context.close();
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
