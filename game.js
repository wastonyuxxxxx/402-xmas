const $ = selector => document.querySelector(selector);
const scene = $('#scene'), handset = $('#handset'), dialog = $('#dialog');
const display = $('#display'), action = $('#action'), speech = $('#speech'), soundButton = $('#sound');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const inPhase = phase => scene.dataset.phase === phase;
// Rasterize the case once on the same coarse grid as the portrait.
const shell = $('#shell'), shellArt = new Image();
shellArt.onload=()=>{
  const ctx=shell.getContext('2d');
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(shellArt,0,0,shell.width,shell.height);
};
shellArt.src='assets/phone.svg';
const pad = ['1','2 ABC','3 DEF','4 GHI','5 JKL','6 MNO','7 PQRS','8 TUV','9 WXYZ','*','0 +','#'];
pad.forEach((label,i)=>{
  const key = document.createElement('button'), col=i%3;
  key.dataset.key=label[0];
  key.style.left=(89+91*col)/3.6+'%';
  key.style.top=(494+56*Math.floor(i/3)+(col===1?8:0))/7.6+'%';
  key.style.setProperty('--r', (1-col)*8+'deg');
  key.innerHTML=label[0]+'<small>' + label.slice(2) + '</small>';
  $('#keys').append(key);
});

// A speaker and a line belong to the room, even while the phone is raised.
const back=$('#back-line'), edit=$('#my-card'), change=$('#switch-id');
let me=null, line=0, part=0, typing, blinking, presets, loadingPresets;
const lines=()=>me?story.after:story.intro;
function stopText(){
  clearInterval(typing); clearInterval(blinking);
  typing=blinking=null;
}
function finishLine(){
  clearInterval(typing); typing=null;
  const [who,text]=lines()[line];
  speech.textContent=text;
  part=Array.from(text).length;
  dialog.classList.remove('typing');
  drawMouse(false,false,!!who);
}
function playLine(){
  stopText();
  room.talk();
  if(!presets && !loadingPresets)loadPictures().catch(()=>{});
  const [who,text]=lines()[line], chars=Array.from(text);
  edit.hidden=change.hidden=!me;
  back.disabled=line===0;
  $('.name').textContent=story.names[who];
  dialog.classList.add('typing');
  drawMouse(false,false,!!who);
  const tick=()=>{
    part++;
    speech.textContent=chars.slice(0,part).join('');
    if(part>=chars.length)return finishLine();
    drawMouse(part%4<2,false,!!who);
    if(part%3===1)room.beep(who?512:678,.038,0,.014);
  };
  if(reduced||part>=chars.length)finishLine();
  else { typing=setInterval(tick,60); tick(); }
  if(!reduced)blinking=setInterval(()=>{
    drawMouse(false,true,!!who);
    setTimeout(()=>{if(inPhase('talk')&&lines()[line][0]===who)drawMouse(false,false,!!who)},110);
  },2450);
}
function waitMouse(){
  stopText();
  room.wait('mouse',playLine);
}
function waitPhone(resume=false){
  stopText();
  room.wait('phone',()=>{
    // Fetch while the phone travels up from the floor.
    if(!resume)me ? namePage({...me}) : directory();
    else if(page==='list'||page==='directory-error')directory();
    room.pickup(()=>{});
  });
}
function finishTalk(){
  part=line=0;
  if(me)waitMouse();
  else waitPhone();
}
dialog.onclick=()=>{
  if(typing)finishLine();
  else if(line===lines().length-1)finishTalk();
  else {line++;part=0;playLine()}
};
back.onclick=()=>{if(line){line--;part=0;playLine();finishLine()}};
$('#skip-lines').onclick=finishTalk;
$('#close-talk').onclick=waitMouse;
edit.onclick=()=>waitPhone();
change.onclick=()=>{
  cards.signOut();
  part=line=0;me=null;draft=null;
  waitMouse();
};

const cancel=$('#cancel'), putDown=$('#put-down'), upload=$('#upload'), uploadBtn=$('#upload-btn');
let page='', refreshInFlight=false, draft=null, busy=false, selected=0, list=[], previousScroll=0;
function pausePhone(){
  if(busy)return;
  document.activeElement?.blur();
  waitPhone(true);
}
putDown.onclick=pausePhone;
function element(tag,cls,text){
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text!=null)el.textContent=text;
  return el;
}
function control(btn,label,callback){
  btn.disabled=false;
  btn.textContent=label;
  btn.onclick=()=>{if(!busy){room.beep(820); callback()}};
}
function frame(kind,title,left,onLeft,right,onRight){
  page=kind;
  display.className=kind;
  display.replaceChildren();
  $('#caption').textContent=title;
  control(cancel,left,onLeft);
  control(action,right,onRight);
  uploadBtn.hidden=kind!=='gallery';
  display.scrollTop=0;
}
function setBusy(value){
  busy=value;
  putDown.disabled=uploadBtn.disabled=cancel.disabled=action.disabled=value;
  display.inert=value;
  $('#screen').classList.toggle('busy',value);
}
function errorScreen(message,retry,leave=directory){
  frame('error','通讯录','返回',leave,'重试',retry);
  display.append(element('span','notice',message));
}
// Names and existing cards must not wait for the separate portrait download.
function loadPictures(){
  if(presets)return Promise.resolve(presets);
  if(!loadingPresets)loadingPresets=cards.portraits().then(data=>{
    if(!Array.from({length:8},(_,i)=>data?.['p'+(i+1)]).every(src=>src?.startsWith('data:image/webp;base64,')))
      throw new Error('头像没有下载完整。');
    presets=data;
    display.querySelectorAll('img[data-preset]').forEach(img=>{img.src=data[img.dataset.preset]});
    return data;
  }).finally(()=>loadingPresets=null);
  return loadingPresets;
}
const side=48;
function avatarOf(value){
  if(value.startsWith('rgb:')){
    const c=document.createElement('canvas'), ctx=c.getContext('2d'), pixels=ctx.createImageData(side,side);
    c.width=c.height=side;
    const raw=atob(value.slice(4));
    for(let i=0,j=0;i<raw.length;){
      for(let k=0;k<3;k++)pixels.data[j++]=raw.charCodeAt(i++);
      pixels.data[j++]=255;
    }
    ctx.putImageData(pixels,0,0);
    c.className='pixel';
    return c;
  }
  const img=element('img','preset');
  img.alt='';img.draggable=false;
  img.dataset.preset=value;
  if(presets)img.src=presets[value];
  else img.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><path fill="#32431f" d="M4 1h4v1h1v4H8v1H4V6H3V2h1zM2 9h2V8h4v1h2v2H2z"/></svg>');
  return img;
}
// Only the confirmed 48 x 48 colour samples travel to the shared service.
async function pixelate(file){
  const url=URL.createObjectURL(file);
  try{
    const source=new Image();
    source.src=url;
    await source.decode();
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=side;
    const ctx=canvas.getContext('2d');
    const w=source.naturalWidth,h=source.naturalHeight,d=Math.min(w,h);
    if(!d)throw Error();
    ctx.fillStyle='#fce7b4';
    ctx.fillRect(0,0,side,side);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(source,(w-d)/2,(h-d)/2,d,d,0,0,side,side);
    const pixels=ctx.getImageData(0,0,side,side).data;
    let bytes='';
    for(let i=0;i<pixels.length;i+=4)
      for(let channel=0;channel<3;channel++)bytes+=String.fromCharCode(17*Math.round(pixels[i+channel]/17));
    return 'rgb:'+btoa(bytes);
  }finally{ URL.revokeObjectURL(url); }
}

function rows(){return Array.from(display.querySelectorAll('.row'))}
function focusRow(n,scroll=true){
  const options=rows();
  selected=(n+options.length)%options.length;
  options.forEach((btn,i)=>btn.classList.toggle('selected',i===selected));
  if(scroll)options[selected]?.scrollIntoView({block:'nearest'});
}
function showList(data){
  list=data;
  const full=list.length>=8;
  frame('list','通讯录  '+list.length+'/8','刷新',directory,'选择',()=>rows()[selected]?.click());
  if(!full){
    const add=element('button','row add');
    add.append(element('span','plus','＋'),element('span','','新建联系人'));
    add.onclick=()=>{previousScroll=display.scrollTop;namePage({name:'',avatar:''})};
    display.append(add);
  }
  for(const item of list){
    const btn=element('button','row');
    btn.dataset.id=item.id;
    btn.append(avatarOf(item.avatar),element('span','number',item.id),element('span','nickname',item.name));
    if(cards.last()===item.id)btn.append(element('small','','上次使用'));
    btn.onclick=()=>{previousScroll=display.scrollTop;preview(item,true)};
    display.append(btn);
  }
  if(!list.length){
    const icon=element('div','book');
    icon.innerHTML='<svg viewBox="0 0 32 24" aria-hidden="true"><path fill-rule="evenodd" d="M4 0h22v2h2v20h-2v2H4v-4H1v-2h3v-5H1v-2h3V6H1V4h3zm2 2v2h2v2H6v5h2v2H6v5h2v2H6v2h20V2zm6 4h2V4h5v2h2v5h-2v2h-5v-2h-2zm-2 10h3v-2h7v2h3v4H10zM29 3h3v5h-3zm0 7h3v5h-3zm0 7h3v5h-3z"/></svg>';
    display.append(icon,element('div','hint','还没有联系人'));
  }
  focusRow(0,false);
  display.scrollTop=previousScroll;
}
async function directory(){
  frame('loading','通讯录','返回',pausePhone,'',()=>{});
  action.disabled=true;
  display.append(element('span','notice','正在读取…'));
  try{
    const data=await cards.list();
    showList(data);
    if(!presets)loadPictures().catch(()=>{});
  }catch(e){
    errorScreen(e.message,directory,pausePhone);
    page='directory-error';
  }
}
// Other guests may save while this phone stays open. Never refresh an editor.
async function refreshList(){
  if(page!=='list'||!inPhase('game')||document.hidden||refreshInFlight)return;
  refreshInFlight=true;
  const before=list;
  try{
    const data=await cards.list();
    if(page==='list'&&list===before&&inPhase('game')&&JSON.stringify(before)!==JSON.stringify(data)){
      previousScroll=display.scrollTop;
      const active=rows()[selected]?.dataset.id;
      showList(data);
      if(active)focusRow(rows().findIndex(b=>b.dataset.id===active),false);
    }
  }catch{ /* Keep the last known list. Manual refresh reports network failures. */ }
  finally{refreshInFlight=false}
}
setInterval(refreshList,10000);
function restoreConnection(){
  if(!inPhase('game')||document.hidden)return;
  if(page==='directory-error')directory();
  else if(page==='list')refreshList();
  else if(page==='gallery'&&!presets&&!loadingPresets)gallery();
}
document.addEventListener('visibilitychange',restoreConnection);
window.addEventListener('online',restoreConnection);
function namePage(data){
  draft=data;
  frame('name-entry',me?'编辑名片  '+me.id:'新建联系人',me?'取消':'返回',
    ()=>me?waitMouse():showList(list),'下一步',()=>{if(draft.name.trim())gallery()});
  const field=element('input');
  field.id='nickname';field.value=data.name;
  field.type='text';field.enterKeyHint='next';field.autocomplete='off';field.placeholder='输入昵称';
  const label=element('label','','昵称');
  label.htmlFor='nickname';
  action.disabled=!data.name.trim();
  field.oninput=()=>{draft.name=field.value; action.disabled=!draft.name.trim()};
  field.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();action.click()}
  };
  display.append(label,field);
}
function chooseAvatar(value){
  draft.avatar=value;
  for(const btn of display.children)btn.setAttribute('aria-pressed',String(btn.dataset.avatar===value));
  action.disabled=!value;
  if(value.startsWith('p'))uploadBtn.textContent='上传照片';
}
function gallery(){
  frame('gallery','选择头像','返回',()=>namePage(draft),'预览',()=>preview(draft,false));
  const uploaded=draft.avatar.startsWith('rgb:');
  if(uploaded)uploadBtn.replaceChildren(avatarOf(draft.avatar),'重选');
  else uploadBtn.replaceChildren('上传照片');
  if(!presets){
    const waiting=element('button','retry-photos','正在读取头像…');
    waiting.disabled=true;
    display.append(waiting);
    action.disabled=!uploaded;
    loadPictures().then(()=>{
      if(waiting.isConnected && page==='gallery' && !busy)gallery();
    }).catch(()=>{
      waiting.disabled=false;
      waiting.textContent='头像未加载，点此重试';
      waiting.onclick=gallery;
    });
    return;
  }
  for(let i=1;i<=8;i++){
    const btn=element('button','photo');
    btn.dataset.avatar='p'+i;
    btn.setAttribute('aria-label','头像 '+i);
    btn.append(avatarOf(btn.dataset.avatar));
    btn.onclick=()=>chooseAvatar(btn.dataset.avatar);
    display.append(btn);
  }
  chooseAvatar(draft.avatar);
}
uploadBtn.onclick=()=>upload.click();
upload.onchange=async()=>{
  const file=upload.files[0]; upload.value='';
  if(!file)return;
  setBusy(true);
  try{draft.avatar=await pixelate(file);gallery()}
  catch{errorScreen('读不到这张照片，换一张试试。',()=>{gallery();upload.click()},gallery)}
  finally{setBusy(false)}
};
function preview(item,claim){
  frame(claim?'claim':'preview',claim?'确认联系人':'名片预览',
    claim?'认错了':'返回',claim?()=>showList(list):gallery,
    claim?'是我':'保存',()=>submit(item,claim));
  const detail=element('div','card-text');
  detail.append(element('span','serial',item.id?'No. '+item.id:'402  /  新名片'),element('span','card-name',item.name.trim()));
  display.append(avatarOf(item.avatar),detail);
}
async function submit(item,claim){
  if(busy)return;
  const editing=Boolean(me);
  setBusy(true);
  try{
    me=await (claim?cards.claim(item.id):editing?cards.update(item):cards.create(item));
    draft=null; previousScroll=0;
    display.replaceChildren();
    room.beep(1320,.12);room.beep(1580,.15,.12);
    waitMouse();
  }catch(e){
    if(e.code==='AUTH'||e.code==='FULL'){
      cards.signOut(); me=null; line=part=0; previousScroll=0;
      errorScreen(e.message,directory,directory);
      control(action,'通讯录',directory);
    }else errorScreen(e.message,()=>submit(item,claim),()=>preview(item,claim));
  }finally{setBusy(false)}
}

// The four navigation keys also work with a keyboard. Digits select a
// contact by permanent number or one of the eight photographs.
function keypress(key){
  if(!inPhase('game')||busy)return;
  if(key==='back'||key==='*')return cancel.click();
  if(key==='ok'||key==='#')return action.click();
  if(key==='up'||key==='down'){
    const step=key==='up'?-1:1;
    if(page==='list')focusRow(selected+step);
    else if(page==='gallery'&&presets){
      const pos=Number(draft.avatar[1])||0;
      chooseAvatar('p'+(pos?((pos-1+step+8)%8)+1:step===1?1:8));
    }else $('.card-name')?.scrollBy(0,step*32);
  }else if(page==='name-entry'){
    const field=$('#nickname');
    field.setRangeText(key,field.selectionStart,field.selectionEnd,'end');
    field.dispatchEvent(new Event('input'));field.focus();
  }else if(page==='gallery'&&presets&&/^[1-8]$/.test(key))chooseAvatar('p'+key);
  else if(page==='list')$(key==='0'?'.row.add':'[data-id="0'+key+'"]')?.click();
  room.beep(660);
}
$('#keys').onclick=e=>{
  const button=e.target.closest('button');
  if(button)keypress(button.dataset.key);
};
document.addEventListener('keydown',e=>{
  if(e.repeat||e.isComposing||e.keyCode===229||e.target.tagName==='INPUT'||e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.target.closest('button')&&['Enter',' '].includes(e.key))return;
  if(inPhase('intro')&&['Enter',' '].includes(e.key))$('#pickup').click();
  else if(inPhase('talk')){
    if(['Enter',' ','ArrowRight'].includes(e.key))dialog.click();
    else if(e.key==='ArrowLeft')back.click();
    else if(e.key==='Escape')waitMouse();
  }else if(inPhase('game')){
    const map={Enter:'ok',Escape:'back',ArrowDown:'down',ArrowUp:'up'};
    if(map[e.key]||/^[0-9*#]$/.test(e.key)){e.preventDefault();keypress(map[e.key]||e.key)}
  }
});
function keyboardOffset(){
  const vv=window.visualViewport;
  if(!vv)return;
  handset.style.marginTop='';
  if(document.activeElement?.id==='nickname'){
    const bottom=$('#screen').getBoundingClientRect().bottom;
    handset.style.marginTop=Math.min(0,vv.height+vv.offsetTop-bottom-12)+'px';
  }
}
window.visualViewport?.addEventListener('resize',keyboardOffset);
document.addEventListener('focusout',()=>requestAnimationFrame(keyboardOffset));
window.addEventListener('hashchange',()=>location.reload());
waitMouse();
