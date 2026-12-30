const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

// In-memory shared client for tests that delay or drop the two fake transports.
// All network requests are intercepted by Playwright in those tests.
const mockRoom=require('../server/page.cjs')(
  '<meta name="shared" content="" data-api="https://room.test" data-public="demo" data-dialogue="./dialogue.txt" data-backup="https://relay.test/">'
).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/,'')
 .replace(/<script src="([a-z]+\.js)(?:\?[^"]*)?"><\/script>/g,(_,name)=>'<script>'+read(name)+'</script>')
 .replace(/<link rel="stylesheet"[^>]*>/,()=>'<style>'+read('style.css')+'</style>');

// Run the actual static entry point, with no network access.
const demoURL='https://demo.test/';
function demoRoute(route){
  const req=route.request(), url=new URL(req.url());
  const file=url.pathname.slice(1)||'index.html';
  if(url.origin!==new URL(demoURL).origin||req.method()!=='GET'||
    !/^(?:assets\/[a-z]+\.[a-z0-9]+|[a-z]+\.(?:html|css|js|txt))$/.test(file))return route.abort();
  return route.fulfill({path:path.join(root,file)});
}
module.exports={mockRoom,demoURL,demoRoute};
