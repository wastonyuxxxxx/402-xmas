const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const html=read('index.html');
assert(html.includes('name="demo"') && html.includes("connect-src 'self'"));
assert(!/name="shared"|data-(?:api|backup|public)=|src="cards\.js|https?:\/\//i.test(html));
assert(!/localStorage|fetch\(|XMLHttpRequest|sendBeacon|\/api\/|location\.hash/.test(read('demo.js')));
assert(!fs.existsSync(path.join(__dirname,'..','recovery.html')));
const audio=fs.readFileSync(path.join(__dirname,'..','assets','ring.m4a'));
assert(!audio.includes('udta') && !audio.includes('"identify"') && !audio.includes('"session"'));
const icons=require('../icons.js');
assert.equal(Object.keys(icons).length,8);
for(const data of Object.values(icons)){
  assert(data.startsWith('data:image/webp;base64,'));
  const bytes=Buffer.from(data.split(',')[1],'base64');
  assert(bytes.length<1024 && bytes.includes('VP8L') && !bytes.includes('EXIF'));
}
const vm=require('node:vm');
const {first,second}=require('../dialogue.js').parse(read('dialogue.txt'));
for(const [name,expected] of [['story',{names:['鼠蔬','薯熟'],...first}],['topics',second]]){
  const actual=vm.runInNewContext(read(name+'.js')+'\n'+name);
  assert.deepEqual(JSON.parse(JSON.stringify(actual)),expected,'Refresh offline text with node server/sync-dialogue.cjs');
}
console.log('Static entry point, icons, audio metadata and fallback dialogue passed.');
