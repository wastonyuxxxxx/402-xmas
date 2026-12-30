// Isolated loopback rehearsal. The worker and the desktop preview share the
// same request handlers, SQL and migration files. Never load .dev.vars here.
import icons from '../icons.js';
import sharedPage from './page.cjs';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {handleCards} from './contacts-api.mjs';
import {handleDesk} from './poll-api.mjs';

const file=path=>new URL('../'+path,import.meta.url);
const read=path=>readFileSync(file(path),'utf8');
const token=()=>randomBytes(32).toString('hex');
export function database(){
  const raw=new DatabaseSync(':memory:');
  for(const name of readdirSync(file('server/migrations')).filter(n=>n.endsWith('.sql')).sort())
    raw.exec(read('server/migrations/'+name));
  function prepare(sql){
    const statement=raw.prepare(sql);
    function bind(...args){
      return {bind,all:()=>({results:statement.all(...args)})};
    }
    return bind();
  }
  function batch(list){
    raw.exec('BEGIN IMMEDIATE');
    try{
      const result=list.map(q=>q.all());
      raw.exec('COMMIT');
      return result;
    }catch(e){raw.exec('ROLLBACK');throw e}
  }
  return {prepare,batch,raw};
}

export async function serve({port=0,open=false}={}){
  const db=database();
  const hostKey=token(),roomKey=token();
  const names=['小松果','姜饼','薄荷糖','小橘子','圣诞树下的一颗栗子','糖霜','松针','雪团'];
  const art=[2,1,4,5,6,3,7,8];
  for(const [i,name] of names.entries()){
    db.raw.prepare('INSERT INTO room_cards (name,avatar,create_hash) VALUES(?,?,?)').run(name,'p'+art[i],token());
  }
  const portraits=JSON.stringify(icons);
  let origin;
  const server=createServer(async (req,res)=>{
    const respond=(status,body='',type='text/plain')=>{
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(req.method==='HEAD'?undefined:body);
    };
    try {
      if ('http://'+req.headers.host!==origin || (req.headers.origin && req.headers.origin!==origin)) return respond(403);
      const url=new URL(req.url,origin),path=url.pathname;
      if(path.startsWith('/api/')){
        const chunks=[];
        let total=0;
        for await (const chunk of req) {
          if ((total+=chunk.length)>100000) return respond(413);
          chunks.push(chunk);
        }
        const request=new Request(url,{method:req.method,headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined});
        const desk=path==='/api/desk',art=path==='/api/desk-portraits';
        if(art && req.headers.authorization!=='Bearer '+hostKey)return respond(403);
        if(!desk&&!art&&req.headers['x-room-key']!==roomKey)return respond(403);
        if(art||path==='/api/portraits')return respond(200,portraits,'application/json');
        if(!desk && path!=='/api/cards')return respond(404);
        const result=desk?await handleDesk(request,db,hostKey):await handleCards(request,db);
        return respond(result.status,await result.text(),'application/json');
      }
      if(!['GET','HEAD'].includes(req.method))return respond(405);
      if(path==='/desk/'||path==='/desk')return respond(200,read('server/desk.html'),'text/html; charset=utf-8');
      if(path==='/'){
        const html=sharedPage('<meta name="shared" data-api="" content="'+roomKey+'" data-dialogue="./dialogue.txt">');
        return respond(200,html,'text/html; charset=utf-8');
      }
      if(path==='/dialogue.txt')return respond(200,read('dialogue.txt'),'text/plain; charset=utf-8');
      if(/^\/[a-z]+\.(js|css)$/.test(path))
        return respond(200,read(path.slice(1)),path.endsWith('.js')?'text/javascript':'text/css');
      if(/^\/assets\/[a-z]+\.(svg|mp4|m4a|wav|woff2|webp|png|jpg)$/.test(path)){
        const types={jpg:'image/jpeg',svg:'image/svg+xml',mp4:'video/mp4',m4a:'audio/mp4',wav:'audio/wav',woff2:'font/woff2',webp:'image/webp',png:'image/png'};
        const bytes=readFileSync(file(path.slice(1))),type=types[path.split('.')[1]];
        const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
        if(range){
          const start=Number(range[1]),end=range[2]?Math.min(+range[2],bytes.length-1):bytes.length-1;
          if(start>end)return respond(416);
          res.writeHead(206,{'Content-Type':type,'Content-Length':end-start+1,'Accept-Ranges':'bytes',
            'Content-Range':'bytes '+start+'-'+end+'/'+bytes.length});
          return res.end(req.method==='HEAD'?undefined:bytes.subarray(start,end+1));
        }
        return respond(200,bytes,type);
      }
      respond(404);
    }catch(e){console.error(e.message);respond(500)}
  });
  await new Promise((resolve,reject)=>server.on('error',reject).listen(port,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  if(open){
    const result=await handleDesk(new Request(origin+'/api/desk',{method:'POST',
      headers:{Authorization:'Bearer '+hostKey},
      body:JSON.stringify({op:'open',confirm:true,enabled:['a01','a02','a03','a04','a05','a06','a08','a07']})}),db,hostKey);
    if(!result.ok)throw Error('Could not prepare demo');
  }
  return {origin,hostKey,db,close(){server.close();server.closeAllConnections();db.raw.close()}};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const {origin,hostKey}=await serve({port:4173,open:process.argv.includes('--open')});
  console.log('本机八张示例名片',origin+'/');
  console.log('本机临时主持人入口',origin+'/desk/#'+hostKey);
}
