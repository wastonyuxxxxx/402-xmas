// Only guest-facing text is editable. IDs, order, callbacks and room state stay in code.
const dialogue = (() => {
  const book={开场:'intro',认领名片后:'recognized',来信前:'after',插话一:'pantry',
    插话二:'parcel',收好来信后:'outro',重读来信前:'again'};
  const event={投票开场:'opening',中途回来:'resume',全部答完:'closing',提前结束:'early'};
  const legacyIds=['a01','a02','a03','a04','a05','a06','a08','a07'];
  function parse(raw){
    if(!raw.trim()||raw.length>64000)throw Error('请检查文档长度');
    const sections=new Map();
    let rows;
    for(const [i,source] of raw.split(/\r\n?|\n/).entries()){
      const text=source.trim();
      if(!text||text.startsWith('#'))continue;
      const title=text.match(/^【(.+)】$/);
      if(title){
        const key=title[1].trim().replace(/^第\s*([1-8])\s*题(?:\s*·.*)?$/,'第$1题');
        if(sections.has(key))throw Error('重复的段落 '+key);
        rows=[];
        sections.set(key,rows);
      }else{
        if(!rows)throw Error('第 '+(i+1)+' 行缺少段落名');
        rows.push(text);
      }
    }
    function take(name){
      const lines=sections.get(name);
      if(!lines?.length)throw Error('请检查【'+name+'】');
      sections.delete(name);
      return lines;
    }
    function lines(data,name){
      if(!data.length)throw Error('【'+name+'】缺少对白');
      return data.map(text=>{
        const match=text.match(/^(鼠蔬|薯熟)[\s：:]+(.+)$/);
        if(!match)throw Error('【'+name+'】请在台词前写鼠蔬或薯熟');
        return [match[1]==='鼠蔬'?0:1,match[2]];
      });
    }
    function dialogs(keys){
      return Object.fromEntries(Object.entries(keys).map(([name,key])=>[key,lines(take(name),name)]));
    }
    const first=dialogs(book),second=dialogs(event);
    first.notice=['来信一','来信二','来信三'].map((name,i)=>{
      const text=take(name).join('\n');
      if(text.length>4000)throw Error('【'+name+'】太长');
      const part={id:['arrival','drink','hat'][i],text};
      if(i<2)part.aside=i?'parcel':'pantry';
      return part;
    });
    // Cached editions used the original question numbers.
    const ids=sections.has('题号对应') ? take('题号对应').join(' ').split(/\s+/) : legacyIds;
    if(ids.length!==legacyIds.length||!legacyIds.every(id=>ids.includes(id)))
      throw Error('请检查【题号对应】');
    second.questions={};
    for(const [i,id] of ids.entries()){
      const name='第'+(i+1)+'题',q=take(name);
      const heart=q.findIndex(s=>/^心里话[\s：:]/.test(s));
      const picked=q.findIndex(s=>/^选人后[：:]?$/.test(s));
      const passed=q.findIndex(s=>/^弃权后[：:]?$/.test(s));
      if(heart<1||picked!==heart+2||!/^弃权[\s：:]/.test(q[heart+1])||passed<=picked)
        throw Error('【'+name+'】请检查心里话、弃权、选人后、弃权后');
      const text=q[heart].replace(/^心里话[\s：:]+/,''),skip=q[heart+1].replace(/^弃权[\s：:]+/,'');
      if(!text||!skip)throw Error('【'+name+'】缺少选项文字');
      second.questions[id]={dialog:lines(q.slice(0,heart),name),heart:text,skip,
        picked:lines(q.slice(picked+1,passed),name),passed:lines(q.slice(passed+1),name)};
    }
    second.complete=take('答完提示').join('\n');
    second.closed=take('结束提示').join('\n');
    if(sections.size)throw Error('无法识别【'+sections.keys().next().value+'】');
    return {first,second};
  }
  // A single small public text document serves both published clients. A bad
  // edit or a slow connection must never block the fireplace or the directory.
  async function load(apply){
    const demo=document.querySelector('meta[name="demo"]');
    const source=(demo||document.querySelector('meta[name="shared"]'))?.dataset.dialogue;
    if(!source||location.protocol==='file:')return;
    const key='xmas.dialogue.v2';
    let cached;
    try{
      if(!demo)cached=sessionStorage.getItem(key);
      if(cached)apply(parse(cached));
    }catch{cached=null}
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),6500);
    try{
      const res=await fetch(source,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
        redirect:'error',signal:ctl.signal});
      if(!res.ok)throw Error('读取失败 '+res.status);
      const text=await res.text();
      if(text===cached)return;
      apply(parse(text));
      if(!demo)try{sessionStorage.setItem(key,text)}catch{}
    }catch(error){
      console.warn('已沿用上次可用的对白。',error.message);
    }finally{clearTimeout(timer)}
  }
  return {parse,load};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=dialogue;
