// Run with Node.js on the Windows host. Targets Docker Desktop only.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
process.chdir(__dirname);
const namespace = 'oni-course';
const apps = ['account', 'auth', 'transaction'];
const files = fs.readdirSync('k8s').filter(f => f.endsWith('.yaml'));
function run(bin, args, input, capture = false, cwd = '.') {
  const result = spawnSync(bin, args, {
    cwd, encoding: 'utf8', input, windowsHide: true,
    stdio: [input ? 'pipe' : 'ignore', capture ? 'pipe' : 'inherit', 'inherit']
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(bin + ' ' + args.join(' ') + ' failed');
  return result.stdout;
}
const docker = (...args) => run('docker', ['--context', 'desktop-linux', ...args]);
const kube = (args, input, capture) => run('kubectl',
  ['--context=docker-desktop', '-n', namespace, ...args], input, capture);
const images = new Map();
function manifest(file) {
  return fs.readFileSync('k8s/' + file, 'utf8').replace(
    /^( +)image: (\S+)$/gm, (line, indent, image) =>
      images.has(image) ? indent + 'image: ' + images.get(image) +
        '\n' + indent + 'imagePullPolicy: IfNotPresent' : line);
}
const apply = file => kube(['apply', '-f', '-'], manifest(file));
async function ensureImage(image) {
  const cached = spawnSync('docker', ['--context','desktop-linux','image','inspect',image],
    {stdio:'ignore', windowsHide:true});
  if (cached.status === 0) {
    console.log('Using local image:', image);
    return image;
  }
  const mirror = 'mirror.gcr.io/' + (image.includes('/') ? '' : 'library/') + image;
  for (const ref of [image, mirror]) {
    try { docker('pull', ref); return ref; }
    catch { console.warn('Could not pull', ref); }
  }
  const dns = require('node:dns').promises;
  for (const host of ['registry-1.docker.io','mirror.gcr.io','registry.npmjs.org']) {
    try { await dns.lookup(host); console.log('Windows DNS OK:', host); }
    catch (e) { console.error('Windows DNS:', host, e.code); }
  }
  throw Error('Image unavailable: ' + image + '. Check Docker Desktop networking and retry with --resume.');
}
const ready = name => kube(['rollout','status','deployment/' + name,'--timeout=300s']);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  if (process.argv.includes('--check')) {
    for (const f of ['docker-compose.yml','docker-compose-k8s.yml'])
      run('docker', ['compose','-f',f,'config','-q']);
    const yaml = require('./auth/node_modules/js-yaml');
    for (const file of files) {
      const doc = yaml.load(fs.readFileSync('k8s/' + file, 'utf8'));
      if (!doc.kind || !doc.metadata.name) throw Error(file);
      for (const c of doc.spec?.template?.spec?.containers || []) {
        if (apps.includes(c.name)) {
          const probe = c.readinessProbe?.httpGet;
          if (probe?.path !== '/api/' + c.name + '/docs-json' ||
              probe.port !== c.ports[0].containerPort) throw Error(file);
        }
        for (const probe of [c.readinessProbe, c.livenessProbe]) {
          if (probe?.exec?.command[0].includes(' ')) throw Error(file);
        }
      }
    }
    console.log('Compose and YAML checks passed:', files.length, 'manifests');
    return;
  }
  if (process.argv.includes('--update-transaction')) {
    const base = await ensureImage('node:22-alpine');
    docker('compose','build','--build-arg','NODE_IMAGE=' + base,'transaction');
    const ref = manifest('transaction-deployment.yaml').match(/^ +image: (\S+)/m)[1];
    const tag = ref.replace(/:oni-local$/, ':oni-' + Date.now());
    docker('tag',ref,tag);
    kube(['set','image','deployment/transaction','transaction=' + tag]);
    ready('transaction');
    await checkApis();
    run(process.execPath, ['check-oni.cjs']);
    return;
  }
  if (process.argv.includes('--readiness')) {
    for (const name of apps) {
      apply(name + '-deployment.yaml');
      ready(name);
    }
    return checkApis();
  }
  if (!process.argv.includes('--resume')) {
    for (const command of ['yarn.cmd install --frozen-lockfile', 'yarn.cmd build', 'yarn.cmd test'])
      run('cmd.exe', ['/d','/c',command], undefined, false, 'auth');
  }
  docker('version');
  kube(['wait','--for=condition=Ready','nodes','--all','--timeout=120s']);
  const base = await ensureImage('node:22-alpine');
  docker('compose','build','--build-arg','NODE_IMAGE=' + base);
  for (const file of files) {
    const ref = fs.readFileSync('k8s/' + file,'utf8').match(/^ +image: (\S+)/m)?.[1];
    if (ref && !ref.endsWith(':oni-local') && !images.has(ref))
      images.set(ref, await ensureImage(ref));
  }
  if (!kube(['get','namespace',namespace,'--ignore-not-found','-o','name'], undefined, true).trim())
    kube(['create','namespace',namespace]);
  for (const f of files.filter(f => /-(configmap|service)\.yaml$/.test(f))) apply(f);
  for (const name of ['postgres','redis','zookeeper','kafka-broker']) {
    apply(name + '-deployment.yaml');
    ready(name);
  }
  for (const name of ['kafka-init','account-migration','transaction-migration']) {
    const yaml = manifest(name + '-pod.yaml')
      .replace('\n  name: ' + name, '\n  generateName: ' + name + '-');
    const pod = kube(['create','-f','-','-o','name'], yaml, true).trim();
    try {
      kube(['wait','--for=jsonpath={.status.phase}=Succeeded',pod,'--timeout=300s']);
    } finally { kube(['logs',pod,'--tail=25']); }
  }
  for (const name of [...apps,'kafka-ui','redis-commander']) {
    apply(name + '-deployment.yaml');
    if (apps.includes(name)) kube(['rollout','restart','deployment/' + name]);
    ready(name);
  }
  await checkApis();
}

async function checkApis() {
  kube(['get','pods']);
  for (const [i,name] of apps.entries()) {
    const path = '/api/v1/namespaces/' + namespace + '/services/' + name +
      ':' + (9000+i) + '/proxy/api/' + name + '/docs-json';
    for (let attempt=0; ; attempt++) {
      try {
        const doc = JSON.parse(kube(['get','--request-timeout=8s','--raw='+path],undefined,true));
        if (!doc.openapi) throw Error('Missing OpenAPI document for ' + name);
        console.log(name, 'OpenAPI OK');
        break;
      } catch (e) {
        if (attempt >= 11) throw e;
        await pause(5000);
      }
    }
  }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
