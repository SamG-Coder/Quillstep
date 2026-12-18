'use strict';
const $ = id => document.getElementById(id);
const bridge = window.chrome.webview;
const post = (kind,fields={})=>bridge.postMessage({kind,...fields});
const paths={
  plus:'M12 5v14M5 12h14',search:'M17 17l4 4M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  doc:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 12h8M8 16h6',
  import:'M12 16V3M7 8l5-5 5 5M4 14v6h16v-6',
  export:'M12 3v12M7 10l5 5 5-5M4 15v5h16v-5',
  copy:'M9 8h10q2 0 2 2v10q0 2-2 2H9q-2 0-2-2V10q0-2 2-2ZM16 5V4q0-2-2-2H5Q3 2 3 4v11',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  book:'M12 6C9 4 5 4 2 5v14q5-1.5 10 1 5-2.5 10-1V5q-5-1.5-10 1v14',
  settings:'M10 3h4l1 2 2 1 2-1 2 4-2 2v2l2 2-2 4-2-1-2 1-1 2h-4l-1-2-2-1-2 1-2-4 2-2v-2L3 9l2-4 2 1 2-1zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  keyboard:'M2 5h20v14H2zM5 9h.2M9 9h.2M13 9h.2M17 9h.2M5 12h.2M9 12h.2M13 12h.2M17 12h.2M8 15h8',
  x:'M6 6l12 12M18 6L6 18',panel:'M3 4h18v16H3zM9 4v16',more:'M5 12h.1M12 12h.1M19 12h.1',
  image:'M3 4h18v16H3zM3 17l6-7 5 6 3-3 4 4M16 8h.1',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  check:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
  spark:'M10 5Q11 13 18 14Q11 15 10 22Q9 15 2 14Q9 13 10 5ZM19 2v7M15.5 5.5h7'
};
function icon(key){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(key==='more'?3.5:1.75)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
$('cover').innerHTML=landscape();
const field=$('body'),modal=$('dialog'),menu=$('menu'),trays=$('choices');
let state,ready=false,failed=false,saveTimer,noticeTimer,revision=0,request=0;
let vocab=[],ranked=[],choices=[],context=null,lastRequest=null,muted=false,accepting=false;

const makeDraft=(title='',text='',cover=true)=>({id:Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),title,text,cover});
function defaults(){
  const first=makeDraft('Weekend plans','Hey Alex,\n\nI found a little cabin by the lake for this weekend. There’s a trail through the pines and a quiet spot to watch the sunset.\n\nLet’s take the early train on Saturday. I’ll bring coffee and meet you at the train ');
  const guide=makeDraft('Getting started','Write a few words, then press Tab to accept the first suggestion. Alt + 2 and Alt + 3 pick the others. Press Esc to hide them.\n\nAdd names and specialist terms in Vocabulary. For personal suggestions, turn on learning in Settings. Your words stay on this device.\n\nCtrl + N creates a draft. Ctrl + K finds one. Use Export to save a text file or Copy to paste your writing elsewhere.\n\nThese two starter drafts are yours to edit or delete.',false);
  return {version:1,drafts:[first,guide],current:first.id,learning:false,suggest:true,custom:[],memory:[],dark:false,size:19};
}
const draft=()=>state.drafts.find(d=>d.id===state.current);
const title=d=>d.title.trim()||'Untitled draft';
function toast(text){
  $('toast').textContent=text; $('toast').hidden=false; clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>$('toast').hidden=true,2400);
}
function saved(){
  $('saveStatus').innerHTML=icon('check')+'Saved locally';
}
function flush(kind='save'){
  clearTimeout(saveTimer);
  post(kind,{text:JSON.stringify(state),id:revision});
}
function changed(){
  revision++; clearTimeout(saveTimer);
  $('saveStatus').textContent='Saving…';
  saveTimer=setTimeout(()=>flush(),300);
}
function applySettings(){
  document.documentElement.classList.toggle('dark',state.dark);
  document.documentElement.style.setProperty('--size',state.size+'px');
  $('engine').classList.toggle('on',state.suggest && ready);
  $('engine').lastElementChild.textContent=!state.suggest?'Predictions off':failed?'Model unavailable':ready?'Predictions on':'Starting model…';
  $('predictionArea').hidden=!state.suggest;
  resize();
}
function list(){
  const text=$('query').value.toLowerCase().trim();
  const rows=state.drafts.filter(d=>!text || (title(d)+' '+d.text).toLowerCase().includes(text));
  $('drafts').replaceChildren();
  for(const d of rows){
    const el=document.createElement('button');
    el.innerHTML='<i>'+icon('doc')+'</i><span></span>';
    el.lastChild.textContent=title(d);el.title=title(d);
    if(d.id===state.current){el.className='active';el.setAttribute('aria-current','page');}
    el.onclick=()=>openDraft(d.id);
    $('drafts').append(el);
  }
  if(!rows.length) $('drafts').innerHTML='<p class="empty">No matching drafts</p>';
}
function openDraft(id,editTitle=false){
  state.current=id;
  $('query').value='';
  document.body.classList.remove('drawer');
  list();
  const d=draft();
  $('title').value=d.title;
  field.value=d.text;
  field.setSelectionRange(d.text.length,d.text.length);
  $('cover').hidden=!d.cover;
  $('copy').disabled=!d.title.trim() && !d.text.trim();
  $('scroll').scrollTop=0;
  muted=false; lastRequest=null; request++; ranked=[];
  if(editTitle) $('title').focus({preventScroll:true});
  else field.focus({preventScroll:true});
  resize(); refresh(); changed();
}
function addDraft(d){
  state.drafts.unshift(d);openDraft(d.id,!d.title);
}
function resize(){
  if(!CSS.supports('field-sizing','content')){
    const top=$('scroll').scrollTop;
    field.style.height='0';
    field.style.height=field.scrollHeight+4+'px';
    $('scroll').scrollTop=top;
  }
  const n=field.value.match(/\S+/gu)?.length||0;
  $('count').textContent=n.toLocaleString()+(n===1?' word':' words')+'   ·   '+Array.from(field.value).length.toLocaleString()+' characters';
}
function showChoices(){
  choices=muted || failed || !ready ? [] : Typing.rank(context,state,ranked,vocab);
  trays.replaceChildren();
  $('dismiss').hidden=!choices.length;
  $('ghost').hidden=true;
  if(!choices.length){
    trays.textContent=failed?'Model unavailable. Open Settings for details.':!ready?'Loading the English model…':muted?'Suggestions dismissed. Keep typing to resume.':'Suggestions appear as you type';
    return;
  }
  choices.forEach((word,i)=>{
    const el=document.createElement('button');
    el.innerHTML='<span></span><kbd>'+(i?'Alt '+(i+1):'Tab')+'</kbd>';
    el.firstChild.textContent=word;
    el.onmousedown=e=>e.preventDefault();
    el.onclick=()=>accept(i);
    trays.append(el);
  });
  if(context.start===field.value.length && document.activeElement===field){
    $('ghost').firstChild.textContent=field.value;
    $('ghost').lastChild.textContent=choices[0].slice(context.part.length);
    $('ghost').hidden=false;
  }
}
function refresh(){
  if(!state) return;
  context=Typing.context(field.value,field.selectionStart,field.selectionEnd);
  if(ready && state.suggest && context && context.key!==lastRequest){
    request++; lastRequest=context.key; ranked=[];
    post('predict',{text:context.key,id:request});
  }
  showChoices();
}
function accept(index){
  const word=choices[index];
  const ctx=Typing.context(field.value,field.selectionStart,field.selectionEnd);
  if(!ctx || !word || ctx.start!==context?.start || ctx.part!==context.part || ctx.key!==context.key) return;
  const insert=Typing.insertion(field.value,ctx,word);
  if(field.value.length+insert.text.length-(insert.to-insert.from)>field.maxLength) return;
  accepting=true;
  field.focus();
  field.setSelectionRange(insert.from,insert.to);
  if(!document.execCommand('insertText',false,insert.text)) {
    field.setRangeText(insert.text,insert.from,insert.to,'end');
    field.dispatchEvent(new Event('input'));
  }
  accepting=false;
  Typing.feedback(state,ctx.last,word,1.2);
  changed();refresh();
}
field.addEventListener('input',e=>{
  if (!accepting && state.learning && e.inputType==='insertText' && e.data===' ') {
    const left=field.value.slice(0,field.selectionStart);
    const match=left.match(/(?:^|\s)([a-zA-Z'-]+)\s+([a-zA-Z'-]{2,45}) $/);
    if(match) {
      Typing.feedback(state,match[1].toLowerCase(),match[2],.62);
      if(choices[0] && choices[0].toLowerCase()!==match[2].toLowerCase())
        Typing.feedback(state,match[1].toLowerCase(),choices[0],-.3);
    }
  }
  draft().text=field.value;
  $('copy').disabled=!draft().title.trim() && !field.value.trim();
  muted=false;resize();refresh();changed();
});
document.addEventListener('selectionchange',()=>{
  if(document.activeElement===field && state && !accepting) refresh();
});
field.onfocus=refresh;
field.onblur=()=>{$('ghost').hidden=true;};
field.onkeyup=e=>{if(['ArrowLeft','ArrowRight','Home','End','ArrowUp','ArrowDown'].includes(e.key)) refresh();};
field.onclick=refresh;
$('writing').onclick=()=>field.focus();
$('title').oninput=()=>{
  draft().title=$('title').value;
  $('copy').disabled=!draft().title.trim()&&!field.value.trim();
  list();changed();
};
$('title').onkeydown=e=>{if(e.key==='Enter'){field.focus();field.setSelectionRange(0,0);}};
$('dismiss').onclick=()=>{muted=true;field.focus();refresh();};
$('query').oninput=list;
$('query').onkeydown=e=>{if(e.key==='Enter') $('drafts').querySelector('button')?.click();};
$('new').onclick=()=>addDraft(makeDraft());
$('import').onclick=()=>post('import');
$('copy').onclick=()=>post('copy',{text:[draft().title,draft().text].filter(Boolean).join('\n\n')});
$('export').onclick=()=>post('export',{title:title(draft()),text:draft().text});
function toggleMenu(on){
  menu.hidden=!on;
  $('more').setAttribute('aria-expanded',String(on));
  $('coverToggle').lastChild.textContent=draft().cover?'Hide cover':'Show cover';
}
$('more').onclick=()=>toggleMenu(menu.hidden);
document.addEventListener('click',e=>{if(state && !e.target.closest('#more')) toggleMenu(false);});
$('coverToggle').onclick=()=>{draft().cover=!draft().cover;$('cover').hidden=!draft().cover;changed();};
$('duplicate').onclick=()=>addDraft(makeDraft((title(draft())+' copy').slice(0,150),draft().text,draft().cover));
$('delete').onclick=()=>confirmAction('Delete draft?', 'This permanently removes “'+title(draft())+'” from this device.', 'Delete',()=>{
  state.drafts=state.drafts.filter(d=>d.id!==state.current);
  if(!state.drafts.length) state.drafts.push(makeDraft());
  openDraft(state.drafts[0].id);
});
const narrow=()=>matchMedia('(max-width:930px)').matches;
$('sidebarToggle').onclick=()=>document.body.classList.toggle(narrow()?'drawer':'collapsed');
$('scrim').onclick=()=>document.body.classList.remove('drawer');
new ResizeObserver(resize).observe($('scroll'));
function dialog(title,html) {
  $('dialogTitle').textContent=title;
  $('dialogBody').innerHTML=html;
  if(!modal.open) modal.showModal();
}
$('close').onclick=()=>modal.close();
function confirmAction(title,description,action,fn) {
  dialog(title,'<p></p><div class="actions"><button id="cancel">Cancel</button><button class="outline danger" id="confirm"></button></div>');
  $('dialogBody').firstChild.textContent=description;
  $('cancel').onclick=()=>modal.close();
  $('confirm').textContent=action;
  $('confirm').onclick=()=>{modal.close();fn();};
  $('cancel').focus();
}
function vocabulary(){
  dialog('Vocabulary','<p>Add names and terms to suggest when you type their first letters. Your list stays on this device.</p>'+
    '<form id="add"><input class="input" id="term" placeholder="Add a word" aria-label="New word" required maxlength="45" spellcheck="false"><button class="primary">Add</button></form>'+
    '<div id="validation" role="status"></div><div class="actionMenu"><select aria-label="List" id="category"><option value="custom">My words</option><option value="memory">Learned pairs</option></select><button id="clearList" class="danger">Clear list</button></div><div id="entries"></div>');
  function draw(){
    const key=$('category').value, rows=state[key];
    $('entries').replaceChildren();
    $('clearList').disabled=!rows.length;
    if(!rows.length) $('entries').innerHTML='<p style="margin-top:18px">'+(key==='custom'?'No words added yet.':'No learned pairs. Enable learning in Settings to start.')+'</p>';
    for(const row of rows){
      const text=key==='custom'?row:row.prev+' → '+row.word;
      const el=document.createElement('div');
      el.className='row';
      el.innerHTML='<span></span><button>'+icon('x')+'</button>';
      el.firstChild.textContent=text;
      el.lastChild.setAttribute('aria-label','Forget '+text);
      el.lastChild.onclick=()=>{rows.splice(rows.indexOf(row),1);changed();draw();refresh();};
      $('entries').append(el);
    }
  }
  $('category').onchange=draw;
  $('clearList').onclick=()=>{
    const key=$('category').value;
    confirmAction('Clear this list?',key==='custom'?'All manually added words will be removed.':'All learned associations will be removed.', 'Clear',()=>{
      state[key]=[];changed();refresh();vocabulary();$('category').value=key;draw();
    });
  };
  $('add').onsubmit=e=>{
    e.preventDefault();
    const word=$('term').value.trim();
    if(!Typing.valid.test(word)){$('validation').textContent='Use a single word with letters, hyphens or apostrophes.';return;}
    if(state.custom.some(w=>Typing.lower(w)===Typing.lower(word))){$('validation').textContent='This word is already in the list.';return;}
    state.custom.unshift(word); $('category').value='custom';$('term').value='';$('term').focus();$('validation').textContent='';
    changed();draw();refresh();
  };
  draw();$('term').focus();
}
$('vocabulary').onclick=vocabulary;
function settings(){
  dialog('Settings','<p>Quillstep 1.0  ·  English  ·  On-device prediction</p>'+
    (failed?'<p class="danger">This engine requires a 64-bit AVX2 processor. Extract all files together from the Quillstep release and reopen the app.</p>':'')+
    '<div id="preferences"></div><label class="row"><span>Text size</span><select id="size"><option value="17">Small</option><option value="19">Medium</option><option value="22">Large</option><option value="26">Extra large</option></select></label>'+
    '<h3>Local storage</h3><p>Drafts, words and settings are saved under your Windows account in %LOCALAPPDATA%\\Quillstep. Copy and Export place plain text outside the app.</p>'+
    '<div class="actions"><button class="outline" id="manage">Manage vocabulary</button><button class="primary" id="done">Done</button></div>');
  for(const [key,label,note] of [
    ['suggest','Word suggestions','Offer completions and next words in this editor.'],
    ['learning','Learn from typing','Save word pairs from typing and accepted suggestions. Turning this off pauses collection and use. Clear saved pairs in Vocabulary.'],
    ['dark','Dark appearance','']
  ]){
    const row=document.createElement('label');
    row.className='row';
    row.innerHTML='<span>'+label+'<small>'+note+'</small></span><input type="checkbox" role="switch" id="'+key+'">';
    const control=row.lastChild;
    control.checked=state[key];
    control.onchange=()=>{state[key]=control.checked;muted=false;applySettings();changed();refresh();};
    $('preferences').append(row);
  }
  $('size').value=String(state.size);
  $('size').onchange=()=>{state.size=Number($('size').value);applySettings();changed();};
  $('manage').onclick=vocabulary;
  $('done').onclick=()=>modal.close();
}
$('settings').onclick=$('engine').onclick=$('privacy').onclick=settings;
$('help').onclick=()=>dialog('Keyboard shortcuts',[
 ['Accept first suggestion','Tab'],['Pick a suggestion','Alt + 1 / 2 / 3'],['Dismiss suggestions','Esc'],
 ['New draft','Ctrl + N'],['Find a draft','Ctrl + K'],['Toggle sidebar','Ctrl + B'],
 ['Import text','Ctrl + O'],['Export draft','Ctrl + Shift + S'],['Save now','Ctrl + S'],
 ['Undo','Ctrl + Z'],['Settings','Ctrl + ,']
].map(([a,b])=>'<div class="row"><span>'+a+'</span><kbd>'+b+'</kbd></div>').join(''));
document.addEventListener('keydown',e=>{
  if(!state || modal.open || e.isComposing) return;
  const key=e.key.toLowerCase();
  if(key==='escape'){
    if(!menu.hidden) toggleMenu(false);
    else if(document.body.classList.contains('drawer')) $('scrim').click();
    else if(document.activeElement===field) $('dismiss').click();
    else field.focus();
    return;
  }
  if(document.activeElement===field && !e.ctrlKey && !e.shiftKey) {
    const i=e.altKey && /^[123]$/.test(key)?Number(key)-1:key==='tab'&&!e.altKey?0:-1;
    if(choices[i]){e.preventDefault();accept(i);return;}
  }
  if(!e.ctrlKey || e.altKey) return;
  const commands={n:'new',b:'sidebarToggle',o:'import',',':'settings'};
  if(key==='k'){
    e.preventDefault();document.body.classList.remove('collapsed');
    if(narrow()) document.body.classList.add('drawer');
    $('query').focus();$('query').select();
  } else if(key==='s'){
    e.preventDefault();if(e.shiftKey) $('export').click();else flush();
  } else if(commands[key]){e.preventDefault();$(commands[key]).click();}
});
bridge.addEventListener('message',({data:m})=>{
  switch(m.kind){
    case 'start':
      state=m.text?JSON.parse(m.text):defaults();
      if(state.version!==1 || !draft()) throw Error('Unsupported workspace');
      applySettings();openDraft(state.current);break;
    case 'ready':
      ready=true;vocab=m.words.trim().split(' ');applySettings();refresh();break;
    case 'offlineError':
      failed=true;ready=false;applySettings();refresh();break;
    case 'prediction':
      if(m.id===request){ranked=m.words.trim().split(' ').filter(Boolean);showChoices();}
      break;
    case 'saved':
      if(m.id===revision) saved();break;
    case 'saveError':
      $('saveStatus').textContent='Save failed';toast('Unable to save. Export your draft to keep a copy.');break;
    case 'toast':toast(m.text);break;
    case 'closing':flush('finish');break;
    case 'import':
      if(m.text.length>field.maxLength) toast('File too long. Choose up to 500,000 characters.');
      else addDraft(makeDraft(m.title.slice(0,150),m.text,false));
      break;
  }
});
post('start');
