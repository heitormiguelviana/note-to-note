const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync('src/Configuracoes.md','utf8');
const defaults=src.match(/const defaults = \{([\s\S]*?)\n\};/)[1];
assert.match(defaults,/listenbrainz:/);
assert.doesNotMatch(defaults,/lastfm:/);
// Exercise the same defaults-plus-legacy merge used by the Dataview note.
const merge=new Function('defaults','old',`let cfg=structuredClone(defaults); if(old){cfg={...defaults,...old,paths:{...defaults.paths,...old.paths},listenbrainz:{...defaults.listenbrainz,...old.listenbrainz},integrations:{...defaults.integrations,...old.integrations},preferences:{...defaults.preferences,...old.preferences}};} return cfg;`);
const base={schemaVersion:1,paths:{musicRoot:'Musicas',central:'Musicas/Central',feedback:'Musicas/Central/Feedback.md'},listenbrainz:{enabled:false,username:'',token:''},integrations:{spotifyEnabled:true,mediaDbEnabled:true},preferences:{language:'pt-BR'}};
const old={...base,lastfm:{username:'legacy-user',apiKey:'legacy-key'},custom:'keep'};
const loadedOld=merge(base,old);assert.deepEqual(loadedOld.lastfm,old.lastfm);assert.equal(loadedOld.custom,'keep');assert.deepEqual(merge(base,loadedOld).lastfm,old.lastfm);
const loadedNew=merge(base,{schemaVersion:1});assert.equal('lastfm' in loadedNew,false);assert.deepEqual(loadedNew.listenbrainz,base.listenbrainz);
assert.match(src,/listenbrainz:\{\.\.\.cfg\.listenbrainz/);assert.doesNotMatch(src,/lfUser|lfKey|Testar Last\.fm|API Key Last\.fm/);
console.log('listenbrainz migration scenarios: ok');

const {test}=require('node:test');
const vm=require('node:vm');
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.style={};this.dataset={};this.classList={add(){},toggle(){}};this.handlers={};this.textContent='';}
 appendChild(child){this.children.push(child);return child;}
 replaceChildren(){this.children=[];}
 setAttribute(key,value){this[key]=value;}
 addEventListener(event,handler){this.handlers[event]=handler;}
 focus(){this.focused=true;}
 get childElementCount(){return this.children.length;}
}
async function openConfig({spotify,profile,source,request,old,failStorage=false}={}){
 const writes=[];
 const store=new Map(source?[['ntn-musicbrainz-source-v1',source]]:[]);
 const localStorage={getItem:key=>store.get(key)??null,
  setItem:(key,value)=>{if(failStorage)throw Error('quota');store.set(key,value);},
  removeItem:key=>store.delete(key)};
 const vault={getName:()=> 'fixture',
  getAbstractFileByPath:path=>path==='Musicas/Sistema/Configuracoes.json'&&old?{path}:null,
  read:async()=>typeof old==='string'?old:JSON.stringify(old),
  createFolder:async()=>{},modify:async(file,content)=>writes.push(content),
  create:async(path,content)=>writes.push(content),
  adapter:{exists:async()=>false}};
 const root=new Element('div');
 const app={vault,plugins:{plugins:spotify?{'spotify-api':spotify}:{},manifests:{}},commands:{commands:{}}};
 const document={getElementById:()=>null,head:new Element('head'),createElement:tag=>new Element(tag)};
 const http=request||(async()=>({status:200,json:{payload:{listens:[]}}}));
 const context={dv:{app,container:root},document,window:{confirm:()=>true,spotifysdk:profile?{currentUser:{profile}}:null},
  localStorage,require:name=>name==='obsidian'?{requestUrl:http}:require(name),
  navigator:{clipboard:{writeText:async()=>{}}},structuredClone,TextEncoder,TextDecoder,console,URL};
 vm.createContext(context);
 const body=src.replace(/^\`\`\`dataviewjs\s*/,'').replace(/\s*\`\`\`\s*$/,'');
 const exposed='return {refreshSpotify,spStatus,spPrimary,spSetup,spId,spSecret,musicBrainzIsNewer,values,lbRemoveToken,lbToken,cfg,storeMusicBrainzSource,initializeMusicBrainz,configHttp,diagnosis,diag,ntnInstall,store:null};';
 const ui=await vm.runInContext('(async()=>{'+body+';'+exposed+'})()',context);
 await ui.refreshSpotify();
 return {ui,root,context,store,writes};
}
test('Spotify mostra estados reais e recolhe a configuração técnica',async()=>{
 let result=await openConfig();
 assert.match(result.ui.spStatus.textContent,/ausente ou desativado/);
 assert.equal(result.ui.spPrimary.textContent,'Como instalar');
 const spotify={settings:{},saveSettings:async()=>{}};
 result=await openConfig({spotify});
 assert.equal(result.ui.spPrimary.textContent,'Configurar Spotify');
 spotify.settings={spotify_client_id:'id',spotify_client_secret:'secret'};
 result=await openConfig({spotify,profile:async()=>({id:'user',display_name:'Fixture'})});
 assert.match(result.ui.spStatus.textContent,/Conectado como Fixture/);
 assert.equal(result.ui.spPrimary.textContent,'Verificar conexão');
 assert.notEqual(result.ui.spSetup.open,true);
 result=await openConfig({spotify,profile:async()=>{throw Error('offline');}});
 assert.equal(result.ui.spPrimary.textContent,'Conectar conta');
 assert.doesNotMatch(result.ui.spStatus.textContent,/conexão verificada/);
 assert.equal(result.ui.spPrimary.disabled,false);
});
test('MusicBrainz usa require do Obsidian, inicializa a fonte salva e restaura global em falha',async()=>{
 const serviceSource='globalThis.NoteToNoteMusicBrainz={version:"1.2.1",resolveListen(){},coverArt(){},http:requestUrl};';
 const {ui,context}=await openConfig({source:serviceSource});
 assert.equal(context.NoteToNoteMusicBrainz.version,'1.2.1');
 assert.equal(context.NoteToNoteMusicBrainz.http,ui.configHttp());
 assert.match(ui.diag.textContent,/MusicBrainz: disponível · v1.2.1/);
 assert.throws(()=>ui.initializeMusicBrainz('globalThis.NoteToNoteMusicBrainz={};'),/incompatível/);
 assert.equal(context.NoteToNoteMusicBrainz.version,'1.2.1');
 assert.equal(ui.musicBrainzIsNewer('1.2.1','1.2.0'),true);
 assert.equal(ui.musicBrainzIsNewer('1.2.1','1.2.1'),false);
 assert.equal(ui.musicBrainzIsNewer('1.2.1','1.3.0'),false);
});
test('novas configurações exigem perfil próprio e token pode ser removido sem perder legado',async()=>{
 const {ui}=await openConfig({old:{schemaVersion:1,lastfm:{apiKey:'legacy'},listenbrainz:{enabled:true,username:'fixture',token:'saved'}}});
 assert.equal(ui.values().listenbrainz.token,'saved');
 ui.lbRemoveToken.checked=true;
 assert.equal(ui.values().listenbrainz.token,'');
 assert.equal(ui.values().lastfm.apiKey,'legacy');
 const fresh=await openConfig();
 assert.equal(fresh.ui.cfg.listenbrainz.username,'');
 assert.equal(fresh.ui.cfg.listenbrainz.enabled,false);
});
test('JSON inválido não é sobrescrito ao salvar',async()=>{
 const {root,writes}=await openConfig({old:'broken json'});
 const walk=element=>[element,...element.children.flatMap(walk)];
 const button=walk(root).find(element=>element.tag==='button'&&element.textContent==='Salvar Configuracoes.json');
 await button.handlers.click();
 assert.equal(writes.length,0);
 assert.ok(walk(root).some(element=>element.textContent.includes('Corrija o arquivo de configuração')));
});

test('recurso compartilhado é instalado na chave do serviço e restaurado após conteúdo inválido',async()=>{
 assert.doesNotMatch(src,/MusicBrainz neste dispositivo|Preparar \/ atualizar MusicBrainz|Carregar MusicBrainz\.js|sharedImport|ntnRelocate|Mover módulos antigos para a raiz/);
 assert.match(src,/storeMusicBrainzSource\(content,shared\.c\.version\)/);
 const source=fs.readFileSync('src/MusicBrainz.js','utf8');
 const {ui,store,context}=await openConfig();
 const service=ui.storeMusicBrainzSource(source,'1.3.0');
 assert.equal(service.version,'1.3.0');
 assert.equal(store.get('ntn-musicbrainz-source-v1'),source);
 await ui.diagnosis();
 assert.match(ui.diag.textContent,/v1.3.0/);
 assert.throws(()=>ui.storeMusicBrainzSource('globalThis.NoteToNoteMusicBrainz={version:"bad"};'),/incompatível/);
 assert.equal(context.NoteToNoteMusicBrainz.version,'1.3.0');
 assert.equal(store.get('ntn-musicbrainz-source-v1'),source);
 assert.throws(()=>ui.storeMusicBrainzSource(source,'9.0.0'),/manifesto/);
 assert.equal(context.NoteToNoteMusicBrainz,service);
});
test('falha de armazenamento na instalação local conserva a API anterior',async()=>{
 const {ui,context,store}=await openConfig({source:'globalThis.NoteToNoteMusicBrainz={version:"1.2.1",resolveListen(){},coverArt(){}};',failStorage:true});
 const previous=context.NoteToNoteMusicBrainz;
 const before=store.get('ntn-musicbrainz-source-v1');
 assert.throws(()=>ui.storeMusicBrainzSource(fs.readFileSync('src/MusicBrainz.js','utf8')),/quota/);
 assert.equal(context.NoteToNoteMusicBrainz,previous);
 assert.equal(store.get('ntn-musicbrainz-source-v1'),before);
});
