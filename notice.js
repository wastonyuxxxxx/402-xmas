// Persist the mouse dialogue stage only. Page and aside state live for one reading.
function createNoticeReader({display, frame, pause, interrupt, putAway}) {
  const keys = document.querySelector('#sms-pages');
  const caption = document.querySelector('#caption');
  const prefix = '402.notice.' + story.sent + (document.querySelector('meta[name="shared"]') ? '.shared.' : '.demo.');
  const cache = new Map();
  let topics;
  let id, progress, person, pages=[], cursor=0, active=false;
  function saveStage(stage) {
    cache.set(id,stage);
    try { localStorage.setItem(prefix+id,JSON.stringify({stage})); } catch {}
  }
  function identify(number) {
    id=number;
    active=false;
    let stage=cache.get(id);
    if(!stage){
      try {stage=JSON.parse(localStorage.getItem(prefix+id))?.stage} catch {}
    }
    if(stage==='closed')return 'outro';
    if(stage==='read')return 'again';
    if(stage==='reading')return 'resume';
    return 'after';
  }
  function finishOutro() {
    saveStage('read');
  }

  function letterFrame(...controls) {
    frame('sms','来信',...controls);
    caption.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 16 14" aria-hidden="true" shape-rendering="crispEdges"><path fill-rule="evenodd" d="M0 1h16v12H0zm2 2v1h2v1h2v1h4V5h2V4h2V3zm0 3v5h12V6h-2v1h-2v1H6V7H4V6z"/></svg>');
  }
  function body(text) {
    const el=document.createElement('div');
    el.className='sms-copy';
    el.textContent=text;
    return el;
  }
  // Measure actual line breaks in the live handset, not a fixed character
  // budget. Restore the same text anchor when fonts or orientation change.
  function paginate() {
    if(!active)return;
    // Use the handset's own five rendered line boxes, including font rounding.
    const probe=body('来\n信\n来\n信\n来');
    display.replaceChildren(probe);
    const height=Math.min(display.clientHeight,probe.offsetHeight);
    if(!height)return;
    const fits=text=>{
      probe.textContent=text;
      return probe.offsetHeight<=height;
    };
    pages=[];
    for(const topic of topics){
      const text=topic.text.replaceAll('{{name}}',()=>person);
      const chars=Array.from(text);
      let start=0;
      while(start<chars.length){
        let lo=start+1,hi=chars.length;
        while(lo<hi){
          const mid=Math.ceil((lo+hi)/2);
          if(fits(chars.slice(start,mid).join('')))lo=mid;
          else hi=mid-1;
        }
        let end=lo;
        if(end<chars.length){
          // Fit consecutive paragraphs, favouring a complete sentence
          // when the next paragraph only partially fits on the LCD.
          const stop=start+Math.floor((lo-start)*.60);
          for(let n=end;n>stop;n--){
            if(/[。！？\n]/.test(chars[n-1])){end=n;break}
          }
          while(end>start+1 && /[，。、！？）》]/.test(chars[end]))end--;
        }
        const copy=chars.slice(start,end).join('').trimEnd();
        let next=end;
        while(next<chars.length && /\s/.test(chars[next]))next++;
        pages.push({topic,start,copy,last:next===chars.length});
        start=next;
      }
    }
    const first=pages.findIndex(p=>p.topic.id===progress.topic);
    cursor=Math.max(first,0);
    while(pages[cursor+1]?.topic===pages[cursor].topic && pages[cursor+1].start<=progress.offset)cursor++;
    show();
  }
  function show() {
    const {topic,start,copy,last}=pages[cursor];
    const final=cursor===pages.length-1;
    letterFrame(cursor?'上一页':'返回',previous,
      final?'收好':last&&topic.aside?'继续':'下一页',next);
    display.dataset.topic=topic.id;
    keys.textContent=(cursor+1)+'/'+pages.length;
    display.append(body(copy));
    progress.topic=topic.id;
    progress.offset=start;
  }
  function previous() {
    if(!cursor)return pause();
    cursor--;
    show();
  }
  function next() {
    const {topic,last}=pages[cursor];
    if(last && topic.aside && !progress.heard.includes(topic.aside)){
      progress.heard.push(topic.aside);
      interrupt(topic.aside);
      return;
    }
    if(cursor===pages.length-1){
      active=false;
      saveStage('closed');
      putAway();
      return;
    }
    cursor++;
    show();
  }
  function open(name) {
    person=name;
    topics=story.notice;
    progress={topic:topics[0].id,offset:0,heard:[]};
    saveStage('reading');
    active=true;
    letterFrame('返回',pause,'下一页',next);
    paginate();
  }
  function dismiss(){
    active=false;
    if(inAside())room.aside(false);
    scene.removeAttribute('data-reading');
  }
  function rename(name){
    if(!active||person===name)return;
    person=name;
    paginate();
  }
  new ResizeObserver(()=>{if(active)paginate()}).observe(display);
  window.addEventListener('pageshow',event=>{
    if(event.persisted&&active&&!inAside())open(person);
  });
  document.fonts.ready.then(()=>{if(active)paginate()});
  return {identify,open,finishOutro,dismiss,rename};
}
