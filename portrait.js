// Five original poses from the intro. See mouse-frames.cjs for the cutouts.
const mousePortrait=(()=>{
  const ctx=document.querySelector('#portrait').getContext('2d');
  ctx.imageSmoothingEnabled=false;
  const sheet=new Image();
  let pose=0,timer,lastGesture=-Infinity;
  function draw(index){
    pose=index;
    if(!sheet.naturalWidth)return;
    ctx.clearRect(0,0,80,80);
    ctx.drawImage(sheet,80*pose,0,80,80,0,0,80,80);
  }
  sheet.onload=()=>draw(pose);
  sheet.src='assets/mice.png';
  function rest(who){
    clearTimeout(timer);
    lastGesture=-Infinity;
    draw(who===1?0:3);
  }
  function speak(who){
    // Let a paw complete its gesture instead of flipping on every glyph.
    const now=performance.now();
    if(now-lastGesture<790)return;
    lastGesture=now;
    const poses=who===1?[1,2,1,0]:[4,3];
    function step(){
      draw(poses.shift());
      if(poses.length)timer=setTimeout(step,who===1?95:190);
    }
    step();
  }
  return {rest,speak};
})();
