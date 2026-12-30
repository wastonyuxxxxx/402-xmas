// The shared book is authoritative. The browser keeps only the current scene,
// one unsent attempt and its receipt, all in memory for this visit.
function createPoll(){
  let state=null, pending=null, sequence=0, checking=null;
  function syncProfile(fresh){
    if(fresh.name && me && fresh.name!==me.name){
      me.name=fresh.name;
      notice.rename(me.name);
      if(inPhase('talk')&&!typing&&script[line]?.[1]?.includes('{{name}}'))finishLine();
    }
    // Refresh only the changed rows. Never move the cursor or turn a page.
    if(page!=='ballot'||!fresh.cards)return;
    if(display.querySelectorAll('.row[data-id]').length!==fresh.cards.length&&fresh.next===state.next){
      const current=rows()[selected]?.dataset.id;
      render(fresh.cards);
      focusRow(current?fresh.cards.findIndex(c=>c.id===current):fresh.cards.length);
      return;
    }
    for(const card of fresh.cards){
      const row=display.querySelector('[data-id="'+card.id+'"]');
      if(!row)continue;
      row.querySelector('.nickname').textContent=card.name;
      if(row.currentPhoto!==card.avatar){
        row.firstElementChild.replaceWith(avatarOf(card.avatar));
        row.currentPhoto=card.avatar;
      }
    }
  }
  const inStory=()=>['voting','waiting','ending','finished'].includes(chapter);
  const title=()=> '投票  '+(state.completed+1)+'/'+state.total;

  function tell(progress,{tail=[],opening=true}={}){
    sequence++;
    // Only the host can move the room past the letter. Stop even a paused
    // SMS or its mouse interlude before the next tap at the fireplace.
    if(!inStory())notice.dismiss();
    pending=null;
    state=progress;
    const question=topics.questions[state.next];
    if(question){
      const lead=opening ? (state.completed?topics.resume:topics.opening) : [];
      startChapter('voting',false,[...tail,...lead,...question.dialog]);
    }else if(state.phase==='open'&&state.total<Object.keys(topics.questions).length){
      startChapter('waiting',false,[...tail,[0,state.total?'这一轮都记好了，等下一轮吧。':'暂时没有开放的奖项，等会儿再来吧。']]);
    }else{
      const end=state.completed===state.total?topics.closing:topics.early;
      startChapter('ending',false,[...tail,...end]);
    }
    display.replaceChildren();
    waitMouse();
  }

  function resetIdentity(){
    sequence++;
    state=pending=null;
    notice.dismiss();
    cards.signOut();
    me=null;
    startChapter('intro');
    waitPhone();
  }
  async function identify(confirmed){
    sequence++;
    state=pending=null;
    checking=null;
    draft=null;
    directoryCursor=null;
    setBusy(true);
    try{
      const result=confirmed?.phase?confirmed:await cards.progress();
      syncProfile(result);
      state=result;
      display.replaceChildren();
      if(result.phase==='ready'){
        startChapter('after',true);
        waitMouse();
      }else{
        tell(result);
        playLine();
      }
    }catch(e){
      frame('error','通讯录','返回',resetIdentity,'重试',identify);
      display.append(element('span','notice',e.code==='AUTH'?e.message:'暂时连不上通讯录，稍后再试。'));
    }finally{setBusy(false)}
  }
  function afterTalk(){
    if(chapter==='waiting'){
      startChapter('waiting',false,[script[script.length-1]]);
      return waitMouse();
    }
    if(chapter==='finished')return room.wait(null);
    if(chapter==='ending'){
      startChapter('finished',false,[[null,state.phase==='closed'?topics.closed:topics.complete]]);
      return waitMouse();
    }
    waitPhone('ballot');
  }
  function replayEnding(){
    startChapter('ending',false,state.completed===state.total?topics.closing:topics.early);
    playLine();
  }
  function replay(){
    if(pending)return;
    startChapter('voting',false,topics.questions[state.next].dialog);
    waitMouse();
  }
  // A host transition can end the letter but never an edit or a vote in flight.
  const canSync=()=>me && state && !busy && !document.hidden &&
    task!=='directory' && !inPhase('zoom');
  function sync(){
    if(!canSync())return;
    if(!checking){
      const request=refresh().finally(()=>{if(checking===request)checking=null});
      checking=request;
    }
    return checking;
  }
  async function listen(){
    // A tap immediately after opening must wait for the actual room phase.
    const guest=me;
    if(!guest&&chapter==='intro')await Promise.race([dialogueReady,new Promise(done=>setTimeout(done,400))]);
    if(guest&&state?.phase!=='closed')await sync();
    if(guest===me&&task==='mouse'&&inPhase('intro'))playLine();
  }
  async function refresh(){
    const version=sequence;
    try{
      const fresh=await cards.progress(pending,page==='ballot'&&inPhase('game'));
      if(version!==sequence||!canSync())return;
      syncProfile(fresh);
      if(pending && fresh.accepted)return acknowledge(fresh);
      if(fresh.phase===state.phase&&fresh.completed===state.completed&&fresh.next===state.next&&fresh.total===state.total)return;
      if(fresh.phase==='open'&&fresh.next&&fresh.next===state.next){
        state=fresh;
        if(page==='ballot'&&display.dataset.topic===state.next){
          const caption=document.querySelector('#caption');
          if(caption.lastChild?.nodeType===3)caption.lastChild.data=title();
        }
        return;
      }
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
    frame('ballot',title(),'返回',pausePhone,'选择',()=>rows()[selected]?.click());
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
        btn.currentPhoto=card.avatar;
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
    frame('loading',title(),'返回',pausePhone,'',()=>{});
    action.disabled=true;
    display.append(element('span','notice','正在读取…'));
    try{
      // Read the active question and eligible guests in one database snapshot.
      const fresh=await cards.progress(null,true);
      if(version!==sequence)return;
      if(fresh.next!==state.next)return tell(fresh);
      state=fresh;
      if(!fresh.cards.some(card=>card.id===me.id))throw Error('名片没有读全。');
      render(fresh.cards);
    }catch(e){
      if(version!==sequence)return;
      if(e.code==='AUTH')return resetIdentity();
      frame('error',title(),'返回',pausePhone,'重试',open);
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
  return {identify,afterTalk,inStory,open,sync,listen,replay,replayEnding};
}
