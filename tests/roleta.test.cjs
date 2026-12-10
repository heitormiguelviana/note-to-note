const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync('src/Roleta.md','utf8');

function section(start,end){
 const i=source.indexOf(start), j=source.indexOf(end,i);
 assert.ok(i>=0&&j>i,start);
 return source.slice(i,j);
}
function fn(name){
 const i=source.indexOf('function '+name+'('), j=source.indexOf('\n}',i);
 assert.ok(i>=0&&j>i,name);
 return source.slice(i,j+2);
}

test('estado legado da Roleta e filtros oficiais continuam aplicados antes do sorteio',()=>{
 const key=source.match(/stateKey:\s*"([^"]+)"/)?.[1];
 assert.equal(key,'roleta-albuns-v03');
 const previous={catalog:'catalogued',ratingEnabled:true,ratingMin:7,ratingMax:9,
   scrobblesEnabled:true,scrobblesOp:'gte',scrobblesValue:5,artist:'all',
   genres:['jazz'],genreMatch:'all',duration:'medium',timeEnabled:true,timeValue:1,timeUnit:'days',timeMode:'older'};
 const writes=new Map();
 const localStorage={getItem:k=>k===key?JSON.stringify(previous):null,setItem:(k,value)=>writes.set(k,JSON.parse(value))};
 const good={name:'válido',catalogued:true,albumType:'album',rating:8,scrobbles:5,durationMs:31*60000,cataloguedAt:Date.now()-1e8};
 const albums=[good,{...good,rating:2},{...good,scrobbles:4},{...good,durationMs:0},{...good,durationMs:56*60000}];
 const result=new Function('localStorage','catalogEntries','key',`
   const CFG={stateKey:key,ratingMin:1,ratingMax:10}, spotifyLibrary=[];
   const norm=value=>String(value).toLowerCase();
   ${section('const DEFAULT_STATE =','// Remove apenas os caches')}
   ${fn('durationLimit')}${fn('loadState')}${fn('saveState')}${fn('saveJSON')}${fn('validScrobbles')}
   let state=loadState();
   ${section('const catalogMode =','// ESTATÍSTICAS')}
   const results=applyFilters();
   saveState();
   return {state,results};
 `)(localStorage,albums,key);
 assert.deepEqual(result.results,[good]);
 assert.equal(result.state.ratingMin,7);
 assert.equal(result.state.scrobblesMin,5);
 assert.equal(result.state.durationMin,31);
 assert.equal(result.state.durationMax,55);
 assert.equal(Object.hasOwn(writes.get(key),'genres'),false);
 assert.equal(Object.hasOwn(writes.get(key),'duration'),false);
});

test('histórico oficial evita repetir IDs e edições e admite novo sorteio quando esgotado',()=>{
 const pick=new Function('Math','drawHistory','state',`
   const norm=value=>String(value).toLowerCase(),textValue=String;
   ${section('const EDITION_LOOSE =','function stripEdition(')}${fn('stripEdition')}
   ${source.match(/^function albumWorkKey\(.*$/m)[0]}
   ${source.match(/^function albumIds\(.*$/m)[0]}
   ${fn('pickSurprise')}${fn('pickAlbum')}
   return pickAlbum;
 `);
 const album={id:'a',name:'Álbum',artist:'A'};
 const edition={id:'b',name:'Álbum (Deluxe Edition)',artist:'A'};
 const renamed={id:'a',name:'Outro Nome',artist:'A'};
 const newAlbum={id:'c',name:'Novo',artist:'B'};
 for(const drawMode of ['random','surprise']){
  const choose=pick({...Math,random:()=>0,sqrt:Math.sqrt,floor:Math.floor},[album],{drawMode});
  assert.equal(choose([edition,renamed,newAlbum]),newAlbum);
  assert.equal(choose([edition]),edition);
  assert.equal(choose([]),null);
 }
});

test('Roleta distingue biblioteca Spotify vazia de falhas e respostas inválidas',async()=>{
 const load=new Function('spotifySavedAlbums',`
   const CFG={maxLibraryPages:2,pageSize:50};
   let spotifyLibrary=[],spotifyLoaded=false;
   const hydrateDurations=()=>{};
   ${fn('spotifyPage')}${fn('responseTotal')}
   async ${fn('loadSpotifyLibrary')}
   return {run:loadSpotifyLibrary,loaded:()=>spotifyLoaded};
 `);
 const offline=load(async()=>{throw new Error('rede indisponível');});
 await assert.rejects(offline.run(),/rede indisponível/);
 assert.equal(offline.loaded(),false);
 const malformed=load(async()=>({error:'indisponível'}));
 await assert.rejects(malformed.run(),/biblioteca inválida/);
 assert.equal(malformed.loaded(),false);
 const empty=load(async()=>({items:[],total:0,next:null}));
 assert.deepEqual(await empty.run(),[]);
 assert.equal(empty.loaded(),true);
});
