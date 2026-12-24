// The shared book is authoritative. The browser keeps only the current scene,
// one unsent attempt and its receipt, all in memory for this visit.
function createPoll(){
  let state=null, pending=null, bookmark=null, sequence=0, checking=null;
  const inStory=()=>['voting','ending','finished'].includes(chapter);
  const title=()=> '心里话  '+(state.completed+1)+'/'+state.total;

  function tell(progress,{recognized=false,tail=[],opening=true}={}){
    sequence++;
    pending=null;
    state=progress;
    const question=topics.questions[state.next];
    if(question){
      const lead=opening ? (state.completed?topics.resume:topics.opening) : [];
      startChapter('voting',recognized,[...tail,...lead,...question.dialog]);
    }else{
      const end=state.completed===state.total?topics.closing:topics.early;
      startChapter('ending',recognized,[...tail,...end]);
    }
    display.replaceChildren();
    waitMouse();
  }

  function resetIdentity(){
    sequence++;
    state=pending=bookmark=null;
    cards.signOut();
    me=null;
    startChapter('intro');
    waitMouse();
  }
  async function identify(){
    sequence++;
    state=pending=bookmark=null;
    draft=null;
    directoryCursor=null;
    setBusy(true);
    try{
      const result=await cards.progress();
      state=result;
      display.replaceChildren();
      if(result.phase==='ready')waitMouse();
      else tell(result,{recognized:true});
    }catch(e){
      frame('error','通讯录','返回',resetIdentity,'重试',identify);
      display.append(element('span','notice',e.code==='AUTH'?e.message:'暂时连不上通讯录，稍后再试。'));
    }finally{setBusy(false)}
  }
  function afterTalk(){
    if(chapter==='finished'){
      const end=state.completed===state.total?topics.closing:topics.early;
      startChapter('ending',false,end);
      return playLine();
    }
    if(chapter==='ending'){
      startChapter('finished',false,[[null,state.phase==='closed'?topics.closed:topics.complete]]);
      return waitMouse();
    }
    waitPhone('ballot');
  }
  function replay(){
    if(pending)return;
    startChapter('voting',false,topics.questions[state.next].dialog);
    waitMouse();
  }
  function reread(){
    if(!inStory())return;
    bookmark={chapter,script,line,part};
    waitPhone('notice');
  }
  function returnFromNotice(){
    if(!bookmark)return false;
    notice.finishOutro();
    ({chapter,script,line,part}=bookmark);
    bookmark=null;
    waitMouse();
    sync();
    return true;
  }

  // Do not redraw the list during a cast, switch the card in an editor,
  // interrupt a text message or advance the story on a delayed response.
  const canSync=()=>me && state && !busy && !document.hidden && !bookmark &&
    task!=='directory' && !(task==='notice' && (page==='sms'||inAside())) &&
    !(inPhase('talk') && !inStory());
  function sync(){
    if(!canSync())return;
    if(!checking)checking=refresh().finally(()=>{checking=null});
    return checking;
  }
  async function listen(){
    // Someone may tap immediately after putting away the SMS, between polls.
    // Preserve that one tap while checking for the opening, without holding
    // up the first-night story on a slow connection.
    if(state?.phase==='ready'&&me){
      await Promise.race([sync(),new Promise(resolve=>setTimeout(resolve,650))]);
    }
    if(task==='mouse'&&inPhase('intro'))playLine();
  }
  async function refresh(){
    const version=sequence;
    try{
      const fresh=await cards.progress(pending);
      if(version!==sequence||!canSync())return;
      if(pending && fresh.accepted)return acknowledge(fresh);
      if(fresh.phase===state.phase&&fresh.completed===state.completed)return;
      if(fresh.phase==='closed'&&['ending','finished'].includes(chapter)&&fresh.completed===state.completed){
        state=fresh;
        if(chapter==='finished'){
          script=[[null,topics.closed]];
          if(inPhase('talk'))speech.textContent=topics.closed;
        }
        return;
      }
      if(fresh.phase!=='ready')tell(fresh);
    }catch(e){
      if(version===sequence&&canSync()&&e.code==='AUTH')resetIdentity();
    }
  }
  if(cards.shared){
    setInterval(sync,4000);
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('pageshow',sync);
    window.addEventListener('online',()=>{
      if(pending && !busy && page==='unconfirmed' && inPhase('game'))send(true);
      else sync();
    });
  }

  function render(data){
    const q=topics.questions[state.next];
    frame('ballot',title(),'回听',replay,'选择',()=>rows()[selected]?.click());
    const bubble=document.createElementNS('http://www.w3.org/2000/svg','svg');
    bubble.setAttribute('viewBox','0 0 18 14');
    bubble.setAttribute('aria-hidden','true');
    bubble.innerHTML='<path fill-rule="evenodd" d="M3 0h12v1h2v2h1v5h-1v2h-2v1H7v1H5v1H3v-3H1V8H0V3h1V1h2zm0 2v1H2v5h1v1h2v1h1V9h9V8h1V3h-1V2zM4 5h2v2H4zm4 0h2v2H8zm4 0h2v2h-2z"/>';
    $('#caption').prepend(bubble);
    display.dataset.topic=state.next;
    const menu=element('div','ballot-options');
    const heart=element('div','heart');
    heart.append(element('span','',q.heart));
    display.append(heart,menu);
    for(const card of [...data,null]){
      const btn=element('button',card?'row':'row abstain');
      if(card){
        btn.dataset.id=card.id;
        btn.append(avatarOf(card.avatar),element('span','number',card.id),element('span','nickname',card.name));
      }else btn.append(element('span','pass-icon','…'),element('span','pass-copy',q.skip));
      btn.onclick=()=>{
        if(busy||pending||page!=='ballot')return;
        pending={topic:state.next,target:card?.id??null,receipt:cards.receipt()};
        send(false);
      };
      menu.append(btn);
    }
    focusRow(0);
    if(!presets)loadPictures().catch(()=>{});
  }

  async function open(){
    const version=++sequence;
    frame('loading',title(),'回听',replay,'',()=>{});
    action.disabled=true;
    display.append(element('span','notice','正在读取…'));
    try{
      const [fresh,list]=await Promise.all([cards.progress(),cards.list()]);
      if(version!==sequence)return;
      if(fresh.next!==state.next)return tell(fresh);
      if(list.length!==8)throw Error('名片没有读全。');
      render(list);
    }catch(e){
      if(version!==sequence)return;
      if(e.code==='AUTH')return resetIdentity();
      frame('error',title(),'回听',replay,'重试',open);
      display.append(element('span','notice','暂时连不上通讯录，稍后再试。'));
    }
  }

  function acknowledge(fresh){
    const q=topics.questions[pending.topic];
    const tail=pending.target===null?q.passed:q.picked;
    // A second device may have advanced several questions by now.
    if(fresh.completed!==state.completed+1)return tell(fresh);
    tell(fresh,{tail,opening:false});
  }
  async function send(retry){
    if(!pending||busy)return;
    sequence++;
    frame('loading',title(),'',()=>{},'',()=>{});
    display.append(element('span','notice','正在保存…'));
    setBusy(true);
    try{
      // A lost ACK is checked before any new write. If another device
      // answered, resume from the server without inferring how it voted.
      let fresh=retry?await cards.progress(pending):null;
      if(!fresh||(!fresh.accepted&&fresh.next===pending.topic))fresh=await cards.vote(pending);
      if(fresh.accepted)return acknowledge(fresh);
      if(fresh.next!==pending.topic)return tell(fresh);
      throw Error('unconfirmed');
    }catch(e){
      if(e.code==='AUTH')return resetIdentity();
      frame('unconfirmed',title(),'返回',pausePhone,'重试',()=>send(true));
      display.append(element('span','notice','还没收到保存结果。再试一次？'));
    }finally{setBusy(false)}
  }
  return {identify,afterTalk,inStory,open,reread,returnFromNotice,sync,listen};
}
