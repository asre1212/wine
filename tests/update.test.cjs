const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../app.js'), 'utf8');
const updater = source.slice(source.indexOf('  function forceUpdate() {'), source.indexOf('\n  function handleClick', source.indexOf('  function forceUpdate() {')));
const tick = () => new Promise(resolve => setImmediate(resolve));
function setup(update = async () => {}) {
  const calls = [], button = {disabled:false,textContent:'Update from GitHub'}, records = new Map([['cellar.bottles.v1','synthetic bottles'],['cellar.notes.v1','synthetic notes']]);
  const cacheNames = ['cellar-v23','sibling-v1'];
  const own = {scope:'https://example.test/wine/',update,unregister:async()=>{calls.push('unregister-own');}};
  const sibling = {scope:'https://example.test/sibling/',unregister:async()=>{calls.push('unregister-sibling');}};
  const navigator = {serviceWorker:{getRegistration:async url=>{calls.push(['registration',url]);return own;},getRegistrations:async()=>[own,sibling]}};
  const caches = {keys:async()=>cacheNames,delete:async key=>{calls.push(['delete',key]);}};
  const location = {href:'https://example.test/wine/?view=all#notes',replace:url=>calls.push(['reload',url])};
  const context = {URL,navigator,caches,window:{caches},location,confirm:()=>true,byId:()=>button,localStorage:{setItem:(key,value)=>records.set(key,value)},LAST_UPDATED_KEY:'cellar.lastUpdated.v1',now:()=>1234,toast:message=>calls.push(['toast',message]),console:{error(){}},setTimeout,clearTimeout};
  vm.runInNewContext(updater+'\nforceUpdate();',context);
  return {own,sibling,calls,button,records,cacheNames,navigator};
}
test('manual update uses only exact app scope and keeps healthy Wine and sibling caches',async()=>{
 const state=setup();await tick();
 assert.deepEqual(state.calls.filter(x=>Array.isArray(x)&&x[0]==='registration'),[['registration','https://example.test/wine/']]);
 assert.equal(state.calls.some(x=>typeof x==='string'&&x.startsWith('unregister')),false);
 assert.equal(state.calls.some(x=>Array.isArray(x)&&x[0]==='delete'),false);
 assert.deepEqual(state.cacheNames,['cellar-v23','sibling-v1']);
 assert.equal(state.records.get('cellar.bottles.v1'),'synthetic bottles');
 assert.equal(state.records.get('cellar.notes.v1'),'synthetic notes');
 assert.ok(state.calls.some(x=>Array.isArray(x)&&x[0]==='reload'));
});
test('failed online check keeps registrations/caches/data and allows retry',async()=>{
 const state=setup(async()=>{throw Error('offline');});await tick();
 assert.equal(state.calls.some(x=>Array.isArray(x)&&x[0]==='reload'),false);
 assert.equal(state.records.has('cellar.lastUpdated.v1'),false);
 assert.equal(state.button.disabled,false);
 assert.equal(state.calls.some(x=>typeof x==='string'&&x.startsWith('unregister')),false);
 assert.equal(state.calls.some(x=>Array.isArray(x)&&x[0]==='delete'),false);
});
test('ancestor registration is never updated as if it belonged to Wine',async()=>{
 let updated=0;const state=setup(async()=>updated++);state.own.scope='https://example.test/';await tick();
 assert.equal(updated,0);assert.equal(state.calls.some(x=>Array.isArray(x)&&x[0]==='reload'),false);
 assert.equal(state.button.disabled,false);
});
test('new worker activation completes before reloading',async()=>{
 let changed,removed=0,messages=0;
 const state=setup();state.own.installing={state:'installing',addEventListener:(name,fn)=>changed=fn,removeEventListener:()=>removed++,postMessage:()=>messages++};await tick();
 assert.equal(state.calls.some(x=>Array.isArray(x)&&x[0]==='reload'),false);
 state.own.installing.state='installed';changed();assert.equal(messages,1);
 state.own.installing.state='activated';changed();await tick();
 assert.equal(removed,1);assert.ok(state.calls.some(x=>Array.isArray(x)&&x[0]==='reload'));
});
test('failed new worker does not reload or discard the healthy shell',async()=>{
 let changed;const state=setup();state.own.installing={state:'installing',addEventListener:(name,fn)=>changed=fn,removeEventListener(){},postMessage(){}};await tick();
 state.own.installing.state='redundant';changed();await tick();
 assert.equal(state.calls.some(x=>Array.isArray(x)&&x[0]==='reload'),false);
 assert.equal(state.records.has('cellar.lastUpdated.v1'),false);assert.equal(state.button.disabled,false);
 assert.equal(state.calls.some(x=>Array.isArray(x)&&x[0]==='delete'),false);
});
