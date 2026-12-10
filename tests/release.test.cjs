const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {createHash, webcrypto} = require('node:crypto');

const manifest = JSON.parse(fs.readFileSync('manifest.json'));
const official = fs.readFileSync('src/MusicBrainz.js','utf8');
const preview = official
  .replace('?.version === "1.0.0" &&\n  globalThis.NoteToNoteMusicBrainz.distribution === "public"', '?.version === "1.5.0"')
  .replace('// Discovery and recording durations use the same public service and queue.',
    '// V1.4: discovery helpers. The V1.3 public contract above is unchanged.')
  .replace('return {version:"1.0.0", distribution:"public",','return {version:"1.5.0",');
const config = fs.readFileSync('src/Configuracoes.md','utf8');
const bootstrap = fs.readFileSync('Instalador.md','utf8');
const old = name => execFileSync('git',['show','v1.3.1:'+name],{encoding:'utf8'});
const configPath = 'Musicas/Sistema/Configurações.md';
const settings = 'Musicas/Sistema/Configuracoes.json';
const sourceKey = 'ntn-musicbrainz-source-v1';
const cacheKey = 'ntn-musicbrainz-cache-v1';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const slice = (text,start,end) => text.slice(text.indexOf(start),text.indexOf(end,text.indexOf(start)));
const parse = text => text.replace(/^```dataviewjs\s*/,'').replace(/\s*```\s*$/,'');
const asBuffer = data => Buffer.from(data instanceof ArrayBuffer ? new Uint8Array(data) : data);

function fixture({files = [], store = [], latest = structuredClone(manifest)} = {}) {
  const notes = new Map(files.map(([name,value])=>[name,Buffer.from(value)]));
  const local = new Map(store);
  const folders = new Set(['Musicas','Musicas/Sistema']);
  const data = new Map([...manifest.components,...manifest.sharedAssets].map(c=>[c.source,fs.readFileSync('src/'+c.source)]));
  const download = [];
  let failStorage = false, prerelease = false;
  const base = 'https://github.com/heitormiguelviana/note-to-note/releases/download/v'+latest.release+'/';
  const request = async ({url}) => {
    const reply = (body,status=200) => {
      const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body);
      return {status,text:bytes.toString(),arrayBuffer:Uint8Array.from(bytes).buffer};
    };
    if (url.endsWith('/releases/latest')) {
      const resources = [...latest.components,...(latest.sharedAssets||[])];
      const assets = [{source:'manifest.json',sizeBytes:Buffer.byteLength(JSON.stringify(latest))},...resources]
        .filter(resource=>resource.source==='manifest.json'||data.has(resource.source))
        .map(resource=>({name:resource.source,state:'uploaded',size:resource.sizeBytes,browser_download_url:base+resource.source}));
      return reply(JSON.stringify({tag_name:'v'+latest.release,draft:false,prerelease,assets}));
    }
    if (url===base+'manifest.json') return reply(JSON.stringify(latest));
    if (url.startsWith(base)) {
      const name = url.slice(base.length);
      download.push(name);
      const bytes = data.get(name);
      if (bytes instanceof Error) throw bytes;
      return bytes ? reply(bytes) : reply('missing',404);
    }
    if (url.startsWith('https://musicbrainz.org/ws/2/recording?')) {
      const ids=new URL(url).searchParams.get('query').split(' OR ').map(term=>term.slice(4));
      return {status:200,json:{recordings:[{id:ids[0],length:126000}]}};
    }
    throw Error('URL inesperada');
  };
  const adapter = {
    exists:async name=>notes.has(name)||folders.has(name),
    mkdir:async name=>folders.add(name),
    stat:async name=>({type:folders.has(name)?'folder':'file'}),
    read:async name=>notes.get(name).toString(),
    readBinary:async name=>Uint8Array.from(notes.get(name)).buffer,
    write:async(name,value)=>{
      notes.set(name,Buffer.from(value));
    },
    writeBinary:async(name,value)=>notes.set(name,asBuffer(value))
  };
  const vault = {
    adapter,
    getAbstractFileByPath:path=>notes.has(path)?{path,extension:path.endsWith('.md')?'md':'json'}:
      folders.has(path)?{path,children:[]}:null,
    create:async(path,value)=>adapter.write(path,value),
    modify:async(file,value)=>adapter.write(file.path,value)
  };
  const node=(tag='div')=>({
    tag,style:{},children:[],textContent:'',
    appendChild(child){this.children.push(child);},
    replaceChildren(){this.children=[];}
  });
  const root = node();
  const context=vm.createContext({
    AbortController,URL,TextEncoder,TextDecoder,crypto:webcrypto,Buffer,setTimeout,clearTimeout,
    console:{warn(){},error(){},log(){}},Notice:function(){},
    requestUrl:request,require(name){return name==='obsidian'?{requestUrl:request,Platform:{isMobile:false}}:require(name);},
    dv:{container:root},app:{vault},window:{confirm:()=>true},document:{createElement:node},
    localStorage:{
      getItem:k=>local.get(k)??null,
      setItem(k,v){if(failStorage&&k===sourceKey)throw Error('Armazenamento indisponível');local.set(k,v);},
      removeItem:k=>local.delete(k)
    }
  });
  async function installBootstrap(text=bootstrap){
    root.replaceChildren();
    await vm.runInContext(`(async()=>{${parse(text)}})()`,context);
    const find=(node,label)=>node.textContent===label?node:node.children.map(child=>find(child,label)).find(Boolean);
    const check=find(root,'Verificar release'), install=find(root,'Instalar Central de Configurações');
    await check.onclick();
    if (!install.disabled) await install.onclick();
    return install.disabled;
  }
  async function manager() {
    return vm.runInContext(`(async()=>{
      const V=app.vault, A=app, pages={"Note to Note":{}}, configHttp=()=>require("obsidian").requestUrl;
      const mkdir=async path=>V.adapter.mkdir(path), parent=path=>path.slice(0,Math.max(0,path.lastIndexOf("/")));
      const elem=(text)=>({textContent:text,style:{},replaceChildren(){}});
      const E=(tag,parent,text)=>elem(text), card=()=>elem(), btn=(group,text,onclick)=>({...elem(text),onclick}),
        actions=()=>elem(), note=(group,text)=>elem(text), diagnosis=async()=>{};
      ${slice(config,'const ntnMusicBrainzSourceKey=','async function readConfig(')}
      ${slice(config,'const ntnRepo=','// Migração explícita das notas')}
      return {refresh:ntnRefresh, install:ntnInstall, status:()=>ntnStatus.textContent, shared:()=>sharedStatus.textContent,
        remote:ntnRemote, release:()=>ntnRelease, store:storeMusicBrainzSource, needsRestart:musicBrainzNeedsRestart};
    })()`,context);
  }
  return {notes,local,data,download,context,latest,installBootstrap,manager,
    failStorage:()=>{failStorage=true;},
    prerelease:()=>{prerelease=true;}};
}

test('manifesto contém cinco notas e o serviço e corresponde aos bytes finais',()=>{
  assert.doesNotThrow(()=>require('../tools/release.cjs'));
  assert.equal(manifest.components.length,5);
  assert.equal(manifest.sharedAssets.length,1);
  assert.equal(manifest.components.some(c=>c.id==='central'),false);
});

test('instalação limpa com bootstrap e gerenciador oficiais, sem Central de Descoberta',async()=>{
  const f=fixture();
  await f.installBootstrap();
  assert.equal(f.notes.get(configPath).toString(),config);
  const m=await f.manager();
  await m.refresh();
  assert.equal(m.release().rows.length,5);
  await m.install(manifest.components.map(c=>c.id));
  for(const c of manifest.components)assert.equal(digest(f.notes.get(c.destination)),c.sha256);
  assert.equal(f.local.get(sourceKey),official);
  assert.equal(f.context.NoteToNoteMusicBrainz.version,'1.0.0');
  assert.equal(m.needsRestart(),false);
  // Browser getters must receive the real window when the staged singleton is used.
  vm.runInContext(`globalThis.ntnTestWindow=true;
  Object.defineProperty(globalThis,"performance",{get(){
    if(!Object.hasOwn(this,"ntnTestWindow"))throw Error("Illegal invocation");
    return {now:()=>0};
  }});`,f.context);
  const loaded=await f.context.NoteToNoteMusicBrainz.searchRecordingDurations(['dbe101ad-d755-433a-adb9-000000000001']);
  assert.equal(loaded.durations.size,1);
  assert.equal(f.notes.has(settings),false);
  await m.refresh();
  const count=f.download.length;
  await m.install([]);
  assert.equal(f.download.length,count);
});

test('v1.3.1 aceita bootstrap próprio e seu gerenciador antigo rejeita lista de cinco',async()=>{
  const f=fixture({files:[
    [configPath,old('src/Configuracoes.md')],['Monitor.md',old('src/Monitor.md')],
    ['Central.md','Nota pessoal de Descoberta'],[settings,'configuração pessoal']
  ]});
  const legacy=old('src/Configuracoes.md');
  const code=slice(legacy,'const ntnAllowed=','const ntnPage=')+slice(legacy,'async function ntnRemote(','async function ntnState(');
  const run=vm.runInContext(`(async()=>{
    const ntnApi="https://example.test/releases/latest";
    const ntnGet=async url=>requestUrl({url});
    const ntnBytes=response=>new Uint8Array(response.arrayBuffer);
    const ntnAsset=(release,name)=>release.assets.find(asset=>asset.name===name);
    const ntnValidHash=hash=>/^[a-f0-9]{64}$/.test(hash);
    ${code}
    return ntnRemote();
  })()`,f.context);
  await assert.rejects(run,/todos os seis módulos/);
  await f.installBootstrap(old('Instalador.md'));
  assert.equal(f.notes.get(configPath).toString(),config);
  const m=await f.manager();
  await m.refresh();
  const monitor=m.release().rows.find(row=>row.c.id==='monitor');
  assert.equal(monitor.local.protected,undefined);
  await m.install(['monitor']);
  assert.equal(digest(f.notes.get('Monitor.md')),monitor.c.sha256);
  assert.equal(f.notes.get(settings).toString(),'configuração pessoal');
  assert.equal(f.notes.get('Central.md').toString(),'Nota pessoal de Descoberta');
  const backups=[...f.notes].filter(([path])=>path.includes('/Backups/Note to Note/'));
  assert.ok(backups.some(([,value])=>value.toString()===legacy));
  assert.ok(backups.some(([,value])=>value.toString()===old('src/Monitor.md')));
});

test('mesmo número e hash diferente permite reinstalação, downgrade comum fica protegido',async()=>{
  const f=fixture({files:[
    ['Roleta.md',fs.readFileSync('src/Roleta.md','utf8')+'\n<!-- ajustes locais -->'],
    ['Monitor.md','```dataviewjs\n// V1.40.0 — Versão posterior\n```']
  ]});
  const m=await f.manager();
  await m.refresh();
  assert.equal(m.release().rows.find(row=>row.c.id==='monitor').local.protected,true);
  assert.equal(m.release().rows.find(row=>row.c.id==='roleta').local.protected,undefined);
  await m.install(['monitor']);
  assert.match(m.status(),/versão local mais recente/);
  await m.install(['roleta']);
  assert.equal(digest(f.notes.get('Roleta.md')),manifest.components.find(c=>c.id==='roleta').sha256);
  assert.match(f.notes.get('Monitor.md').toString(),/1\.40\.0/);
});

test('1.5.0 ativo conserva fila até reiniciar, fonte 1.0.0 fica pronta e cache intacto',async()=>{
  assert.equal(digest(preview),'87d9c7573da93e3d5882de4f85df8c0248b7626cb398aad2df69466a07888d3a');
  const f=fixture({store:[[sourceKey,preview],[cacheKey,'{"marcador":"cache experimental"}']]});
  vm.runInContext(preview,f.context);
  const previous=f.context.NoteToNoteMusicBrainz;
  const m=await f.manager();
  await m.refresh();
  await m.install([]);
  assert.equal(f.local.get(sourceKey),official);
  assert.equal(f.context.NoteToNoteMusicBrainz,previous);
  assert.match(m.shared(),/Reinicie/);
  assert.equal(f.local.get(cacheKey),'{"marcador":"cache experimental"}');
  const restarted=fixture({store:[...f.local]});
  await restarted.manager();
  const service=restarted.context.NoteToNoteMusicBrainz;
  assert.equal(service.version,'1.0.0');
  for(const key of Object.keys(previous))assert.equal(typeof service[key],typeof previous[key],key);
  const a='dbe101ad-d755-433a-adb9-000000000001', b='dbe101ad-d755-433a-adb9-000000000002';
  const result=await service.searchRecordingDurations([a,b]);
  assert.equal(result.durations.get(a),126000);
  assert.equal(result.durations.has(b),false);
  vm.runInContext(official,restarted.context);
  assert.equal(restarted.context.NoteToNoteMusicBrainz,service);
});

test('hash inválido, anexo ausente e download interrompido preservam notas e serviço',async()=>{
  for(const mode of ['hash','missing','download','storage']){
    const f=fixture({files:[[settings,'preferências']],store:[[sourceKey,preview],[cacheKey,'{}']]});
    vm.runInContext(preview,f.context);
    const oldService=f.context.NoteToNoteMusicBrainz;
    const m=await f.manager();
    await m.refresh();
    if(mode==='hash')f.data.set('MusicBrainz.js',Buffer.alloc(Buffer.byteLength(official),65));
    if(mode==='missing')f.data.delete('MusicBrainz.js');
    if(mode==='download')f.data.set('MusicBrainz.js',Error('Download interrompido'));
    if(mode==='storage')f.failStorage();
    await m.install(['monitor']);
    assert.match(m.status(),/^Erro:/);
    assert.equal(f.notes.has('Monitor.md'),false);
    assert.equal(f.notes.get(settings).toString(),'preferências');
    assert.equal(f.local.get(sourceKey),preview);
    assert.equal(f.context.NoteToNoteMusicBrainz,oldService);
  }
});

test('export inválido e downgrade indevido do MusicBrainz preservam instalação anterior',async()=>{
  const future=official.replaceAll('"1.0.0"','"1.6.0"');
  const f=fixture({store:[[sourceKey,future]]});
  const m=await f.manager();
  const oldService=f.context.NoteToNoteMusicBrainz;
  assert.throws(()=>m.store('globalThis.NoteToNoteMusicBrainz = {version:"1.0.0"}','1.0.0','v1.4.0'),/incompatível/);
  assert.throws(()=>m.store(official,'1.0.0','v1.4.0'),/anterior/);
  assert.equal(f.local.get(sourceKey),future);
  assert.equal(f.context.NoteToNoteMusicBrainz,oldService);
});

test('bootstrap rejeita pré-release e usa o transporte do Obsidian na ausência do global',async()=>{
  const f=fixture();
  f.prerelease();
  await f.installBootstrap();
  assert.equal(f.notes.has(configPath),false);
  const g=fixture();
  delete g.context.requestUrl;
  await g.installBootstrap();
  assert.equal(g.notes.get(configPath).toString(),config);
});

test('os três carregadores da distribuição aceitam e reutilizam a instância pública',()=>{
  const monitor=fs.readFileSync('src/Monitor.md','utf8');
  const roulette=fs.readFileSync('src/Roleta.md','utf8');
  const report=fs.readFileSync('src/Relatorio.md','utf8');
  const loaders=[
    `const MUSICBRAINZ_SOURCE_KEY="${sourceKey}";
    const MUSICBRAINZ_ACTIVE_SOURCE=Symbol.for("note-to-note.musicbrainz.activeSource");
    let musicBrainzService;
    ${slice(monitor,'function getObsidianRequest()','// ESTADO')}
    return musicBrainzService;`,
    `${slice(roulette,'function supportsMusicBrainz(service)','function exactCredits')}
    return musicBrainz();`,
    `${slice(report,'function reportHttp()','const pendingMetadata')}
    if(musicBrainzMode!=="native")throw Error("Busca coletiva indisponível");
    return musicBrainzService;`
  ];
  for(const first of loaders){
    const {context}=fixture({store:[[sourceKey,official]]});
    const service=vm.runInContext(`(()=>{${first}})()`,context);
    assert.equal(service.version,'1.0.0');
    for(const code of loaders)assert.equal(vm.runInContext(`(()=>{${code}})()`,context),service);
  }
});

test('manifesto legado de seis módulos continua legível e o novo exige o recurso público',async()=>{
  const legacy=JSON.parse(old('manifest.json'));
  const f=fixture({latest:legacy});
  for(const c of legacy.components)f.data.set(c.source,Buffer.from(old('src/'+c.source)));
  const m=await f.manager();
  const remote=await m.remote();
  assert.equal(remote.modules.length,6);
  assert.equal(remote.sharedAssets.length,0);
  const g=fixture();
  g.latest.sharedAssets=[];
  const newManager=await g.manager();
  await assert.rejects(newManager.remote(),/requer cinco módulos oficiais e MusicBrainz/);
});

test('uma fonte pública de mesmo número e bytes diferentes aguarda reinício sem duplicar fila',async()=>{
  const source=official+'\n// Mesma versão, outras assinaturas.\n';
  const f=fixture({store:[[sourceKey,source]]});
  const m=await f.manager();
  const running=f.context.NoteToNoteMusicBrainz;
  await m.refresh();
  await m.install([]);
  assert.equal(f.local.get(sourceKey),official);
  assert.equal(f.context.NoteToNoteMusicBrainz,running);
  assert.equal(m.needsRestart(),true);
});

test('sorteios, sessões, durações e modelos de exportação mantêm o comportamento aprovado',()=>{
  const monitor=fs.readFileSync('src/Monitor.md','utf8');
  const roulette=fs.readFileSync('src/Roleta.md','utf8');
  const report=fs.readFileSync('src/Relatorio.md','utf8');
  const mockMath=Object.create(Math);
  mockMath.random=()=>0;
  const albums=[{id:'a',artist:'A'},{id:'b',artist:'B'}];
  const modes=new Function('Math','albums',`
    const norm=String, drawHistory=[albums[0]], albumIds=a=>[a.id],albumWorkKey=a=>a.id;
    const state={drawMode:"random"};
    ${slice(roulette,'function pickAlbum(','backButton.addEventListener')}
    ${slice(roulette,'function pickSurprise(','// SORTEIO')}
    const random=pickAlbum(albums);
    state.drawMode="surprise";
    return [random,pickAlbum(albums)];
  `)(mockMath,albums);
  assert.deepEqual(modes,[albums[1],albums[1]]);
  const group=new Function(`
    const CFG={maxSessionGapMinutes:5};
    const albumMatch=(album,artist,ids,session)=>album===session.album&&artist===session.artist?1:0;
    const mergeAlbumMetadata=()=>{};
    ${monitor.match(/function groupIntoSessions\(tracks\) \{[\s\S]*?\n\}/)[0]}
    return groupIntoSessions;
  `)();
  const sample=[1000,2000,302000,604000].map(timestamp=>({
    timestamp,artist:'A',album:'Álbum',artistKey:'a',albumKey:'álbum'
  }));
  assert.deepEqual(group(sample).map(session=>session.tracks.length),[3,1]);
  const listening=new Function(`
    const validDuration=value=>value>0?value:null,ESTIMATED_SECONDS_PER_SCROBBLE=180;
    ${slice(report,'function listeningTime(','function durationEstimateLabel(')}
    return listeningTime;
  `)();
  const scrobbles=[{durationMs:60000},{durationMs:180000},{}];
  const stats=listening(scrobbles);
  assert.equal(stats.estimated,360);
  assert.equal(stats.estimateMethod,'adaptive');
  assert.equal(listening([{durationMs:60000},{},{}]).estimated,420);
  assert.equal(listening([{durationMs:60000}]).estimateMethod,'none');
  const exporters=new Function(`
    const leadingAlbum=()=>({album:"Álbum"}),reportDateRange=()=>"período",reportNumber=String;
    const reportDuration=seconds=>seconds/60+" min";
    ${slice(report,'function wrappedModel(','function renderWrappedCanvas(')}
    ${slice(report,'function buildTopsterItems(','async function resolveTopsterImages(')}
    return {wrappedModel,buildTopsterItems};
  `)();
  const data={period:'month',bounds:{to:100},scrobbles,listening:stats,artists:[['A',3]],tracks:[{name:'Faixa'}],
    releases:[{album:'Single',type:'single',scrobbles:4},{album:'Álbum',scrobbles:3}]};
  assert.equal(exporters.wrappedModel(data).time,'6 min');
  assert.deepEqual(exporters.buildTopsterItems(data,'albums').map(item=>item.title),['Álbum']);
  assert.match(report,/canvas\.width = 1080;\s*canvas\.height = 1920/);
  assert.match(report,/const DURATION_REMOTE_MS = 30000/);
});
