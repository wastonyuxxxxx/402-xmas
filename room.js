// The story chooses a guided target, or two unmarked targets after the letter.
const room = (() => {
  const byId = id => document.getElementById(id);
  const scene = byId('scene'), handset = byId('handset');
  const target = byId('pickup'), reopen = byId('reopen'), background = byId('switch-view');
  const videos = [...scene.querySelectorAll('.movie video')];
  const ring = byId('ring'), soundButton = byId('sound');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const inRoom = () => ['intro', 'talk'].includes(scene.dataset.phase);
  let shot = 0, action, zoomTimer;

  // Anchor each arrow to the shot. The larger mouse hit box includes
  // both ends of the dance. Only the CSS arrow bobs, never the button.
  const cameras = [
    {phone:{x:487,y:364,w:106,h:90,tilt:-52},mouse:{x:244,y:390,w:236,h:150}},
    {phone:{x:466,y:384,w:118,h:98,tilt:-55},mouse:{x:300,y:385,w:200,h:174}},
    {phone:{x:322,y:319,w:92,h:74,tilt:-55},mouse:{x:405,y:410,w:172,h:122}}
  ];

  // Use the transformed video bounds so portrait cropping and widescreen
  // letterboxing have exactly the same geometry as the rendered film.
  function placeTarget() {
    if (scene.dataset.phase !== 'intro' || !action) return;
    const video = videos[shot];
    const {width, height} = video.getBoundingClientRect();
    const isContained = getComputedStyle(video).objectFit === 'contain';
    const scale = (isContained ? Math.min(width, height) : Math.max(width, height)) / 720;
    const originX = scene.clientWidth / 2 - 360 * scale;
    for(const button of [target,reopen]){
      if(button.hidden)continue;
      const object = cameras[shot][button.dataset.target];
      button.style.width = object.w * scale + 'px';
      button.style.height = object.h * scale + 'px';
      button.style.top = scene.clientHeight / 2 + (object.y - 360) * scale + 'px';
      button.style.left = originX + object.x * scale + 'px';
    }
  }
  new ResizeObserver(placeTarget).observe(scene);

  // Request playback on entry. If autoplay is denied, retry on a real
  // gesture without overriding the user's mute or seeking the soundtrack.
  let enabled = true, blocked = false, attempt = 0, audio, output;
  // One compact WAV, four recorded syllables per mouse. Fetch before the
  // first tap but only create the Web Audio context in a user gesture.
  const chatterData = fetch('assets/chatter.wav')
    .then(res => res.ok ? res.arrayBuffer() : null).catch(() => null);
  let syllables, speaking, voiceToken = 0;
  const muteKey='xmas.sound.muted';
  try{enabled=sessionStorage.getItem(muteKey)!=='yes'}catch{}
  function splitChatter(buffer) {
    const size = Math.floor(buffer.length / 8);
    const pcm = buffer.getChannelData(0);
    return Array.from({length:8}, (_,i) => {
      const clip = audio.createBuffer(1,size,buffer.sampleRate);
      clip.getChannelData(0).set(pcm.subarray(i*size,(i+1)*size));
      return clip;
    });
  }
  function stopChatter() {
    voiceToken++;
    if (!speaking) return;
    const now = audio.currentTime;
    speaking.gain.gain.setTargetAtTime(0,now,.002);
    speaking.source.stop(now+.009);
    speaking = null;
  }
  function chirp(who) {
    if (!enabled || !syllables || document.hidden) return;
    stopChatter();
    const token = voiceToken, start = performance.now();
    syllables.then(clips => {
      if (!clips || token !== voiceToken || performance.now()-start > 100 ||
          !enabled || document.hidden || (scene.dataset.phase !== 'talk' && !scene.hasAttribute('data-aside'))) return;
      const source = audio.createBufferSource(), gain = audio.createGain();
      source.buffer = clips[who*4 + Math.floor(Math.random()*4)];
      gain.gain.value = (who ? .48 : .54) * (.88 + Math.random()*.12);
      source.connect(gain).connect(output);
      speaking = {source,gain};
      source.onended = () => {
        if (speaking?.source === source) speaking = null;
        source.disconnect();
        gain.disconnect();
      };
      source.start();
    });
  }
  const wantsMusic = () => enabled && scene.dataset.phase === 'intro' && !document.hidden;
  function showSound() {
    // A browser refusal is different from a deliberate mute. In dialogue
    // the same switch controls the mouse's voice while music is paused.
    const waiting = enabled && blocked && scene.dataset.phase === 'intro';
    const on = enabled && !waiting;
    byId('sound-tip').hidden = !waiting;
    soundButton.classList.toggle('waiting', waiting);
    soundButton.setAttribute('aria-pressed', String(on));
    soundButton.title = on ? '关闭声音' : '开启声音';
    soundButton.setAttribute('aria-label', soundButton.title);
  }
  function syncAudio() {
    ring.muted = !enabled;
    ring.volume = .46;
    if (output) output.gain.value = enabled ? 1 : 0;
    if (!wantsMusic()) {
      attempt++;
      ring.pause();
    } else if (ring.paused) {
      const current = ++attempt;
      ring.play()?.catch(error => {
        if (current !== attempt || !wantsMusic() || !ring.paused) return;
        if (error.name === 'NotAllowedError') {
          blocked = true;
          showSound();
        }
      });
    }
    showSound();
  }
  ring.addEventListener('playing', () => {
    if (!wantsMusic()) { ring.pause(); return; }
    blocked = false;
    showSound();
  });
  function unlock() {
    if (!enabled) return;
    if (ring.paused && wantsMusic()) syncAudio();
    const Context = window.AudioContext || window.webkitAudioContext;
    if (Context && !audio) {
      audio = new Context();
      output = audio.createGain();
      output.connect(audio.destination);
      syllables = chatterData.then(bytes => bytes ? audio.decodeAudioData(bytes) : null)
        .then(buffer => buffer && splitChatter(buffer)).catch(() => null);
    }
    if (audio?.state === 'suspended') audio.resume().catch(() => {});
  }
  function toggleSound() {
    if (!(blocked && wantsMusic())) enabled = !enabled;
    try{
      if(enabled)sessionStorage.removeItem(muteKey);
      else sessionStorage.setItem(muteKey,'yes');
    }catch{}
    if (!enabled) stopChatter();
    syncAudio();
    if (enabled) unlock();
  }
  function beep(frequency=880, length=.055, delay=0, level=.032) {
    if (!enabled || !audio) return;
    const osc = audio.createOscillator(), gain = audio.createGain();
    const at = audio.currentTime + delay;
    osc.type = 'square';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(.0001, at + length);
    osc.connect(gain).connect(output);
    osc.start(at);
    osc.stop(at + length);
  }
  const tools=byId('menu-toggle').parentElement, menu=byId('menu-panel'), toggle=byId('menu-toggle');
  function setMenu(open){
    menu.hidden=!open;
    toggle.setAttribute('aria-expanded',String(open));
  }
  toggle.onclick=()=>setMenu(menu.hidden);
  soundButton.onclick=()=>{toggleSound();setMenu(false);toggle.focus({preventScroll:true})};
  document.addEventListener('click',e=>{
    if(!menu.hidden&&!tools.contains(e.target)){
      setMenu(false);
      e.stopPropagation();
      e.preventDefault();
    }
  },true);
  tools.addEventListener('keydown',e=>{
    if(e.key==='Tab')setTimeout(()=>{if(!tools.contains(document.activeElement))setMenu(false)},0);
  });
  document.addEventListener('keydown',e=>{
    if(!menu.hidden&&e.key==='Escape'){
      setMenu(false);
      toggle.focus({preventScroll:true});
      e.preventDefault();
      e.stopImmediatePropagation();
    }else if(tools.contains(e.target)&&e.key!=='Tab'){
      e.stopImmediatePropagation();
    }
  },true);
  for(const [host,event] of [[document,'WeixinJSBridgeReady'],[window,'pageshow']]){
    host.addEventListener(event,()=>{resumeVideo();syncAudio()});
  }
  for (const gesture of ['pointerdown','touchend']){
    scene.addEventListener(gesture, e=>{
      resumeVideo();
      if (enabled && !tools.contains(e.target) && inRoom() && ring.paused) syncAudio();
    }, {passive:true, capture:true});
  }
  scene.addEventListener('click', event => {
    resumeVideo();
    if (!tools.contains(event.target)) unlock();
  }, true);
  document.addEventListener('keydown', event => {
    if (!event.repeat && event.key !== 'Tab' && !tools.contains(event.target)) unlock();
  }, true);

  // Keep the fire alive behind the raised phone without a second mouse.
  const hearth = byId('hearth').getContext('2d', {alpha:false});
  const fire = document.createElement('video');
  fire.muted = true;
  fire.loop = fire.playsInline = true;
  fire.preload = 'none';
  fire.src = videos[1].src;
  let paintTask;
  function paint() {
    if (fire.readyState < 2) return;
    hearth.drawImage(fire, 0, 0, 720, 720);
    hearth.drawImage(fire, 0, 300, 165, 165, 0, 300, 360, 165);
    hearth.drawImage(fire, 549, 300, 171, 165, 360, 300, 360, 165);
  }
  function animateFire() {
    if (inRoom()) return;
    paint();
    if (!reduced.matches) paintTask = fire.requestVideoFrameCallback
      ? fire.requestVideoFrameCallback(animateFire) : requestAnimationFrame(animateFire);
  }
  function stopFire() {
    fire.pause();
    if (paintTask == null) return;
    if (fire.cancelVideoFrameCallback) fire.cancelVideoFrameCallback(paintTask);
    else cancelAnimationFrame(paintTask);
    paintTask = null;
  }
  fire.addEventListener('loadeddata', paint);
  for (let i=0; i<33 && !reduced.matches; i++) {
    const mote = document.createElement('i');
    mote.style.cssText = `--x:${Math.random()*100}%;--speed:${3+Math.random()*5}s;--delay:-${Math.random()*8}s;--drift:${Math.random()*90-45}px`;
    byId('embers').append(mote);
  }

  // Certain in-app browsers pause even a silent inline movie when the
  // separate soundtrack starts. Show frames from the same shot until
  // the video clock actually moves, even if play() never settles.
  const dance=byId('dance'), ink=dance.getContext('2d',{alpha:false});
  const preview=new Image();
  if(videos[0].dataset.preview)preview.src=videos[0].dataset.preview;
  const sheets=new Map();
  let watched, lastTime, movedAt=0;
  function sheetFor(video){
    let sheet=sheets.get(video);
    if(!sheet){
      sheet=new Image();
      sheets.set(video,sheet);
      sheet.onerror=()=>setTimeout(()=>sheets.delete(video),4000);
      sheet.src=video.dataset.sheet;
    }
    return sheet;
  }
  function resumeVideo(){
    if(!inRoom()||document.hidden)return;
    const video=videos[shot];
    video.defaultMuted=video.muted=video.playsInline=true;
    if(video.paused)video.play()?.catch(()=>{
      if(inRoom()&&video===videos[shot])sheetFor(video);
    });
  }
  setInterval(()=>{
    if(document.hidden||!inRoom())return;
    const video=videos[shot],now=performance.now();
    if(video.readyState>=2 && !video.paused && video.currentTime!==lastTime){
      lastTime=video.currentTime;
      movedAt=now;
      dance.hidden=true;
      return;
    }
    if(!video.paused && lastTime>0 && now-movedAt<750)return;
    const sheet=now-movedAt>=900||video.paused?sheetFor(video):sheets.get(video);
    const elapsed=lastTime*1000+(now-movedAt);
    const frame=Math.floor(elapsed/125)%Number(video.dataset.frames);
    if(sheet?.complete&&sheet.naturalWidth){
      ink.drawImage(sheet,(frame%9)*240,Math.floor(frame/9)*240,240,240,0,0,240,240);
    }else if(!shot&&preview.complete&&preview.naturalWidth){
      ink.drawImage(preview,0,0,240,240,0,0,240,240);
      ink.drawImage(preview,(frame%3)*80,240+Math.floor(frame/3)*64,80,64,44,100,80,64);
    }else return;
    dance.hidden=false;
  },125);
  function playView() {
    const video = videos[shot];
    if(watched!==video){
      watched=video;
      dance.hidden=true;
      lastTime=video.currentTime;
      movedAt=performance.now();
      if(video.dataset.poster&&!video.poster)video.poster=video.dataset.poster;
      if(shot && /MicroMessenger/i.test(navigator.userAgent))sheetFor(video);
    }
    video.hidden = false;
    resumeVideo();
    placeTarget();
  }

  // Suppress only the tail of a rapid tap sequence on a disappearing control.
  // An intentional new tap on a different object can act immediately.
  let lastTap, shield;
  scene.addEventListener('click', event => {
    if (!event.detail) return;
    lastTap = {x:event.clientX, y:event.clientY, at:performance.now()};
    if (!shield || (event.target !== background && event.target !== target && event.target !== reopen && !handset.contains(event.target))) return;
    if (lastTap.at - shield.at < 320 && Math.hypot(lastTap.x - shield.x, lastTap.y - shield.y) < 28) {
      shield = lastTap;
      event.stopPropagation();
    } else shield = null;
  }, true);
  background.addEventListener('click', () => {
    if (!inRoom()) return;
    videos[shot].autoplay=false;
    videos[shot].pause();
    videos[shot].hidden = true;
    shot = (shot + 1) % videos.length;
    playView();
  });
  for(const button of [target,reopen])button.addEventListener('pointerdown', event => {
    // Keep the tap when a finger moves slightly on release.
    if (event.isTrusted && button.hasPointerCapture && !button.hasPointerCapture(event.pointerId))
      button.setPointerCapture(event.pointerId);
  });
  target.addEventListener('click', () => {
    if (scene.dataset.phase === 'intro') action?.();
  });
  function wait(kind, onTarget, onReopen=null) {
    clearTimeout(zoomTimer);
    stopFire();
    shield = lastTap;
    action = onTarget;
    scene.dataset.phase = 'intro';
    handset.inert = true;
    background.hidden = target.hidden = false;
    reopen.hidden = !onReopen;
    reopen.onclick = onReopen;
    target.toggleAttribute('data-free',!!onReopen);
    if ((kind === 'phone'||onReopen) && !fire.readyState) fire.preload = 'auto';
    target.dataset.target = kind;
    const label = kind === 'mouse' ? '小鼠' : '手机';
    target.title = onReopen ? '' : label;
    target.setAttribute('aria-label', label);
    playView();
    syncAudio();
  }
  function talk() {
    scene.dataset.phase = 'talk';
    target.hidden = reopen.hidden = true;
    syncAudio();
  }
  function aside(visible) {
    // This conversation stays on top of the same SMS. Do not replay a
    // pickup, restart the music or change the camera to show it.
    scene.toggleAttribute('data-aside',visible);
    handset.inert=visible;
    if(!visible)shield=lastTap;
  }
  function pickup(onReady) {
    const phoneTarget = reopen.hidden ? target : reopen;
    if (scene.dataset.phase !== 'intro' || phoneTarget.dataset.target !== 'phone') return;
    videos[shot].pause();
    const phone = phoneTarget.getBoundingClientRect(), rect = handset.getBoundingClientRect();
    const x = phone.x + phone.width/2, y = phone.y + phone.height/2;
    for (const [prop, value] of Object.entries({
      '--origin': x+'px '+y+'px',
      '--dx': x-rect.x-rect.width/2+'px',
      '--dy': y-rect.y-rect.height/2+'px',
      '--angle': cameras[shot].phone.tilt+'deg',
      '--sx': phone.height*.53/rect.width, '--sy': phone.width*.9/rect.height
    })) scene.style.setProperty(prop, value);
    target.hidden = reopen.hidden = background.hidden = true;
    scene.dataset.phase = 'zoom';
    syncAudio();
    if (!reduced.matches) fire.play().catch(() => {});
    animateFire();
    zoomTimer = setTimeout(() => {
      scene.dataset.phase = 'game';
      handset.inert = false;
      onReady();
      beep(988,.12);
      beep(1318,.21,.13);
    }, reduced.matches ? 0 : 1200);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopChatter();
      videos[shot].pause();
      ring.pause();
      stopFire();
    } else if (inRoom()) {
      playView();
      syncAudio();
    } else {
      if (!reduced.matches) fire.play().catch(() => {});
      animateFire();
    }
  });
  // Play the room immediately while the directory selects the first target.
  function begin(){playView();syncAudio()}
  return {begin,wait, talk, aside, pickup, beep, chirp, stopChatter, toggleSound};
})();
