const {spawnSync}=require('node:child_process');
const path=require('node:path');
const suites=['demo','flow','notice','sound','vote-ui','dance','dialogue','vote-entry',
  'directory-cache','directory-network','letter-entry','room-refresh','mobile-layout','mobile-layout --webkit'];
const failed=[];
for(const suite of suites){
  const [name,...args]=suite.split(' ');
  console.log('\nTesting',suite);
  const result=spawnSync(process.execPath,[path.join(__dirname,name+'.cjs'),...args],
    {stdio:'inherit',timeout:180000,env:{...process.env,APP_URL:''}});
  if(result.status!==0)failed.push(suite);
}
if(failed.length){console.error('Failed:',failed);process.exitCode=1}
else console.log('Passed',suites.length,'browser suites');
