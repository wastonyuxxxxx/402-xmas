// 80 × 80 sprite, drawn on a whole-pixel grid.
const drawMouse = (() => {
  const ctx = document.querySelector('#portrait').getContext('2d');
  const chestnut = {
    k:'#230f12', b:'#53262a', d:'#714039', m:'#a6644b', t:'#d99866',
    l:'#f8c787', w:'#ffecb6', h:'#fff9db', p:'#f68972', q:'#d5574d',
    r:'#b21e24', s:'#ef3e29', a:'#ff7543', g:'#ffc538'
  };
  const pine = {
    ...chestnut, k:'#211827', b:'#443343', d:'#635261', m:'#897586',
    t:'#b9a6a5', l:'#edd5b2', w:'#fff0cf', r:'#17504a', s:'#278569',
    a:'#67c79a', frame:'#29212d'
  };
  let colors;
  function rect(c,x,y,w,h){ctx.fillStyle=colors[c];ctx.fillRect(x,y,w,h)}
  function oval(c,x,y,w,h) {
    for(let dy=-h;dy<=h;dy++){
      const r = Math.round(w*Math.sqrt(1-dy*dy/((h+.3)*(h+.3))));
      rect(c,x-r,y+dy,2*r+1,1)
    }
  }
  function shape(c,...v){
    const ys=v.filter((_,i)=>i%2);
    for(let y=Math.min(...ys);y<Math.max(...ys);y++){
      let edges=[];
      for(let i=0,j=v.length-2;i<v.length;j=i,i+=2){
        const a=v[i+1],b=v[j+1];
        if((a<=y&&b>y)||(a>y&&b<=y)) edges.push(Math.round(v[i]+(v[j]-v[i])*(y-a)/(b-a)))
      }
      edges.sort((a,b)=>a-b);
      for(let n=0;n<edges.length;n+=2) rect(c,edges[n],y,edges[n+1]-edges[n],1)
    }
  }
  function ear(x,y,r){
    oval('k',x,y,r,r);oval('t',x,y,r-2,r-2);oval('l',x,y-2,r-3,r-4);
    oval('d',x+1,y+1,r-4,r-4);oval('q',x+1,y+2,r-5,r-5);oval('p',x+2,y+3,r-6,r-6)
  }
  function knitCap(){
    shape('k',17,36,16,26,20,16,26,10,36,8,46,11,55,19,59,28,28,40)
    shape('r',19,33,18,26,22,17,27,12,35,10,46,14,54,21,55,27)
    shape('s',25,30,24,19,30,13,40,13,49,17,53,22)
    shape('a',41,13,45,14,48,19,46,19)
    rect('a',24,21,3,7)
    rect('w',36,15,2,10);rect('w',32,19,10,2)
    for(const x of [33,39])for(const y of [16,22])rect('w',x,y,2,2)
    oval('k',26,10,9,9);oval('l',26,10,7,7);oval('w',25,9,6,6)
    rect('h',22,5,4,3)
  }
  function spectacles(){
    rect('frame',31,42,8,2);rect('frame',53,41,3,2)
    for(const [x,y,r] of [[46,44,8],[60,41,6]]){
      for(let dy=-r;dy<=r;dy++){
        const left=Math.round(Math.sqrt(r*r-dy*dy))
        const inside=Math.sqrt(Math.max(0,(r-2)**2-dy*dy))
        const band=left-Math.round(inside)+1
        rect('frame',x-left,y+dy,band,1);rect('frame',x+left-band+1,y+dy,band,1)
      }
      rect('h',x+2,y-r+2,2,2)
    }
  }
  return (talk=false,blink=false,other=false)=>{
    colors=other?pine:chestnut
    ctx.setTransform(other?-1:1,0,0,1,other?80:0,0)
    ctx.clearRect(0,0,80,80)
    // Scarf and coat
    shape('k',13,80,15,72,23,63,47,58,56,65,62,80)
    shape('m',16,80,19,72,27,65,52,65,59,80)
    oval('l',45,76,11,7);rect('k',15,78,45,2)
    shape('k',20,60,47,57,57,61,57,68,48,73,34,72,32,80,19,80,23,70,19,66)
    shape('r',22,60,51,60,55,64,54,67,48,70,31,69,29,78,22,78,26,69,22,65)
    shape('s',24,61,55,61,52,66,39,68,27,66)
    rect('g',24,73,6,2);rect('g',41,64,4,5)
    ear(54,33,11)
    if(other)knitCap()
    else{
      shape('k',8,35,9,20,24,10,36,4,45,5,55,15,59,25,55,34,24,39,19,27)
      shape('r',10,32,12,20,36,7,44,7,53,16,57,26,27,36,20,23)
      shape('s',13,24,14,20,35,8,44,8,51,17,52,23,27,29,30,16)
      shape('a',25,15,36,8,43,8,46,12,36,11);rect('a',48,15,3,4)
      shape('r',28,28,38,16,34,25,48,22)
      oval('k',11,34,8,8);oval('l',11,34,6,6);oval('w',10,33,5,5);rect('h',8,30,4,3)
    }
    // Face
    shape('k',21,40,37,27,54,26,61,37,63,44,73,48,71,54,56,63,46,66,33,65,21,59,17,51)
    shape('m',21,44,37,30,53,28,59,38,61,46,70,49,68,54,54,61,44,64,33,63,22,57)
    shape('t',29,43,52,28,59,38,60,46,69,50,54,59,36,57)
    shape('l',46,34,54,32,58,39,59,47,54,49,51,39)
    shape('l',23,50,35,53,47,50,56,45,70,49,68,54,55,61,47,64,37,63,30,58)
    shape('w',32,55,44,55,55,47,70,50,68,54,53,61,45,62,37,60)
    shape('k',21,31,35,25,54,20,60,22,62,29,54,33,34,40,21,42)
    shape('l',23,32,36,27,54,22,59,24,59,28,34,38,22,40)
    shape('w',24,32,40,26,56,22,58,27,29,36)
    rect('h',39,27,6,3);rect('h',45,25,6,3)
    ear(22,44,13)
    shape('m',32,42,36,51,29,57,22,56,29,53)
    oval('p',40,51,5,2)
    if(blink){rect('k',43,44,7,2);rect('k',57,41,4,2)}
    else{
      oval('k',46,44,3,5);oval('k',59,41,2,4)
      rect('h',45,40,2,3);rect('h',58,38,2,2);rect('d',46,46,2,2)
    }
    if(other)spectacles()
    if(talk){oval('k',55,56,4,3);oval('q',55,57,2,1)}
    else{rect('d',52,56,5,1);rect('d',51,55,2,1);rect('d',57,55,2,1)}
    oval('k',69,49,5,3);rect('p',67,47,4,2)
    rect('d',56,51,1,1);rect('d',59,53,1,1)
    shape('b',59,50,45,50,41,51,59,51);shape('b',60,52,42,54,41,56,60,53)
    shape('b',71,52,78,53,79,55,71,53)
  }
})();
drawMouse();
