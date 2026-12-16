// Run with jsdom 26 installed in the test environment.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const tick=()=>new Promise(r=>setTimeout(r,20));
async function setup(){
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'');
 const dom=new JSDOM(html,{url:'https://asre1212.github.io/wine/',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window;
 w.confirm=()=>true;w.scrollTo=()=>{};w.URL.createObjectURL=()=> 'blob:test';w.URL.revokeObjectURL=()=>{};
 w.HTMLAnchorElement.prototype.click=function(){w.lastDownload=this.download;};
 w.isSecureContext=true;
 w.fetch=async()=>{throw Error('Unexpected network');};
 for(const file of ['inbox-core.js','auto-backup.js','app.js','voice-parser.js','voice-memory.js'])w.eval(fs.readFileSync(path.join(__dirname,'..',file),'utf8'));
 await tick();return {dom,w,$:id=>w.document.getElementById(id),form:w.document.getElementById('entryForm')};
}
function input(w,el,value){el.value=value;el.dispatchEvent(new w.Event('input',{bubbles:true}));}
test('simplified editor preserves saved dates and corrections on edits and status changes',async()=>{
 const {dom,w,$,form}=await setup();try{
 w.CellarVoiceMemory.remember({phrase:'my bottle',name:'Promontory',type:'Red'});
 const corrections=w.localStorage.getItem(w.CellarVoiceMemory.key);
 $('addBtn').click();assert.equal($('voice-open'),null);assert.equal($('voice-panel'),null);
 assert.equal(form.elements.yearBought,undefined);assert.equal(form.elements.yearDrank,undefined);
 input(w,form.elements.name,'Manual bottle');input(w,form.elements.notes,'Personal note');input(w,form.elements.rating,'4.75');
 form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();
 let records=JSON.parse(w.localStorage.getItem('cellar.bottles.v1'));assert.equal(records[0].yearBought,null);assert.equal(records[0].yearDrank,null);
 records[0].yearBought=2021;records[0].yearDrank=2024;w.localStorage.setItem('cellar.bottles.v1',JSON.stringify(records));w.dispatchEvent(new w.StorageEvent('storage',{key:'cellar.bottles.v1'}));await tick();
 for(const status of ['cellar','wantToTry','tasted']){
  $('list').querySelector('.card').click();$('detailEditBtn').click();input(w,form.elements.name,'Edited '+status);
  form.elements.cellar.checked=status==='cellar';form.elements.wantToTry.checked=status==='wantToTry';
  form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();
  const saved=JSON.parse(w.localStorage.getItem('cellar.bottles.v1'))[0];assert.equal(saved.yearBought,2021);assert.equal(saved.yearDrank,2024);assert.equal(saved.notes,'Personal note');
  assert.equal(w.localStorage.getItem(w.CellarVoiceMemory.key),corrections);
 }
 }finally{dom.window.close();}
});
test('backup includes corrections and approved sources; old imports preserve corrections',async()=>{
 const {dom,w,$,form}=await setup();try{
 w.CellarVoiceMemory.remember({phrase:'my bottle',name:'Promontory',type:'Red'});
 let blob;w.URL.createObjectURL=value=>{blob=value;return 'blob:test';};$('exportJsonBtn').click();const text=await new Promise(resolve=>{const reader=new w.FileReader();reader.onload=()=>resolve(reader.result);reader.readAsText(blob);});const backup=JSON.parse(text);assert.equal(backup.version,6);assert.equal(backup.voiceCorrections.entries[0].name,'Promontory');
 async function importData(obj){Object.defineProperty($('importInput'),'files',{value:[new w.File([JSON.stringify(obj)],'backup.json',{type:'application/json'})],configurable:true});$('importInput').dispatchEvent(new w.Event('change',{bubbles:true}));await tick();}
 await importData({bottles:[{id:'old',name:'Legacy wine',category:'wine'}]});assert.equal(w.CellarVoiceMemory.list().length,1);assert.equal(JSON.parse(w.localStorage.getItem('cellar.bottles.v1')).length,1);
 await importData({bottles:[{id:'bad',name:'Should not import'}],voiceCorrections:{version:1,entries:[{phrase:'x',name:'bad',type:'bad'}]}});assert.equal(JSON.parse(w.localStorage.getItem('cellar.bottles.v1')).length,1);
 }finally{dom.window.close();}
});
test('manual blank names stay editable while unnamed legacy imports retain Untitled fallback',async()=>{
 const {dom,w,$,form}=await setup();try{
 $('addBtn').click();form.elements.name.value='   ';form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();
 assert.equal(w.localStorage.getItem('cellar.bottles.v1'),null);assert.equal($('entryModal').getAttribute('aria-hidden'),'false');assert.equal($('toast').textContent,'Enter a bottle name');
 Object.defineProperty($('importInput'),'files',{configurable:true,value:[new w.File([JSON.stringify([{id:'synthetic-unnamed-legacy',category:'wine',type:'Other'}])],'synthetic.json',{type:'application/json'})]});
 $('importInput').dispatchEvent(new w.Event('change',{bubbles:true}));await tick();await tick();assert.equal(JSON.parse(w.localStorage.getItem('cellar.bottles.v1'))[0].name,'Untitled');
 }finally{dom.window.close();}
});
test('repeated pending submit saves one new bottle and returns usable controls',async()=>{
 const {dom,w,$,form}=await setup();try{
 $('addBtn').click();form.elements.name.value='Synthetic repeated submit';let writes=0;const original=w.Storage.prototype.setItem;
 w.Storage.prototype.setItem=function(key,value){if(key==='cellar.bottles.v1')writes++;return original.call(this,key,value);};
 form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();
 assert.equal(writes,1);assert.equal(JSON.parse(w.localStorage.getItem('cellar.bottles.v1')).length,1);assert.equal(form.querySelector('[type=submit]').disabled,false);
 }finally{dom.window.close();}
});
test('wine hierarchy and sake/liquor grouping, flat sorts and keyboard entry stay available',async()=>{
 const {dom,w,$}=await setup();try{
 const records=[{id:'w1',category:'wine',type:'Red',subtype:'Cabernet Sauvignon',name:'Zulu red',rating:4},{id:'w2',category:'wine',type:'White',subtype:'Chablis',name:'Alpha white',rating:5},{id:'w3',category:'wine',type:'Red',subtype:'Cabernet Sauvignon',name:'Wanted red',wantToTry:true},{id:'s1',category:'sake',type:'Junmai',name:'Zulu sake',rating:4},{id:'s2',category:'sake',type:'Ginjo',name:'Alpha sake',cellar:true},{id:'l1',category:'liquor',type:'Bourbon',name:'Zulu bourbon',rating:4},{id:'l2',category:'liquor',type:'Rum',name:'Alpha rum',rating:5}];
 Object.defineProperty($('importInput'),'files',{configurable:true,value:[new w.File([JSON.stringify({app:'cellar',version:6,bottles:records,deliveryReceipts:[]})],'synthetic-groups.json',{type:'application/json'})]});$('importInput').dispatchEvent(new w.Event('change',{bubbles:true}));
 for(let n=0;n<100&&w.CellarInboxCore.readCollection(w.localStorage).bottles.length!==7;n++)await tick();
 const ids=()=>[...$('list').querySelectorAll('.card')].map(card=>card.dataset.id),change=(id,value)=>{$(id).value=value;$(id).dispatchEvent(new w.Event('change',{bubbles:true}));};
 assert.deepEqual(ids(),['w1','w3','w2']);assert.equal($('list').querySelectorAll('.wine-type-group').length,2);change('sortBy','name');assert.deepEqual(ids(),['w1','w3','w2']);
 for(const [category,grouped,flat] of [['sake',['s1','s2'],['s2','s1']],['liquor',['l1','l2'],['l2','l1']]]){
  w.document.querySelector('.tab[data-cat="'+category+'"]').click();change('sortBy','rating-desc');assert.deepEqual(ids(),grouped);assert.equal($('list').querySelectorAll('.group-header').length,2);change('sortBy','name');assert.deepEqual(ids(),flat);assert.equal($('list').querySelectorAll('.group-header').length,0);
 }
 const card=$('list').querySelector('.card');card.focus();card.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));assert.equal($('detailModal').getAttribute('aria-hidden'),'false');assert.equal($('detailName').textContent,'Alpha rum');$('detailEditBtn').click();assert.equal($('entryForm').elements.name.value,'Alpha rum');w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert.equal($('entryModal').getAttribute('aria-hidden'),'true');
 }finally{dom.window.close();}
});

test('saved cards open text-only details; explicit edit, discard and save return to details',async()=>{
 const {dom,w,$,form}=await setup();try{
 $('addBtn').click();input(w,form.elements.name,'Saved <b>bottle</b>');input(w,form.elements.notes,'Notes <img src=x onerror=alert(1)>');form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();
 assert.equal($('detailName').textContent,'Saved <b>bottle</b>');assert.equal($('detailNotes').querySelector('img'),null);assert.equal($('detailModal').querySelector('input,textarea,select'),null);assert.equal(w.document.activeElement.id,'detailTitle');
 $('detailEditBtn').click();assert.equal(w.document.activeElement,form.elements.name);input(w,form.elements.name,'Unsaved');w.confirm=()=>false;$('entryCancelBtn').click();assert.equal($('entryModal').getAttribute('aria-hidden'),'false');assert.equal(form.elements.name.value,'Unsaved');
 w.confirm=()=>true;$('entryCancelBtn').click();assert.equal($('entryModal').getAttribute('aria-hidden'),'true');assert.equal($('detailName').textContent,'Saved <b>bottle</b>');assert.equal(w.document.activeElement.id,'detailEditBtn');
 $('detailEditBtn').click();input(w,form.elements.name,'Updated');form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();assert.equal($('detailName').textContent,'Updated');assert.equal(w.document.activeElement.id,'detailTitle');
 }finally{dom.window.close();}
});
