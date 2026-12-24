// Use the same screen and print treatment in the invitation and design preview.
const lcd=(()=>{
  // Display order is independent of the preset IDs already stored on cards.
  const order=[2,1,4,5,6,3,7,8];
  const frames=[
    [.5,.49,.90],[.44,.48,.82],[.582,.54,.66],[.327,.494,.42],
    [.825,.671,.338],[.526,.388,.55],[.495,.52,.89],[.47,.48,.88]
  ];
  const bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
  function render(image,i,n,mode='green',crop=true){
    const [x,y,w]=(crop && frames[i]) || [.5,.5,1];
    if(mode==='original' && (!crop||w===1)){
      const el=image.cloneNode();el.alt='';el.style.objectFit='cover';return el;
    }
    const el=document.createElement('canvas');
    el.className='pixel';
    el.width=el.height=n;
    const ctx=el.getContext('2d',{willReadFrequently:true});
    ctx.imageSmoothingQuality='high';
    const width=image.naturalWidth||image.width, height=image.naturalHeight||image.height;
    const d=Math.min(width,height)*w;
    if(d<n)ctx.imageSmoothingEnabled=false;
    const sx=width*x-d/2,sy=height*y-d/2;
    ctx.fillStyle='#e3e3c3';ctx.fillRect(0,0,n,n);
    ctx.drawImage(image,sx,sy,d,d,0,0,n,n);
    if(mode==='original'){el.style.imageRendering='auto';return el}
    const pixels=ctx.getImageData(0,0,n,n),p=pixels.data;
    const lum=new Float32Array(n*n);
    // Preserve features normally distinguished by hue. In 05 the blue
    // coat and the sea have nearly identical luminance.
    for(let k=0;k<lum.length;k++){
      const a=4*k;
      const r=p[a],g=p[a+1],b=p[a+2];
      lum[k]=.32*r+.55*g+.13*b;
      if(i===4)lum[k]+=Math.max(0,b-g-21)*1.42;
      if(i===3||i===5)lum[k]+=Math.max(0,r-g-20)*.5;
    }
    // Stretch each crop gently and emphasize large edges before quantizing.
    const values=lum.slice().sort();
    const low=values[Math.floor(.035*values.length)],high=values[Math.floor(.965*values.length)];
    const mid=(high+low)/2*.76+128*.24,range=Math.max(78,(high-low)*1.01);
    const binary=mode==='binary';
    for(let row=0;row<n;row++){
      for(let col=0;col<n;col++){
        const k=row*n+col, l=lum[k];
        const avg=((col?lum[k-1]:l)+(col<n-1?lum[k+1]:l)+(row?lum[k-n]:l)+(row<n-1?lum[k+n]:l))/4;
        const value=.52+(l-mid+(l-avg)*.56)/range;
        const noise=(bayer[(row%4)*4+col%4]+.5)/16-.5;
        const tone=Math.max(0,Math.min(1,value+noise*(binary ? .70 : .048)));
        const a=4*k;
        p[a]=24;p[a+1]=37;p[a+2]=14;
        p[a+3]=binary?(tone>=.5?0:255):[255,170,85,0][Math.round(tone*3)];
      }
    }
    ctx.putImageData(pixels,0,0);
    return el;
  }

  function pack(image,index){
    let bytes='';
    for(const size of [48,96]){
      const canvas=render(image,index,size,'green',size===48);
      const rgba=canvas.getContext('2d').getImageData(0,0,size,size).data;
      for(let k=3;k<rgba.length;k+=16){
        let n=0;
        for(let j=0;j<4;j++)n|=(rgba[k+4*j]/85)<<(2*j);
        bytes+=String.fromCharCode(n);
      }
    }
    return btoa(bytes);
  }
  function unpack(bytes,large){
    const n=large?96:48,offset=large?576:0;
    const el=document.createElement('canvas');
    el.className='pixel';
    el.width=el.height=n;
    const ctx=el.getContext('2d'),img=ctx.createImageData(n,n);
    for(let i=0;i<n*n;i++){
      const a=4*i;
      img.data[a]=24; img.data[a+1]=37; img.data[a+2]=14;
      img.data[a+3]=85*((bytes.charCodeAt(offset+(i>>2))>>((i%4)*2))&3);
    }
    ctx.putImageData(img,0,0);
    return el;
  }
  // Only the two chevrons move. Keep the original soft key and label dimensions.
  const path='M4 0h2v1H5v1H4v1H3v1H2v1h1v1h1v1h1v1h1v1H4V8H3V7H2V6H1V5H0V4h1V3h1V2h1V1h1Z';
  const arrows='<svg class="lcd-peek" viewBox="0 0 13 9" shape-rendering="crispEdges" aria-hidden="true"><path d="'+path+'"/><path transform="translate(7)" d="'+path+'"/></svg>';
  function photoButton(open,picture){
    const button=document.createElement('button');
    button.className=picture?'detail':'see';
    button.setAttribute('aria-label','展开彩色照片');
    button.setAttribute('aria-haspopup','dialog');
    button.setAttribute('aria-controls','print');
    if(picture)button.append(picture);
    else button.innerHTML=arrows;
    button.onclick=open;
    return button;
  }

  const view=document.querySelector('#print'), photo=document.querySelector('#original');
  function show(image,number){
    const sampled=image instanceof HTMLCanvasElement;
    photo.src=sampled?image.toDataURL():image.src;
    photo.classList.toggle('pixel',sampled);
    const caption=view.querySelector('#number');
    if(caption)caption.textContent=number;
    view.showModal();
  }
  view.onclick=e=>{if(e.target===view||e.target===photo)view.close()};
  const status=document.createElement('button');
  status.id='print-status';status.hidden=true;
  view.querySelector('figure')?.append(status);
  let activePhoto=0;
  async function expand(preview,load){
    const id=++activePhoto;
    if(!view.open)show(preview);
    status.hidden=false;
    status.disabled=true;
    status.textContent='正在展开…';
    try{
      const image=await load();
      if(view.open&&id===activePhoto){
        photo.src=image.src;
        photo.classList.remove('pixel');
        status.hidden=true;
      }
    }catch{
      if(view.open&&id===activePhoto){
        status.disabled=false;
        status.textContent='点此重试';
        status.onclick=()=>expand(preview,load);
      }
    }
  }
  view.onclose=()=>{
    activePhoto++;
    status.hidden=true;status.onclick=null;
    photo.removeAttribute('src');
  };
  const nameLimit=10;
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'grapheme'}):null;
  const splitName=value=>segmenter?Array.from(segmenter.segment(value.trim()),part=>part.segment):Array.from(value.trim());

  function nameField(container,action,draft){
    const label=document.createElement('label');
    label.htmlFor='nickname';
    label.innerHTML='<span>昵称</span><span id="name-status" aria-live="polite"></span>';
    const status=label.lastElementChild;
    const field=document.createElement('input');
    field.id='nickname';
    field.value=draft.name;
    field.type='text';field.enterKeyHint='next';field.autocomplete='off';field.placeholder='大家都怎么叫你？';
    field.setAttribute('aria-describedby','name-status');
    function validate(){
      draft.name=field.value;
      const count=splitName(field.value).length,over=count>nameLimit;
      action.disabled=!count||over;
      field.setAttribute('aria-invalid',String(over));
      status.textContent=over?'昵称最多 10 个字':count+' / '+nameLimit;
      status.classList.toggle('invalid',over);
    }
    field.oninput=e=>{if(!e.isComposing)validate()};
    field.addEventListener('compositionend',validate);
    field.addEventListener('change',validate);
    field.onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();validate();action.click()}
    };
    container.replaceChildren(label,field);
    validate();
    return field;
  }
  function notes(value,open,edit){
    const column=document.createElement('div');
    column.className='card-text';
    const name=document.createElement(edit?'button':'span');
    name.className='card-name';
    name.textContent=value.trim();
    if(edit){name.onclick=edit;name.title='修改昵称'}
    column.append(name,photoButton(open));
    return column;
  }
  return {order,render,pack,unpack,expand,photoButton,show,arrows,view,notes,nameField,nameLimit,splitName};
})();
