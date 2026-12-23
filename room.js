// One room, one interactive object. The room owns the cameras and the audio;
// the story decides which object is active and what pressing it should do.
const room = (() => {
  const byId = id => document.getElementById(id);
  const scene = byId('scene'), handset = byId('handset');
  const target = byId('pickup'), background = byId('switch-view');
  const videos = [...scene.querySelectorAll('.movie video')];
  const ring = byId('ring'), soundButton = byId('sound');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const inRoom = () => ['intro', 'talk'].includes(scene.dataset.phase);
  let shot = 0, action, zoomTimer;

  // Coordinates in the original 720px square. The centres follow the red hat
  // and black boots sampled every fourth frame of the final 30 fps loops.
  const cameras = [
    {
      phone: {x:487, y:364, w:106, h:90, tilt:-52},
      mouse: {y:390, w:156, h:150, frames:202, x:[
        248,246,233,219,196,201,222,243,257,244,223,194,208,236,254,241,213,
        195,214,239,258,248,227,206,193,215,229,244,246,233,227,232,242,252,
        258,273,294,298,304,295,297,302,297,291,271,256,250,239,230,228,235
      ]}
    },
    {
      phone: {x:466, y:384, w:118, h:98, tilt:-55},
      mouse: {y:385, w:150, h:174, frames:210, x:[
        305,277,263,244,273,302,322,323,297,260,266,300,315,332,330,322,339,
        336,328,322,324,317,310,326,332,332,337,333,325,328,319,312,319,324,
        324,330,334,335,326,338,335,314,287,260,274,309,327,324,291,265,252,
        271,279
      ]}
    },
    {
      phone: {x:322, y:319, w:92, h:74, tilt:-55},
      mouse: {y:410, w:130, h:122, frames:332, x:[
        411,412,406,408,412,414,435,439,432,427,424,412,394,392,390,387,386,
        386,383,382,377,370,371,376,390,397,398,386,378,370,382,397,414,416,
        406,393,395,419,437,446,433,421,422,427,443,441,425,401,390,404,413,
        418,402,388,372,376,384,396,397,393,377,371,370,375,381,382,386,386,
        386,390,393,392,408,423,427,430,438,439,417,413,409,406,411
      ]}
    }
  ];

  // Use the transformed video bounds so portrait cropping and widescreen
  // letterboxing have exactly the same geometry as the rendered film.
  let scale, originX, tracking;
  function followMouse(time) {
    const {frames, x} = cameras[shot].mouse;
    // The source dance holds each pose for two frames. Quantize the marker
    // to that same cadence rather than sliding between still poses.
    const frame = Math.floor(time * 15) * 2 % frames;
    const i = Math.floor(frame / 4);
    const t = (frame - 4 * i) / Math.min(4, frames - 4 * i);
    const centre = x[i] + (x[(i + 1) % x.length] - x[i]) * t;
    target.style.left = Math.round(originX + centre * scale) + 'px';
  }
  function stopTracking() {
    if (tracking != null) cancelAnimationFrame(tracking);
    tracking = null;
  }
  function track() {
    followMouse(videos[shot].currentTime);
    tracking = requestAnimationFrame(track);
  }
  function placeTarget() {
    stopTracking();
    if (scene.dataset.phase !== 'intro' || !action) return;
    const video = videos[shot];
    const {width, height} = video.getBoundingClientRect();
    const isContained = getComputedStyle(video).objectFit === 'contain';
    scale = (isContained ? Math.min(width, height) : Math.max(width, height)) / 720;
    originX = scene.clientWidth / 2 - 360 * scale;
    const object = cameras[shot][target.dataset.target];
    target.style.width = object.w * scale + 'px';
    target.style.height = object.h * scale + 'px';
    target.style.top = scene.clientHeight / 2 + (object.y - 360) * scale + 'px';
    if (target.dataset.target === 'mouse') track();
    else target.style.left = originX + object.x * scale + 'px';
  }
  new ResizeObserver(placeTarget).observe(scene);

  // Do not seek the soundtrack when switching views. Unlock sound only after
  // a gesture and never override a deliberate mute, even when back in the room.
  let enabled = true, unlocked = false, audio, output;
  function syncAudio() {
    ring.muted = !enabled;
    ring.volume = scene.dataset.phase === 'talk' ? .14 : .46;
    if (output) output.gain.value = enabled ? 1 : 0;
    soundButton.setAttribute('aria-pressed', String(enabled));
    soundButton.title = enabled ? '关闭声音' : '开启声音';
    soundButton.setAttribute('aria-label', soundButton.title);
    if (!inRoom()) ring.pause();
    else if (unlocked && enabled && ring.paused) ring.play().catch(() => {});
  }
  function unlock() {
    if (!enabled) return;
    unlocked = true;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (Context && !audio) {
      audio = new Context();
      output = audio.createGain();
      output.connect(audio.destination);
    }
    if (audio?.state === 'suspended') audio.resume().catch(() => {});
    if (ring.paused && inRoom()) syncAudio();
  }
  function toggleSound() {
    enabled = !enabled;
    if (enabled) unlock();
    syncAudio();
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
  soundButton.addEventListener('click', toggleSound);
  scene.addEventListener('click', event => {
    if (inRoom() && videos[shot].paused) videos[shot].play().catch(() => {});
    if (!soundButton.contains(event.target)) unlock();
  }, true);
  document.addEventListener('keydown', event => {
    if (!event.repeat && event.key !== 'Tab' && !soundButton.contains(event.target)) unlock();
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

  function playView() {
    const video = videos[shot];
    video.hidden = false;
    if (video.paused) video.play().catch(() => {});
    placeTarget();
  }

  // Suppress only the tail of a rapid tap sequence on a disappearing control.
  // An intentional new tap on a different object can act immediately.
  let lastTap, shield;
  scene.addEventListener('click', event => {
    if (!event.detail) return;
    lastTap = {x:event.clientX, y:event.clientY, at:performance.now()};
    if (!shield || (event.target !== background && event.target !== target)) return;
    if (lastTap.at - shield.at < 320 && Math.hypot(lastTap.x - shield.x, lastTap.y - shield.y) < 28) {
      shield = lastTap;
      event.stopPropagation();
    } else shield = null;
  }, true);
  background.addEventListener('click', () => {
    if (!inRoom()) return;
    videos[shot].pause();
    videos[shot].hidden = true;
    shot = (shot + 1) % videos.length;
    playView();
  });
  target.addEventListener('pointerdown', event => {
    // The dancer can move out from under the user's finger before pointerup.
    if (event.isTrusted && target.hasPointerCapture && !target.hasPointerCapture(event.pointerId))
      target.setPointerCapture(event.pointerId);
  });
  target.addEventListener('click', () => {
    if (scene.dataset.phase === 'intro') action?.();
  });
  function wait(kind, onTarget) {
    clearTimeout(zoomTimer);
    stopFire();
    shield = lastTap;
    action = onTarget;
    scene.dataset.phase = 'intro';
    handset.inert = true;
    background.hidden = target.hidden = false;
    if (kind === 'phone' && !fire.readyState) fire.preload = 'auto';
    target.dataset.target = kind;
    target.title = kind === 'mouse' ? '小鼠' : '手机';
    target.setAttribute('aria-label', target.title);
    playView();
    syncAudio();
  }
  function talk() {
    stopTracking();
    scene.dataset.phase = 'talk';
    target.hidden = true;
    syncAudio();
  }
  function pickup(onReady) {
    if (scene.dataset.phase !== 'intro' || target.dataset.target !== 'phone') return;
    stopTracking();
    videos[shot].pause();
    const phone = target.getBoundingClientRect(), rect = handset.getBoundingClientRect();
    const x = phone.x + phone.width/2, y = phone.y + phone.height/2;
    for (const [prop, value] of Object.entries({
      '--origin': x+'px '+y+'px',
      '--dx': x-rect.x-rect.width/2+'px',
      '--dy': y-rect.y-rect.height/2+'px',
      '--angle': cameras[shot].phone.tilt+'deg',
      '--sx': phone.height*.53/rect.width, '--sy': phone.width*.9/rect.height
    })) scene.style.setProperty(prop, value);
    target.hidden = background.hidden = true;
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
      stopTracking();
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
  return {wait, talk, pickup, beep, toggleSound};
})();
