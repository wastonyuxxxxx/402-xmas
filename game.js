const $ = selector => document.querySelector(selector);
const scene = $('#scene'), handset = $('#handset'), dialog = $('#dialog');
const display = $('#display'), action = $('#action'), speech = $('#speech');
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
const back=$('#back-line'), change=$('#switch-id');
const skipLines=$('#skip-lines');
let me=null, line=0, part=0, typing, presets, loadingPresets;
let chapter='intro',script=story.intro;
const inAside=()=>scene.hasAttribute('data-aside');
function currentLine(){
  const [who,text]=script[line];
  return [who,text.replaceAll('{{name}}',()=>me?.name||'')];
}
function startChapter(key,justRecognized=false,lines=story[key]){
  stopText();
  chapter=key;
  script=justRecognized?[...story.recognized,...lines]:lines;
  part=line=0;
}
function stopText(){
  clearTimeout(typing);
  room.stopChatter();
  typing=null;
}
function finishLine(){
  clearTimeout(typing); typing=null;
  room.stopChatter();
  const [who,text]=currentLine();
  speech.textContent=text;
  part=Array.from(text).length;
  dialog.classList.remove('typing');
  mousePortrait.rest(who);
}
function playLine(){
  stopText();
  if(!inAside())room.talk();
  if(!presets&&!loadingPresets&&(!cards.shared||me||earlyBook))loadPictures().catch(()=>{});
  const [who,text]=currentLine(), chars=Array.from(text);
  const finished=chapter==='finished';
  back.hidden=finished;
  skipLines.hidden=finished;
  dialog.classList.toggle('finished',finished);
  if(finished){
    dialog.classList.remove('typing');
    $('.name').textContent='平安夜的观察笔记';
    speech.textContent=text;
    return;
  }
  back.disabled=line===0;
  $('.name').textContent=story.names[who];
  dialog.classList.add('typing');
  mousePortrait.rest(who);
  const tick=()=>{
    const glyph=chars[part++];
    speech.textContent=chars.slice(0,part).join('');
    const letter=/[\p{L}\p{N}]/u.test(glyph);
    if(letter){
      room.chirp(who);
      mousePortrait.speak(who);
    }
    if(part>=chars.length){
      typing=setTimeout(finishLine,letter?95:30);
    }else{
      const delay=/[，、。！？：…,.!?]/.test(glyph)?142:(who?99:78);
      typing=setTimeout(tick,delay);
    }
  };
  if(part>=chars.length)finishLine();
  else if(reduced){finishLine();if(/[\p{L}\p{N}]/u.test(text))room.chirp(who)}
  else tick();
}
let task='mouse';
function waitMouse(){
  stopText();
  task='mouse';
  if(chapter==='again')return room.wait(null);
  room.wait('mouse',voting.listen);
}
function openLetter(){
  task='notice';
  notice.open(me.name);
  room.pickup(()=>{});
}
function finishLetter(){
  notice.dismiss();
  display.replaceChildren();
  startChapter('again');
  waitMouse();
  voting.sync();
}
function waitPhone(next='directory'){
  stopText();
  if(next!=='resume')task=next;
  room.wait('phone',()=>{
    // Fetch while the phone travels up from the floor.
    if(next==='notice')return openLetter();
    else if(next==='ballot')voting.open();
    else if(next==='directory'||page==='list'||page==='directory-error')directory();
    room.pickup(()=>{});
  });
  if(task==='notice')voting.sync();
}
function finishTalk(){
  stopText();
  part=line=0;
  if(inAside()){
    room.aside(false);
    return;
  }
  if(voting.inStory())return voting.afterTalk();
  waitPhone(me?'notice':'directory');
}
dialog.onclick=()=>{
  if(typing)finishLine();
  else if(line===script.length-1)finishTalk();
  else {line++;part=0;playLine()}
};
back.onclick=()=>{if(line){line--;part=0;playLine();finishLine()}};
skipLines.onclick=finishTalk;
function closeTalk(){
  const letterIntroduced=(chapter==='after'||chapter==='again')&&!typing&&line===script.length-1;
  if(inAside()||letterIntroduced)return finishTalk();
  waitMouse();
}
$('#close-talk').onclick=closeTalk;
// Recheck availability on selection, in case the host changed phase mid-menu.
function menuActions(){
  const available=me && !busy && !inPhase('zoom') && task!=='directory' &&
    !(task==='ballot' && (page==='loading'||page==='unconfirmed'));
  change.hidden=!available;
  $('#reopen').hidden=!(available && !voting.inStory() && (task==='notice'||chapter==='again'));
  $('#replay-topic').hidden=!(available && chapter==='voting' && task==='ballot');
  $('#replay-ending').hidden=!(available && chapter==='finished');
}
$('#menu-toggle').addEventListener('click',menuActions);
function menuAction(button,run){
  button.onclick=()=>{
    menuActions();
    room.closeMenu();
    if(!button.hidden)run();
  };
}
function openFromMenu(next){
  const raised=inPhase('game');
  stopText();
  notice.dismiss();
  if(!raised)room.wait('phone',()=>{});
  task=next;
  if(next==='notice')notice.open(me.name);
  else directory();
  if(!raised)room.pickup(()=>{});
}
menuAction(change,()=>{
  // Keep the old card and its votes until a new identity is confirmed.
  if(task==='notice')startChapter('again');
  draft=null;
  directoryCursor=null;
  openFromMenu('directory');
});
menuAction($('#reopen'),()=>openFromMenu('notice'));
menuAction($('#replay-topic'),()=>voting.replay());
menuAction($('#replay-ending'),()=>voting.replayEnding());

const cancel=$('#cancel'), putDown=$('#put-down'), upload=$('#upload'), uploadBtn=$('#upload-btn');
let page='', refreshInFlight=false, draft=null, busy=false, selected=0, list=[], directoryCursor=null;
function pausePhone(){
  if(busy)return;
  document.activeElement?.blur();
  if(page==='sms'){
    notice.dismiss();
    return waitPhone('notice');
  }
  waitPhone('resume');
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
  scene.toggleAttribute('data-reading',kind==='sms');
  $('#sms-pages').hidden=kind!=='sms';
  $('#list-pages').hidden=true;
  delete display.dataset.topic;
  display.className=kind;
  display.replaceChildren();
  $('#caption').textContent=title;
  control(cancel,left,onLeft);
  control(action,right,onRight);
  uploadBtn.hidden=kind!=='gallery';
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
  if(!loadingPresets)loadingPresets=cards.portraits().then(async data=>{
    const images=await Promise.all(Array.from({length:8},async (_,i)=>{
      const key='p'+(i+1),src=data?.[key];
      if(data?.lcd?.[key])return [key,atob(data.lcd[key])];
      if(!src?.startsWith('data:image/webp;base64,'))throw new Error('头像没有下载完整。');
      const image=new Image();
      image.src=src;
      await image.decode();
      return [key,image];
    }));
    presets=Object.fromEntries(images);
    // Cache the same small two-bit samples even if a relay still returns
    // the previous full-sized format. Never persist the colour photos.
    if(cards.shared&&!data.lcd){
      try{cards.saveLCD(Object.fromEntries(images.map(([key,img],i)=>[key,lcd.pack(img,i)])))}catch{}
    }else if(data.lcd&&!data.local)cards.saveLCD(data.lcd);
    display.querySelectorAll('[data-preset]').forEach(placeholder=>{
      placeholder.replaceWith(avatarOf(placeholder.dataset.preset,placeholder.dataset.large==='true'));
    });
    return presets;
  }).finally(()=>loadingPresets=null);
  return loadingPresets;
}
const fullPictures=new Map();
async function fullPicture(id){
  if(!fullPictures.has(id)){
    const task=cards.portraits(id).then(async data=>{
      const image=new Image();
      image.src=data[id];
      await image.decode();
      return image;
    }).catch(err=>{fullPictures.delete(id);throw err});
    fullPictures.set(id,task);
  }
  return fullPictures.get(id);
}
const side=48, localPhotos=new WeakMap();
function samples(value){
  const c=document.createElement('canvas');
  c.width=c.height=side;
  const ctx=c.getContext('2d'),pixels=ctx.createImageData(side,side);
  const raw=atob(value.slice(4));
  for(let i=0,j=0;i<raw.length;){
    for(let k=0;k<3;k++)pixels.data[j++]=raw.charCodeAt(i++);
    pixels.data[j++]=255;
  }
  ctx.putImageData(pixels,0,0);
  return c;
}
function sourceOf(value,localPhoto){
  return value.startsWith('rgb:') ? localPhoto||samples(value) : presets?.[value];
}
function avatarOf(value,large=false,localPhoto){
  const source=sourceOf(value,localPhoto);
  if(typeof source==='string')return lcd.unpack(source,large);
  if(!source){
    const img=element('img','preset');
    img.alt='';
    img.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><path fill="#32431f" d="M4 1h4v1h1v4H8v1H4V6H3V2h1zM2 9h2V8h4v1h2v2H2z"/></svg>');
    img.dataset.preset=value;
    if(large)img.dataset.large='true';
    return img;
  }
  const index=value.startsWith('p')?Number(value[1])-1:-1;
  // Zoom in for recognition in the picker, show the full frame on a card.
  return lcd.render(source,index,large?96:48,'green',!large);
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
    // Use a separate local crop for the draft. It never goes in the card payload.
    const print=document.createElement('canvas');
    print.width=print.height=Math.min(480,d);
    print.getContext('2d').drawImage(source,(w-d)/2,(h-d)/2,d,d,0,0,print.width,print.height);
    localPhotos.set(draft,print);
    return 'rgb:'+btoa(bytes);
  }finally{ URL.revokeObjectURL(url); }
}

// A fixed LCD page changes only on a key press. Never scroll the viewport
// to find an off-screen button, even when tabbing or restoring a card.
function rows(){return Array.from(display.querySelectorAll('.row'))}
function rowsPerPage(){return page==='ballot'?2:3}
function focusRow(n){
  const options=rows();
  const size=rowsPerPage(),count=Math.ceil(options.length/size);
  if(!count)return;
  selected=Math.max(0,Math.min(n,options.length-1));
  const current=Math.floor(selected/size);
  options.forEach((btn,i)=>{
    btn.hidden=Math.floor(i/size)!==current;
    btn.classList.toggle('selected',i===selected);
  });
  if(page==='list')directoryCursor=options[selected].dataset.id||null;
  const indicator=$('#list-pages');
  indicator.hidden=count===1;
  indicator.textContent=(current+1)+'/'+count+' 页';
  indicator.setAttribute('aria-label','第 '+(current+1)+' 页，共 '+count+' 页，用手机上下键翻页');
}
function turnListPage(step){
  const size=rowsPerPage(),count=Math.ceil(rows().length/size);
  if(count<2)return;
  const next=(Math.floor(selected/size)+step+count)%count;
  focusRow(next*size);
}
function newContact(){
  const add=element('button','row add');
  add.append(element('span','plus','＋'),element('span','','新建我的名片'));
  add.onclick=()=>{directoryCursor=null;namePage({name:'',avatar:''})};
  return add;
}
let shownPhase=null;
function showList(data,stale=false){
  list=data;
  shownPhase=cards.entryPhase();
  showingCache=stale;
  const lastId=!me&&cards.last();
  const last=list.find(item=>item.id===lastId);
  const full=list.length>=8;
  frame('list',(stale?'上次名单  ':'通讯录  ')+list.length+'/8',me?'返回':'刷新',me?waitMouse:directory,'选择',()=>rows()[selected]?.click());
  const ended=shownPhase==='closed'||shownPhase==='cleared';
  if(!full&&!ended)display.append(newContact());
  for(const item of list){
    const btn=element('button','row');
    btn.dataset.id=item.id;
    btn.append(avatarOf(item.avatar),element('span','number',item.id),element('span','nickname',item.name));
    const own=me?.id===item.id;
    if(own)btn.append(element('small','','我 · 编辑'));
    else if(item===last)btn.append(element('small','','上次使用'));
    btn.onclick=()=>{
      directoryCursor=item.id;
      if(own)namePage({...item});
      else preview(item,true);
    };
    if(item===last)display.prepend(btn);
    else display.append(btn);
  }
  if(!list.length&&ended){
    display.append(element('span','notice',shownPhase==='cleared'?'活动已结束，通讯录已清理。':'活动已结束，不能再新建名片。'));
    control(action,'刷新',directory);
    control(cancel,'返回',pausePhone);
  }else if(!list.length){
    const icon=element('div','book');
    icon.innerHTML='<svg viewBox="0 0 32 24" aria-hidden="true"><path fill-rule="evenodd" d="M4 0h22v2h2v20h-2v2H4v-4H1v-2h3v-5H1v-2h3V6H1V4h3zm2 2v2h2v2H6v5h2v2H6v5h2v2H6v2h20V2zm6 4h2V4h5v2h2v5h-2v2h-5v-2h-2zm-2 10h3v-2h7v2h3v4H10zM29 3h3v5h-3zm0 7h3v5h-3zm0 7h3v5h-3z"/></svg>';
    display.append(icon,element('div','hint','第一页还空着。要把名字写在这儿吗？'));
  }
  focusRow(rows().findIndex(btn=>btn.dataset.id===directoryCursor));
}
// Local hints let the user browse immediately. Only a live response can
// confirm a card, create a new identity or advance the room's phase.
let earlyBook=null,openingBook=false,reconnect,attempt=0,showingCache=false;
let entryTimer,warming=false;
function startEntry(){
  if(!cards.shared)return waitMouse();
  room.begin();
  if(cards.recent()&&cards.entryPhase())waitPhone();
  // If both routes stall, make the phone usable without waiting for a timeout.
  entryTimer=setTimeout(()=>{
    if(!page&&!me&&inPhase('intro')&&$('#pickup').hidden)waitPhone();
  },1300);
  warmDirectory();
}
function warmDirectory(){
  if(!cards.shared||me||page||document.hidden||warming)return;
  if(earlyBook&&(cards.entryPhase()!=='ready'||task==='directory'))return;
  warming=true;
  cards.list().then(data=>{
    if(page||me)return;
    clearTimeout(entryTimer);
    earlyBook={data,time:Date.now()};
    const started=['open','closed','cleared'].includes(cards.entryPhase());
    if(started&&task!=='directory'){
      // Also handle a host opening voting while the guest is still by the fire.
      waitPhone();
    }else if(inPhase('intro')&&$('#pickup').hidden)waitMouse();
    if(inPhase('talk')||task==='directory')loadPictures().catch(()=>{});
  }).catch(()=>{
    if(!page&&!me&&inPhase('intro')&&$('#pickup').hidden)waitPhone();
  }).finally(()=>{warming=false});
}
setInterval(warmDirectory,4000);
async function directory(){
  if(openingBook)return;
  clearTimeout(reconnect);
  openingBook=true;
  const warm=earlyBook;
  earlyBook=null;
  const cached=cards.recent();
  const ready=warm&&Date.now()-warm.time<30000;
  let slow;
  if(!ready&&cached){
    showList(cached,true);
    if(!presets)loadPictures().catch(()=>{});
  }else if(!ready){
    frame('loading','通讯录','返回',pausePhone,'',()=>{});
    action.disabled=true;
    const status=element('span','notice','正在读取…');
    display.append(status);
    if(cards.shared&&!cards.last()&&!me&&!['closed','cleared'].includes(cards.entryPhase())){
      slow=setTimeout(()=>{
        if(!status.isConnected||page!=='loading')return;
        const add=newContact();
        display.prepend(add);
        add.classList.add('selected');
        control(action,'选择',()=>add.click());
        status.textContent='正在同步已有名片…';
      },650);
    }
  }
  try{
    const data=ready?warm.data:await cards.list();
    attempt=0;
    if(!ready&&!['loading','list'].includes(page))return;
    showList(data);
    if(data===warm?.data&&Date.now()-warm.time>4000)refreshList(true);
    if(!presets)loadPictures().catch(()=>{});
  }catch(e){
    if(!['list','loading'].includes(page))return;
    if(cached&&['NETWORK','OFFLINE'].includes(e.code))return;
    errorScreen(e.message,directory,me?waitMouse:pausePhone);
    page='directory-error';
    if(e.code==='NETWORK'){
      reconnect=setTimeout(()=>{
        if(page==='directory-error'&&inPhase('game')&&!document.hidden)directory();
      },Math.min(30000,4000*2**attempt++));
    }
  }finally{openingBook=false;clearTimeout(slow)}
}
function returnDirectory(){
  if(!cards.shared)return showList(list);
  if(openingBook){
    const cached=cards.recent();
    if(cached)return showList(cached,true);
    frame('loading','通讯录','返回',pausePhone,'',()=>{});
    display.append(element('span','notice','正在读取…'));
    return;
  }
  if(showingCache||!list.length||!list.some(row=>row.id===directoryCursor))return directory();
  showList(list);
}
// Other guests may save while this phone stays open. Never refresh an editor.
async function refreshList(duringPickup=false){
  const visible=()=>inPhase('game')||(duringPickup&&inPhase('zoom'));
  if(page!=='list'||!visible()||document.hidden||refreshInFlight||(openingBook&&!duringPickup))return;
  refreshInFlight=true;
  const before=list;
  try{
    const data=await cards.list();
    if(page==='list'&&list===before&&visible()&&(showingCache||shownPhase!==cards.entryPhase()||JSON.stringify(before)!==JSON.stringify(data))){
      showList(data);
    }
  }catch{ /* Keep the last known list. Manual refresh reports network failures. */ }
  finally{refreshInFlight=false}
}
setInterval(refreshList,10000);
function restoreConnection(){
  if(document.hidden)return;
  if(!page&&!me)return warmDirectory();
  if(!inPhase('game'))return;
  if(page==='directory-error')directory();
  else if(page==='list')refreshList();
  else if(page==='gallery'&&!presets&&!loadingPresets)gallery();
}
document.addEventListener('visibilitychange',restoreConnection);
window.addEventListener('online',restoreConnection);
function namePage(data){
  draft=data;
  frame('name-entry',data.id?'编辑名片  '+data.id:'新建我的名片',data.id?'取消':'返回',
    returnDirectory,'下一步',()=>{if(draft.name.trim())gallery()});
  lcd.nameField(display,action,draft);
}
function chooseAvatar(value){
  draft.avatar=value;
  for(const btn of display.children)btn.setAttribute('aria-pressed',String(btn.dataset.avatar===value));
  action.disabled=!value;
  if(value.startsWith('p')){
    localPhotos.delete(draft);
    uploadBtn.textContent='上传照片';
  }
}
function gallery(){
  frame('gallery','选一张头像','返回',()=>namePage(draft),'预览',()=>preview(draft,false));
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
  for(const [position,id] of lcd.order.entries()){
    const btn=element('button','photo');
    btn.dataset.avatar='p'+id;
    btn.setAttribute('aria-label','头像 '+(position+1));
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
  const title=claim?'这是你吗？':'名片预览';
  frame(claim?'claim':'preview',item.id?title+'  '+item.id:title,
    claim?'不是我':'返回',claim?returnDirectory:gallery,
    claim?'是我':'保存',()=>submit(item,claim));
  const local=localPhotos.get(item);
  const open=()=>{
    const image=sourceOf(item.avatar,local);
    if(typeof image==='string'||(!image&&item.avatar.startsWith('p'))){
      const small=typeof image==='string'?lcd.unpack(image,true):avatarOf(item.avatar,true,local);
      return lcd.expand(small,()=>fullPicture(item.avatar));
    }
    if(image)lcd.show(image);
  };
  display.append(lcd.photoButton(open,avatarOf(item.avatar,true,local)),lcd.notes(item.name,open));
}
async function submit(item,claim){
  if(busy)return;
  const editing=!claim&&Boolean(item.id);
  if(claim&&cards.shared){
    frame('loading','通讯录','',()=>{},'',()=>{});
    display.append(element('span','notice','正在确认身份…'));
  }
  setBusy(true);
  try{
    me=await (claim?cards.claim(item.id,item):editing?cards.update(item):cards.create(item));
    if(!editing){
      if(cards.shared){
        const progress=me.progress;
        delete me.progress;
        return await voting.identify(progress);
      }
      startChapter('after',true);
    }
    draft=null; directoryCursor=null;
    display.replaceChildren();
    room.beep(1320,.12);room.beep(1580,.15,.12);
    waitMouse();
  }catch(e){
    if(e.code==='CHANGED'){
      cards.forgetBook();
      directoryCursor=null;
      errorScreen(e.message,directory,directory);
      control(action,'通讯录',directory);
    }else if(e.code==='AUTH'||e.code==='FULL'||e.code==='CLOSED'){
      cards.forgetBook();
      cards.signOut(); me=null; startChapter('intro'); directoryCursor=null;
      errorScreen(e.message,directory,directory);
      control(action,'通讯录',directory);
    }else errorScreen(e.message,()=>submit(item,claim),()=>preview(item,claim));
  }finally{setBusy(false)}
}

// The four navigation keys also work with a keyboard. Digits select a
// contact by permanent number or one of the eight photographs.
function keypress(key){
  if(!inPhase('game')||busy||inAside())return;
  if(key==='back'||key==='*')return cancel.click();
  if(key==='ok'||key==='#')return action.click();
  if(key==='up'||key==='down'){
    const step=key==='up'?-1:1;
    if(page==='sms')return (step<0?cancel:action).click();
    if(page==='ballot'||page==='list')turnListPage(step);
    else if(page==='gallery'&&presets){
      const pos=lcd.order.indexOf(Number(draft.avatar[1]));
      const next=pos<0?(step===1?0:7):(pos+step+8)%8;
      chooseAvatar('p'+lcd.order[next]);
    }
  }else if(page==='name-entry'){
    const field=$('#nickname');
    field.setRangeText(key,field.selectionStart,field.selectionEnd,'end');
    field.dispatchEvent(new Event('input'));field.focus();
  }else if(page==='gallery'&&presets&&/^[1-8]$/.test(key))chooseAvatar('p'+lcd.order[Number(key)-1]);
  else if(page==='ballot'&&/^[0-8]$/.test(key)){
    const index=rows().findIndex(row=>key==='0'?row.classList.contains('abstain'):row.dataset.id==='0'+key);
    if(index>=0)focusRow(index);
  }
  else if(page==='list')$(key==='0'?'.row.add':'[data-id="0'+key+'"]')?.click();
  room.beep(660);
}
$('#keys').onclick=e=>{
  const button=e.target.closest('button');
  if(button)keypress(button.dataset.key);
};
document.addEventListener('keydown',e=>{
  if(lcd.view.open)return;
  if(e.repeat||e.isComposing||e.keyCode===229||e.target.tagName==='INPUT'||e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.target.closest('button')&&['Enter',' '].includes(e.key))return;
  if(inPhase('intro')&&['Enter',' '].includes(e.key))$('#pickup').click();
  else if(inPhase('talk')||inAside()){
    if(['Enter',' ','ArrowRight'].includes(e.key))dialog.click();
    else if(e.key==='ArrowLeft')back.click();
    else if(e.key==='Escape')closeTalk();
  }else if(inPhase('game')){
    const map={Enter:'ok',Escape:'back',ArrowDown:'down',ArrowUp:'up'};
    if(page==='sms'){
      if(e.key==='Escape'){e.preventDefault();pausePhone();return}
      map.ArrowLeft='up';map.ArrowRight='down';
    }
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
window.visualViewport?.addEventListener('scroll',keyboardOffset);
document.addEventListener('focusin',e=>{if(e.target.id==='nickname')keyboardOffset()});
document.addEventListener('focusout',()=>requestAnimationFrame(keyboardOffset));
window.addEventListener('hashchange',()=>location.reload());
const notice=createNoticeReader({
  display,frame,pause:pausePhone,
  interrupt(key){
    startChapter(key);
    room.aside(true);
    playLine();
  },
  putAway:finishLetter
});
const voting=createPoll();
const dialogueReady=dialogue.load(({first,second})=>{
  Object.assign(story,first);
  Object.assign(topics,second);
  // Keep an already playing line intact, including its speaker and cursor.
  if(chapter==='intro'&&!inPhase('talk'))script=story.intro;
});
startEntry();
