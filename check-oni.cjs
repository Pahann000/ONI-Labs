const { spawn } = require('node:child_process');
const { randomBytes, randomInt } = require('node:crypto');
const assert = require('node:assert/strict');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const tunnels = [];
function stop() {
  for (const child of tunnels) if (child.exitCode === null) child.kill();
}
process.once('SIGINT', () => { stop(); process.exit(130); });

function open(name, port) {
  return new Promise((resolve, reject) => {
    const child = spawn('kubectl', ['--context=docker-desktop','-n','oni-course',
      'port-forward','--address=127.0.0.1','service/'+name, ':'+port],
      { windowsHide: true, stdio: ['ignore','pipe','inherit'] });
    tunnels.push(child);
    const timer = setTimeout(() => reject(Error('Timeout: '+name)), 25000);
    let output = '';
    child.once('error', e => { clearTimeout(timer); reject(e); });
    child.once('exit', () => { clearTimeout(timer); reject(Error('Port-forward stopped: '+name)); });
    child.stdout.on('data', chunk => {
      output += chunk;
      const m = output.match(/Forwarding from 127\.0\.0\.1:(\d+) ->/);
      if (m) {
        clearTimeout(timer);
        resolve('http://127.0.0.1:'+m[1]+'/api/'+name);
      }
    });
  });
}

async function request(url, data, expected = data ? 201 : 200) {
  const res = await fetch(url, { method: data ? 'POST' : 'GET',
    headers: {'Content-Type':'application/json'}, body: JSON.stringify(data),
    signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  if (res.status !== expected) {
    let reason = '';
    try { reason = JSON.parse(text).message || ''; } catch {}
    throw Error(new URL(url).pathname+' HTTP '+res.status+' (expected '+expected+') '+reason);
  }
  return text ? JSON.parse(text) : null;
}

async function scenarios(account, auth, tx) {
  const users = account+'/user';
  const tag = randomBytes(5).toString('hex');
  async function create(letter) {
    const login = 'oni'+letter+tag;
    const password = randomBytes(16).toString('hex');
    const profile = {login,password,phone:'79'+randomInt(100000000,1000000000),
      firstName:'Demo'+letter,lastName:'ONI',middleName:'Test',email:login+'@example.invalid'};
    await request(users,profile);
    const result = await request(users+'?logins='+login);
    assert.equal(result.total,1);
    const row = result.items[0];
    assert.equal(row.login,login);
    assert.match(row.userId,/^[a-f0-9-]{36}$/i);
    assert.equal(String(row.balance),'0');
    console.log('OK registration',letter,login,row.userId);
    return {id:row.userId,login,password};
  }
  const a = await create('A'), b = await create('B');
  assert.notEqual(a.id,b.id);
  const credentials = {login:a.login,password:a.password};
  for (let i=0;i<2;i++) {
    const tokens = await request(auth+'/login',credentials);
    assert.ok(tokens.access && tokens.refresh,'Missing login tokens');
    const updated = await request(auth+'/refresh/token',{refresh:tokens.refresh});
    assert.ok(updated.access && updated.refresh,'Missing refreshed tokens');
  }
  console.log('OK login x2 and refresh');
  await request(auth+'/login',{...credentials,password:'wrong'},401);
  console.log('OK wrong password rejected (401)');
  async function operation(transactionType,amount,balances,counts,fail=false) {
    const body = { userId:a.id,amount,transactionType };
    if (transactionType==='TRANSFER') body.recipient=b.id;
    await request(tx,body);
    const deadline = Date.now()+60000;
    let state;
    do {
      state = await Promise.all([a,b].map(async user => {
        const row = await request(users+'/'+user.id);
        const history = await request(tx+'?userIds='+user.id);
        assert.ok(history.items.every(x=>x.userId===user.id),'Incorrect user filter');
        return {balance:String(row.balance),statuses:history.items.map(x=>x.status).sort()};
      }));
      if (state.every((row,i)=>row.balance===balances[i] &&
          row.statuses.length===counts[i] &&
          row.statuses.filter(s=>s==='FAILED').length===Number(fail && i===0) &&
          row.statuses.every(s=>['COMPLETED','FAILED'].includes(s)))) {
        console.log('OK',transactionType,amount,fail?'FAILED (expected)':'COMPLETED',
          'A='+balances[0],'B='+balances[1]);
        return;
      }
      await sleep(1200);
    } while (Date.now()<deadline);
    throw Error(transactionType+' timeout: '+JSON.stringify(state));
  }
  await operation('DEPOSIT','10000',['10000','0'],[1,0]);
  await operation('TRANSFER','3000',['7000','3000'],[2,1]);
  await operation('WITHDRAWL','2000',['5000','3000'],[3,1]);
  await operation('TRANSFER','6000',['5000','3000'],[4,1],true);
  console.log('ALL CHECKS PASSED');
}

if (require.main === module) {
  Promise.all(['account','auth','transaction'].map((name,i)=>open(name,9000+i)))
    .then(urls=>scenarios(...urls)).catch(e=>{
      console.error('FAIL',e.message,e.cause?.message || ''); process.exitCode=1;
    }).finally(stop);
}
module.exports = scenarios;
