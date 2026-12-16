/* Typed bottle descriptions and locally saved name corrections. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const status=s=>$('voice-status').textContent=s;
let editingPhrase=null, lastParsed=null;

function parse(){
 const raw=$('voice-text').value;
 if(!raw.trim()){status('Type or paste one bottle first.');return;}
 lastParsed=CellarVoiceParser.parse(raw,CellarVoiceMemory.list());
 CellarVoiceApp.apply(lastParsed.fields);
 $('voice-teach-current').hidden=!lastParsed.spokenName;
 status([...lastParsed.corrections,...lastParsed.warnings,'Review the bottle fields below, then tap Save.'].join(' · '));
}
function showPanel(){ $('voice-panel').hidden=false; }
function styles(current=''){
 const type=$('voice-memory-type').value,select=$('voice-memory-style');select.replaceChildren(new Option('No style mapping',''));
 for(const name of CellarVoiceApp.styles[type]||[])select.add(new Option(name,name));
 if(current&&![...select.options].some(o=>o.value===current))select.add(new Option(current,current));
 select.value=current;select.disabled=!type;
}
function resetMemory(){editingPhrase=null;$('voice-memory-form').reset();styles();$('voice-memory-save').textContent='Remember phrase';$('voice-memory-cancel').hidden=true;}
function editMemory(entry){
 showPanel();$('voice-memory').open=true;editingPhrase=entry.phrase;
 $('voice-memory-phrase').value=entry.phrase;$('voice-memory-name').value=entry.name;$('voice-memory-type').value=entry.type;styles(entry.subtype);
 $('voice-memory-save').textContent='Save correction';$('voice-memory-cancel').hidden=false;$('voice-memory-phrase').focus();
}
function renderMemory(){
 const entries=CellarVoiceMemory.list(),box=$('voice-memory-list');box.replaceChildren();
 $('voice-memory-count').textContent=`${CellarVoiceParser.dictionary().length} common phrases · ${entries.length} saved corrections`;
 $('voice-memory-clear').hidden=!entries.length&&!CellarVoiceMemory.problem();
 for(const entry of entries.sort((a,b)=>a.phrase.localeCompare(b.phrase))){
  const row=document.createElement('div');row.className='voice-dictionary-row';
  const title=document.createElement('strong');title.textContent=`${entry.phrase} → ${entry.name}`;
  const type=document.createElement('p');type.textContent=[entry.type,entry.subtype].filter(Boolean).join(' · ');
  const actions=document.createElement('div');actions.className='voice-actions';
  const edit=document.createElement('button');edit.type='button';edit.className='btn-ghost';edit.textContent='Edit';edit.onclick=()=>editMemory(entry);
  const forget=document.createElement('button');forget.type='button';forget.className='btn-ghost';forget.textContent='Forget';forget.setAttribute('aria-label',`Forget ${entry.phrase}`);
  forget.onclick=()=>{try{CellarVoiceMemory.forget(entry.phrase);if(editingPhrase===entry.phrase)resetMemory();$('voice-memory-status').textContent='Correction forgotten.';}catch(e){$('voice-memory-status').textContent=e.message;}};
  actions.append(edit,forget);row.append(title,type,actions);box.append(row);
 }
 const problem=CellarVoiceMemory.problem();if(problem)$('voice-memory-status').textContent=problem;
}
function renderDictionary(){
 const query=CellarVoiceParser.key($('voice-dictionary-search').value),box=$('voice-dictionary-list');box.replaceChildren();
 for(const item of CellarVoiceParser.dictionary().filter(e=>e.aliases.some(a=>a.includes(query)))){
  const row=document.createElement('div');row.className='voice-dictionary-row';
  const name=document.createElement('strong');name.textContent=item.name;
  const detail=document.createElement('p');detail.textContent=[item.type,item.subtype].filter(Boolean).join(' · ')||'Name / region spelling';
  row.append(name,detail);box.append(row);
 }
 if(!box.childNodes.length)box.textContent='No match. Teach your own phrase above.';
}
function cancel(clear=false){
 if(clear){$('voice-text').value='';lastParsed=null;$('voice-teach-current').hidden=true;}
 status('');
}
function hide(){cancel();$('voice-panel').hidden=true;}
function init(){
 $('voice-open').onclick=showPanel;
 $('voice-cancel').onclick=hide;$('voice-parse').onclick=parse;
 $('voice-text').oninput=()=>{$('voice-teach-current').hidden=true;lastParsed=null;};
 $('voice-memory-type').add(new Option('Spelling only',''));
 for(const type of CellarVoiceApp.types.wine)$('voice-memory-type').add(new Option(type,type));
 for(const item of CellarVoiceParser.dictionary())$('voice-names').append(new Option(item.name,item.name));
 $('voice-memory-type').onchange=()=>styles();$('voice-memory-cancel').onclick=resetMemory;
 $('voice-teach-current').onclick=()=>{
  if(!lastParsed)return;const form=$('entryForm');
  resetMemory();showPanel();$('voice-memory').open=true;
  $('voice-memory-phrase').value=lastParsed.spokenName.slice(0,120);$('voice-memory-name').value=form.elements.name.value;
  if(form.elements.category.value==='wine'){$('voice-memory-type').value=form.elements.type.value;styles(form.elements.subtype.value);}
  $('voice-memory-phrase').focus();$('voice-memory-status').textContent='Use just the recurring name or phrase; remove vintage/year if you want it to apply to other vintages.';
 };
 $('voice-memory-form').onsubmit=e=>{
  e.preventDefault();e.stopPropagation();
  try{CellarVoiceMemory.remember({phrase:$('voice-memory-phrase').value,name:$('voice-memory-name').value,type:$('voice-memory-type').value,subtype:$('voice-memory-style').value},editingPhrase);resetMemory();$('voice-memory-status').textContent='Remembered on this device. Tap Fill bottle fields to apply it to this entry.';}
  catch(error){$('voice-memory-status').textContent=error.message;}
 };
 $('voice-memory-clear').onclick=()=>{if(!confirm('Clear all taught voice phrases? Your bottles stay saved.'))return;try{CellarVoiceMemory.clear();resetMemory();$('voice-memory-status').textContent='Corrections cleared.';}catch(e){$('voice-memory-status').textContent=e.message;}};
 $('voice-dictionary').ontoggle=renderDictionary;$('voice-dictionary-search').oninput=renderDictionary;
 window.addEventListener('cellar-voice-memory',renderMemory);
 window.addEventListener('storage',e=>{if(e.key===CellarVoiceMemory.key||e.key===null)renderMemory();});
 window.addEventListener('cellar-entry-close',()=>{cancel(true);hide();});
 window.addEventListener('cellar-entry-reset',()=>{cancel(true);hide();resetMemory();});
 window.addEventListener('pagehide',()=>cancel(true));resetMemory();renderMemory();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
