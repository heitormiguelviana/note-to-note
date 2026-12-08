const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('src/Relatorio.md','utf8');
const releaseId='11111111-1111-1111-1111-111111111111';
const groupId='22222222-2222-2222-2222-222222222222';
const artistId='33333333-3333-3333-3333-333333333333';
const recordingId='44444444-4444-4444-4444-444444444444';
const end=1800000000;
const raw=(seconds,name='Song',extra={})=>({listened_at:seconds,recording_msid:name,
  track_metadata:{artist_name:'Band',release_name:'Album',track_name:name,additional_info:{},...extra}});

class Element{
  constructor(tag='div',options={}){this.tag=tag;this.children=[];this.style={};this.dataset={};this.isConnected=true;
    Object.assign(this,options);this.classList={add(){},toggle(){},remove(){}};}
  createEl(tag,opts){const child=new Element(tag,opts);this.children.push(child);return child;}
  createDiv(opts){return this.createEl('div',opts);}
  empty(){this.children=[];}
  addClass(){}
  removeClass(){}
  setAttribute(key,value){this[key]=value;}
  setText(value){this.text=value;}
  appendChild(child){this.children.push(child);}
  addEventListener(){}
  querySelector(){return this.children.at(-1);}
}
function fakeCanvas(){
  const drawing=[];
  const gradient={addColorStop(){}};
  const context=new Proxy({measureText:text=>({width:String(text).length*10}),
    createLinearGradient:()=>gradient,createRadialGradient:()=>gradient},
    {get:(obj,key)=>key in obj?obj[key]:(...args)=>{if(key==='fillText')drawing.push(args[0]);}});
  return {width:0,height:0,style:{},getContext:()=>context,drawing,toBlob:fn=>fn(new Blob(['fixture'],{type:'image/png'}))};
}
async function harness({listens=[],request,service,spotify,config={},storage=new Map(),pages=[],mobile=false,indexedDB}={}){
  let time=end*1000,requests=[];
  const clock=class extends Date{constructor(...args){super(...(args.length?args:[time]));}static now(){return time;}};
  const defaults={schemaVersion:1,paths:{musicRoot:'Musicas',central:'Musicas/Central'},
    listenbrainz:{enabled:true,username:'fixture-user',token:'private-token'},
    integrations:{spotifyEnabled:true,mediaDbEnabled:true},...config};
  const root=new Element();
  const vault={getAbstractFileByPath:()=>({extension:'json'}),read:async()=>JSON.stringify(defaults),
    getResourcePath:file=>'app://vault/'+file.path};
  const document={createElement:tag=>tag==='canvas'?fakeCanvas():new Element(tag),head:new Element(),getElementById:()=>null};
  const app={isMobile:mobile,vault,metadataCache:{getFirstLinkpathDest:path=>({path})}};
  const context={dv:{app,container:root,pages:()=>({where:filter=>pages.filter(filter)})},app,
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    window:{spotifysdk:spotify},navigator:{userAgent:mobile?'Android':'Desktop'},document,URL,URLSearchParams,Date:clock,Map,Set,WeakMap,Promise,
    setTimeout:(fn,ms)=>{time+=ms||0;queueMicrotask(fn);return 0;},
    clearTimeout(){},structuredClone,Blob,TextEncoder,TextDecoder,
    indexedDB,
    Notice:class{},console:{warn(){},error(){}},
    require:name=>name==='obsidian'?{Platform:{isMobile:mobile},requestUrl:context.requestUrl}:require(name),
    requestUrl:async opts=>{
      requests.push(opts);
      return request?request(opts,requests.length):{status:200,json:{payload:{listens}}};
    },
    NoteToNoteMusicBrainz:service};
  vm.createContext(context);
  const body=source.replace(/^```dataviewjs\s*/,'').replace(/\s*```\s*$/,'')
    .replace('await build(dv.container);',`return {CFG,state,parseTrack,getScrobbles,historyMemory,readHistorySnapshots,
      buildCounts,trackArtistCredits,renderArtists,renderActivity,groupSessions,analyzeReleases,metadataFromRelease,applyReleaseCoverage,enrichReleaseMetadata,
      listeningTime,enrichMissingAlbums,enrichDurations,loadGenres,loadArtistImages,resolveReportCover,getLibrary,build,
      periodBounds,loadCache,saveCache,buildWrappedModel,buildWrappedSections,buildTopsterItems,
      renderTopsterCanvas,TOPSTER_DEFAULTS,exportCanvasScale,isMobileReport,canvasToBlob,copyExportImage,
      enrichImages,resolveTrackArtwork,addImage,validImage,durationCache,secondaryJson,loadImage};`);
  const api=await vm.runInContext('(async()=>{'+body+'})()',context);
  return {api,root,requests,context,storage,tick:ms=>{time+=ms;}};
}

test('contrato de configuração, preferências e ausência de dependência anterior',async()=>{
  assert.doesNotMatch(source,/last[.\s_-]?fm|audioscrobbler/i);
  const disabled=await harness({config:{listenbrainz:{enabled:false,username:''}}});
  assert.equal(disabled.api,undefined);
  assert.match(disabled.root.children[0].text,/Configurações/);
  const {api,requests}=await harness({config:{integrations:{mediaDbEnabled:false,spotifyEnabled:false}},spotify:{search(){throw Error('must not call');}}});
  assert.equal(api.getLibrary().length,0);
  await api.getScrobbles(end-100,end);
  assert.equal(requests[0].headers.Authorization,undefined);
});
test('normaliza metadados, importações, duração e músicas sem álbum ou MBID',async()=>{
  const {api}=await harness();
  const item=raw(end,'Song',{release_name:'',additional_info:{duration:123,original_submission_client:'importer'},
    mbid_mapping:{recording_mbid:recordingId,release_mbid:releaseId,release_group_mbid:groupId,artist_mbids:[artistId],
      caa_release_mbid:releaseId,caa_id:123}});
  const track=api.parseTrack(item);
  assert.equal(track.album,'');
  assert.equal(track.durationMs,123000);
  assert.equal(track.recordingMbid,recordingId);
  assert.match(track.image,/123-500.jpg$/);
  assert.equal(api.buildCounts([track]).albums.length,0);
  assert.equal(api.parseTrack(raw(end)).source,'listenbrainz');
  assert.equal(api.parseTrack({listened_at:end}),null);
});
test('paginação sobreposta de milhares, limites inclusivos e repetições legítimas',async()=>{
  const records=Array.from({length:2504},(_,i)=>raw(end-i,'Song'));
  records.splice(1000,0,raw(end-999,'Other at boundary'));
  const {api,requests}=await harness({request:async opts=>{
    const url=new URL(opts.url);const max=Number(url.searchParams.get('max_ts'));
    return {status:200,json:{payload:{listens:records.filter(item=>item.listened_at<max).slice(0,1000)}}};
  }});
  const result=await api.getScrobbles(end-2500,end);
  assert.equal(result.complete,true);
  assert.equal(result.tracks.length,2502);
  assert.equal(result.tracks[0].uts,end-2500);
  assert.equal(result.tracks.at(-1).uts,end);
  assert.equal(requests.length,3);
  assert.ok(requests.every(req=>new URL(req.url).searchParams.get('count')==='1000'));
});
test('vazio, 429, 5xx, HTML e coleta interrompida são distinguíveis',async()=>{
  let h=await harness();
  assert.equal((await h.api.getScrobbles(end-10,end)).tracks.length,0);
  h=await harness({request:async(opts,n)=>n===1?{status:429,headers:{'x-ratelimit-reset-in':'2'}}:
    {status:200,json:{payload:{listens:[]}}}});
  assert.equal((await h.api.getScrobbles(end-10,end)).complete,true);
  assert.equal(h.requests.length,2);
  h=await harness({request:async()=>({status:503})});
  await assert.rejects(h.api.getScrobbles(end-10,end),/HTTP 503/);
  h=await harness({request:async()=>({status:200,text:'<!DOCTYPE html>',get json(){throw Error('invalid');}})});
  await assert.rejects(h.api.getScrobbles(end-10,end),/inválida/);
  h=await harness({request:async(opts,n)=>n===1?{status:200,json:{payload:{listens:Array.from({length:1000},(_,i)=>raw(end-i))}}}:{status:500}});
  const partial=await h.api.getScrobbles(end-5000,end);
  assert.equal(partial.complete,false);
  assert.match(partial.warning,/incompletos/);
  assert.equal(h.api.historyMemory.size,0);
});
test('limite de páginas e excesso de listens no mesmo segundo informam truncamento',async()=>{
  const {api}=await harness({listens:Array.from({length:1000},(_,i)=>raw(end,'Song '+i))});
  const result=await api.getScrobbles(end-10,end);
  assert.equal(result.complete,false);
  assert.match(result.warning,/mesmo segundo/);
  const next=await harness({listens:Array.from({length:1000},(_,i)=>raw(end-i))});
  next.api.CFG.maxPages=1;
  const limited=await next.api.getScrobbles(end-3000,end);
  assert.equal(limited.complete,false);
  assert.equal(next.api.historyMemory.size,0);
});
test('cache completo expira, atualiza overlap e permite revalidação manual',async()=>{
  let records=[raw(end-20,'Old'),raw(end-10,'Recent')];
  const h=await harness({request:async opts=>{
    const max=Number(new URL(opts.url).searchParams.get('max_ts'));
    return {status:200,json:{payload:{listens:records.filter(item=>item.listened_at<max)}}};
  }});
  await h.api.getScrobbles(end-100,end);
  await h.api.getScrobbles(end-100,end);
  assert.equal(h.requests.length,1);
  records=[raw(end-20,'Imported correction')];
  const update=await h.api.getScrobbles(end-100,end+1);
  assert.equal(update.tracks.length,1);
  assert.equal(update.tracks[0].name,'Imported correction');
  await h.api.getScrobbles(end-100,end+1,{force:true});
  assert.equal(h.requests.length,3);
  h.tick(301000);
  await h.api.getScrobbles(end-100,end+1);
  assert.equal(h.requests.length,4);
});
test('usuários e caches inválidos permanecem isolados, Topster mantém preferências',async()=>{
  const storage=new Map([['relatorio-musical-v30:topster',JSON.stringify({size:7,theme:'light'})],
    ['relatorio-musical-genres-v40:fixture-user:true','invalid-json']]);
  const h=await harness({storage});
  assert.equal(Object.keys(h.api.loadCache('broken')).length,0);
  await h.api.getScrobbles(end-10,end);
  const cached=[...h.api.historyMemory.values()][0];
  cached.user='other-user';
  await h.api.getScrobbles(end-10,end);
  assert.equal(h.requests.length,2);
  assert.equal(h.storage.get('relatorio-musical-v30:topster'),JSON.stringify({size:7,theme:'light'}));
});
test('sessões de deluxe e release IDs distintos não misturam tracklists; convidados compartilham release',async()=>{
  const {api}=await harness();
  const parse=(name,time,release,album='Album',artist='Band')=>api.parseTrack(raw(time,name,{
    artist_name:artist,release_name:album,additional_info:{release_mbid:release}}));
  const tracks=[parse('one',end-100,releaseId),parse('two',end-80,releaseId,'Album','Band feat. Guest'),
    parse('three',end-60,recordingId,'Album (Deluxe)'),parse('four',end-40,recordingId,'Album (Deluxe)')];
  const sessions=api.groupSessions(tracks);
  assert.equal(sessions.length,2);
  const releases=api.analyzeReleases(tracks,sessions);
  assert.equal(releases.length,2);
  const entity={title:'Album',media:[{position:1,'track-count':2,tracks:[{title:'one'},{title:'two'}]},
    {position:2,'track-count':1,tracks:[{title:'bonus'}]}]};
  const meta=api.metadataFromRelease(entity,releases[0]);
  assert.equal(meta.tracks.length,3);
  api.applyReleaseCoverage(releases[0],meta);
  assert.equal(releases[0].completeSessions,0);
  assert.equal(api.metadataFromRelease(entity,releases[1]),null);
  const full=api.metadataFromRelease({title:'Album',media:[{tracks:[{title:'one'},{title:'two'}]}]},releases[0]);
  api.applyReleaseCoverage(releases[0],full);
  assert.equal(releases[0].completeSessions,1);
});
test('duração híbrida consulta uma vez por faixa e conserva prioridade dos metadados',async()=>{
  let calls=0;
  const service={version:'1.3.0',resolveListen(){},lookupRecording:async()=>{calls++;return {length:240000};}};
  const {api}=await harness({service});
  const tracks=Array.from({length:4},(_,i)=>api.parseTrack(raw(end-i,'Song',{additional_info:{recording_mbid:recordingId}})));
  await api.enrichDurations(tracks);
  assert.equal(calls,1);
  assert.equal(api.listeningTime(tracks).estimated,960);
  tracks.push(api.parseTrack(raw(end-10,'Other',{additional_info:{duration_ms:120000}})));
  tracks.push(api.parseTrack(raw(end-20,'Unknown')));
  const result=api.listeningTime(tracks);
  assert.equal(result.known,5);
  assert.equal(result.unknown,1);
  assert.equal(result.estimated,1260);
});
test('gêneros proporcionais conservam o total e identificam dados ausentes',async()=>{
  const service={version:'1.3.0',resolveListen(){},lookupArtist:async()=>({name:'Band',genres:[{name:'rock',count:3},{name:'jazz',count:2}]}),
    searchArtists:async()=>[]};
  const {api}=await harness({service});
  const tracks=[api.parseTrack(raw(end,'Song',{additional_info:{artist_mbids:[artistId]}}))];
  const result=await api.loadGenres([['Band',10],['Unknown',5]],tracks);
  assert.equal(result.reduce((sum,[,count])=>sum+count,0),15);
  assert.equal(result.find(([genre])=>genre==='Rock / Metal')[1],5);
  assert.equal(result.find(([genre])=>genre==='Sem gênero identificado')[1],5);
});
test('provedores opcionais falham sem impedir estatísticas e capas locais têm prioridade',async()=>{
  const {api,requests}=await harness({config:{integrations:{spotifyEnabled:false,mediaDbEnabled:false}},
    request:async()=>({status:503}),spotify:{search(){throw Error('disabled');}}});
  const track=api.parseTrack(raw(end));
  assert.equal(api.buildCounts([track]).tracks[0].count,1);
  const cover=await api.resolveReportCover({key:'album',artist:'Band',album:'Album'},
    [{artists:['Band'],album:'Album',image:'https://covers.example/local.jpg'}]);
  assert.equal(cover,'https://covers.example/local.jpg');
  assert.equal(requests.length,0);
  assert.equal(await api.resolveReportCover({key:'missing',artist:'Band',album:'Missing'}),'');
});
test('Wrapped e Topster usam o snapshot, fonte nova, e canvas mobile conserva limites',async()=>{
  const {api}=await harness({mobile:true});
  const tracks=[api.parseTrack(raw(end)),api.parseTrack(raw(end-10,'Other'))];
  const counts=api.buildCounts(tracks),sessions=api.groupSessions(tracks);
  const data={scrobbles:tracks,collection:{complete:false},bounds:{from:end-86400,to:end},period:'custom',
    releases:api.analyzeReleases(tracks,sessions),artists:counts.artists,tracks:counts.tracks,albums:counts.albums,
    genres:[['Sem gênero identificado',2]],listening:api.listeningTime(tracks),catalog:{heard:0,rate:'0%'},evolution:[]};
  const model=api.buildWrappedModel(data);
  assert.equal(model.total,2);
  assert.equal(model.bounds,data.bounds);
  const items=api.buildTopsterItems(data,'albums');
  const canvas=api.renderTopsterCanvas(items,[null],api.TOPSTER_DEFAULTS,
    {range:'Fixture',complete:false,coverage:0});
  assert.ok(canvas.width*canvas.height<=3500000);
  assert.ok(canvas.drawing.some(text=>String(text).includes('DADOS INCOMPLETOS')));
  assert.ok(canvas.drawing.some(text=>String(text).includes('ListenBrainz')));
});
test('build renderiza estatísticas antes do enriquecimento e ignora respostas de períodos antigos',async()=>{
  let resolve;
  const blocker=new Promise(done=>{resolve=done;});
  const service={version:'1.3.0',lookupRecording:async()=>({}),resolveListen:()=>blocker,
    searchArtists:async()=>[]};
  const h=await harness({listens:[raw(end)],service});
  await h.api.build(h.root);
  assert.ok(h.root.children.some(element=>element.cls==='hero'));
  const before=h.root.children;
  const build=h.api.build(h.root,{force:true});
  await build;
  resolve({release:{match:'ambiguous'}});
  await new Promise(done=>setImmediate(done));
  assert.notEqual(h.root.children,before);
});

test('IndexedDB preserva snapshots completos entre reaberturas e limita o número de períodos',async()=>{
  const values=new Map();
  const db={createObjectStore(){},close(){},transaction(){
    const tx={objectStore:()=>({
      getAll(){
        const request={};
        queueMicrotask(()=>{request.result=structuredClone([...values.values()]);request.onsuccess();});
        return request;
      },
      put(value){values.set(value.key,structuredClone(value));queueMicrotask(()=>tx.oncomplete?.());},
      delete(key){values.delete(key);queueMicrotask(()=>tx.oncomplete?.());}
    })};
    return tx;
  }};
  const indexedDB={open(){
    const request={result:db};
    queueMicrotask(()=>{request.onupgradeneeded?.();request.onsuccess();});
    return request;
  }};
  let h=await harness({indexedDB,listens:[raw(end)]});
  await h.api.getScrobbles(end-10,end);
  assert.equal(values.size,1);
  h=await harness({indexedDB});
  assert.equal((await h.api.getScrobbles(end-10,end)).tracks.length,1);
  assert.equal(h.requests.length,0);
  for(let i=0;i<6;i++)await h.api.getScrobbles(end-100-i,end);
  assert.equal(values.size,4);
});
test('exportações mantêm geração de Blob PNG, cópia e todos os blocos Wrapped',async()=>{
  const {api,context}=await harness();
  const track=api.parseTrack(raw(end));
  const counts=api.buildCounts([track]);
  const data={scrobbles:[track],collection:{complete:true},bounds:{from:end-86400,to:end},
    releases:api.analyzeReleases([track],[]),artists:counts.artists,tracks:counts.tracks,albums:counts.albums,
    genres:[['Sem gênero identificado',1]],listening:api.listeningTime([track]),catalog:{heard:0,rate:'0%'},evolution:[]};
  const model=api.buildWrappedModel(data);
  const theme={hue:210,accent:'#fff',soft:'#ccc'};
  const sections=api.buildWrappedSections(model,{heroCover:null,albumCovers:[],artistPhotos:[],trackCovers:[]},theme,1400,80,1240);
  const canvas=fakeCanvas();
  for(const section of sections)section.draw(canvas.getContext('2d'),0);
  assert.ok(canvas.drawing.some(text=>String(text).includes('ListenBrainz')));
  canvas.width=1400;canvas.height=1000;
  const blob=await api.canvasToBlob(canvas);
  assert.equal(blob.type,'image/png');
  let copied=false;
  context.ClipboardItem=class{constructor(items){this.items=items;}};
  context.navigator.clipboard={write:async items=>{copied=items[0].items['image/png']===blob;}};
  await api.copyExportImage(blob);
  assert.equal(copied,true);
});
test('período personalizado cobre os dias locais e imagens inválidas não contam como sucesso',async()=>{
  const {api}=await harness();
  api.state.customFrom='2026-12-01';api.state.customTo='2026-12-02';
  const bounds=api.periodBounds('custom');
  assert.equal(new Date(bounds.from*1000).getDate(),1);
  assert.equal(new Date(bounds.to*1000).getDate(),2);
  assert.equal(api.validImage('javascript:alert(1)'),'');
  assert.equal(api.validImage('https://img/2a96cbd8b46e442fc41c2b86b821562f.png'),'');
  assert.equal(api.validImage('http://archive.org/cover.jpg'),'https://archive.org/cover.jpg');
});

test('MBID de gravação recupera álbum ausente sem inventar correspondências ambíguas',async()=>{
 const service={version:'1.3.0',lookupRecording:async()=>({}),resolveListen:async()=>({
   release:{match:'confirmed'},album:{title:'Recovered',releaseMbid:releaseId,releaseGroupMbid:groupId}
 })};
 const {api}=await harness({service});
 const track=api.parseTrack(raw(end,'Song',{release_name:'',additional_info:{recording_mbid:recordingId}}));
 assert.equal(await api.enrichMissingAlbums([track],()=>true),true);
 assert.equal(track.album,'Recovered');
 assert.equal(track.releaseMbid,releaseId);
 service.resolveListen=async()=>({release:{match:'ambiguous'},album:null});
 const unknown=api.parseTrack(raw(end,'Other',{release_name:'',additional_info:{recording_mbid:recordingId}}));
 assert.equal(await api.enrichMissingAlbums([unknown],()=>true),false);
 assert.equal(unknown.album,'');
});

test('gêneros distinguem camada ausente, versão antiga e falha HTTP',async()=>{
 let h=await harness();
 let genres=await h.api.loadGenres([['Band',10]],[]);
 assert.equal(genres.status.state,'unavailable');
 assert.equal(genres.length,0);
 h=await harness({service:{version:'1.2.1',resolveListen(){}}});
 genres=await h.api.loadGenres([['Band',10]],[]);
 assert.match(genres.status.message,/1.3.0/);
 h=await harness({service:{version:'1.3.0',resolveListen(){},searchArtists:async()=>{throw Error('HTTP 503');}}});
 genres=await h.api.loadGenres([['Band',10]],[]);
 assert.equal(genres.status.state,'partial');
 assert.match(genres.status.message,/Não foi possível/);
});
test('gêneros usam tags do lançamento quando o artista identificado não tem gêneros',async()=>{
 const service={version:'1.3.0',resolveListen(){},lookupArtist:async()=>({name:'Band',genres:[]}),
  lookupRelease:async()=>({genres:[{name:'jazz',count:2}]})};
 const {api}=await harness({service});
 const track=api.parseTrack(raw(end,'Song',{additional_info:{artist_mbids:[artistId],release_mbid:releaseId}}));
 const genres=await api.loadGenres([['Band',10]],[track]);
 assert.equal(genres.status.state,'ready');
 assert.equal(genres[0][0],'Jazz / Blues');
 assert.equal(genres[0][1],10);
});

test('foto e gêneros Spotify independem de vínculos MusicBrainz e rejeitam homônimos',async()=>{
 const sdk={search:async(query,types)=>({artists:{items:[
   {id:'artist1',name:'Band'}
 ]}}),artists:{get:async()=>({id:'artist1',name:'Band',genres:['rock'],images:[{url:'https://i.scdn.co/image/photo'}]})}};
 const {api}=await harness({spotify:sdk});
 const tracks=[api.parseTrack(raw(end))];
 const photos=await api.loadArtistImages([['Band',10]],tracks);
 assert.equal(photos.band,'https://i.scdn.co/image/photo');
 const genres=await api.loadGenres([['Band',10]],tracks);
 assert.equal(genres[0][0],'Rock / Metal');
 assert.equal(genres[0][1],10);
 const ambiguous=await harness({spotify:{search:async()=>({artists:{items:[
   {id:'one',name:'Band'},{id:'two',name:'Band'}]}}),artists:{get(){throw Error('must not guess');}}}});
 assert.equal(Object.keys(await ambiguous.api.loadArtistImages([['Band',1]],[])).length,0);
});
test('arte de faixa sem álbum e crédito colaborativo é obtida pelo Spotify',async()=>{
 const spotify={search:async()=>({tracks:{items:[{name:'Song',artists:[{name:'Band'}],
   album:{id:'album',name:'Release',images:[{url:'https://i.scdn.co/image/album'}]}}]}})};
 const {api}=await harness({spotify});
 const track=api.parseTrack(raw(end,'Song',{release_name:'',artist_name:'Band, Guest'}));
 assert.equal(await api.resolveTrackArtwork(track),'https://i.scdn.co/image/album');
});
test('imagem que falha no dispositivo usa outra URL no mesmo elemento',async()=>{
 const {api}=await harness();
 const row=new Element();
 const img=api.addImage(row,'https://covers.example/fail','cover',async()=> 'https://covers.example/valid');
 await img.onerror();
 assert.equal(img.src,'https://covers.example/valid');
 assert.equal(api.validImage('https://covers.example/fail'),'');
});
test('consulta de gêneros cobre artistas além do antigo limite de doze',async()=>{
 const service={version:'1.3.0',resolveListen(){},searchArtists:async name=>[{id:artistId,name}],
  lookupArtist:async()=>({genres:[{name:'jazz',count:1}]})};
 // Search results carry a unique name; each lookup need not repeat it for tag consumption.
 const {api}=await harness({service});
 const genres=await api.loadGenres(Array.from({length:15},(_,i)=>['Artist '+i,1]),[]);
 assert.equal(genres.find(([genre])=>genre==='Jazz / Blues')[1],15);
});

test('artistas colaboradores aparecem separados sem inflar a distribuição de gêneros',async()=>{
 const names=['Bruno Mars','Anderson .Paak','Silk Sonic'];
 const service={version:'1.3.0',resolveListen(){},
   searchArtists:async name=>[{id:artistId,name}],
   lookupArtist:async()=>({genres:[{name:'soul',count:1}]})};
 const {api}=await harness({service});
 const tracks=[api.parseTrack(raw(end,'777',{artist_name:names.join(', ')})),
   api.parseTrack(raw(end-10,'Solo',{artist_name:'Bruno Mars'}))];
 const artists=api.buildCounts(tracks).artists;
 assert.equal(artists.find(([name])=>name==='Bruno Mars')[1],2);
 assert.equal(artists.find(([name])=>name==='Anderson .Paak')[1],1);
 assert.equal(artists.find(([name])=>name==='Silk Sonic')[1],1);
 assert.equal(artists.length,3);
 const genres=await api.loadGenres(artists,tracks);
 assert.ok(Math.abs(genres.reduce((sum,[,count])=>sum+count,0)-2)<1e-9);
 const official=api.parseTrack(raw(end,'Song',{artist_name:'Tyler, The Creator',
   mbid_mapping:{artists:[{artist_credit_name:'Tyler, The Creator',artist_mbid:artistId}]}}));
 assert.equal(api.trackArtistCredits(official).length,1);
});
test('abas removidas abrem visão geral e padrões de escuta ficam num quadro',async()=>{
 const storage=new Map([['relatorio-musical-v30:tab','insights']]);
 const {api}=await harness({storage});
 assert.equal(api.state.tab,'overview');
 assert.equal(storage.get('relatorio-musical-v30:tab'),'overview');
 assert.doesNotMatch(source,/\["catalog", "Acervo"\]|\["insights", "Insights"\]/);
 const root=new Element();
 api.renderActivity(root,{scrobbles:[api.parseTrack(raw(end))]});
 assert.equal(root.children.length,1);
 const walk=node=>[node,...node.children.flatMap(walk)];
 const text=walk(root.children[0]).map(node=>node.text||'').join(' ');
 assert.match(text,/Dia com mais escutas/);
 assert.match(text,/Horário de maior atividade/);
});
test('a lista de artistas não mostra texto Spotify abaixo da fotografia',async()=>{
 const {api}=await harness();
 const root=new Element();
 api.renderArtists(root,{artists:[['Band',1]],artistImages:{band:'https://images.example/photo'},releases:[]});
 const walk=node=>[node,...node.children.flatMap(walk)];
 assert.ok(!walk(root).some(node=>node.text==='Spotify'));
});
