const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync('src/Monitor.md','utf8');
const code=src.slice(src.indexOf('const MBID_PATTERN'),src.indexOf('function artistVariants(value)'));
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
async function harness({cursor=null,prior=[],request,token=""}={}){
 const CFG={listenBrainzUser:'fixture-user',listenBrainzToken:token,pageSize:1000,bootstrapLookbackHours:72,requestDelayMs:0,rateLimitRetries:0,listenBrainzUserAgent:'NoteToNote test'};
 let lastListenBrainzRequestAt=0;
 const state={diagnostics:{lastApiMessage:''}};
 const safeString=v=>v==null?'':String(v).trim();
 const normalizeText=v=>safeString(v).toLowerCase().replace(/\s+/g,' ').trim();
 const artistKey=normalizeText,albumKey=normalizeText,sleep=async()=>{};
 const fn=new AsyncFunction('CFG','state','safeString','normalizeText','artistKey','albumKey','sleep','getObsidianRequest','URL','Date',code+'; return {normalizeListen,listenBrainzRequest,fetchRecentTracks};');
 return fn(CFG,state,safeString,normalizeText,artistKey,albumKey,sleep,()=>request,URL,Date);
}
const listen=(t,track='T',artist='A',album='R',id)=>({listened_at:t,listen_id:id,track_metadata:{track_name:track,artist_name:artist,release_name:album,additional_info:{recording_mbid:'mbid'}}});
(async()=>{
 const h=await harness({});
 const n=h.normalizeListen(listen(100,'Song','Band','Album'));
 assert.equal(n.timestamp,100000);assert.equal(n.track,'Song');assert.equal(n.album,'Album');
 const mapped=listen(100,'Song','Band','Album');mapped.track_metadata.additional_info={mbid_mapping:{recording_mbid:'recording-1',release_group_mbid:'group-1',caa_release_mbid:'caa-release-1'}};
 const mappedTrack=h.normalizeListen(mapped);assert.equal(mappedTrack.releaseGroupMbid,'group-1');assert.equal(mappedTrack.coverArtReleaseMbid,'caa-release-1');
 const mappedServer=listen(100,'Song','Band','Album');
 mappedServer.track_metadata.additional_info={};
 const beforeMapping=h.normalizeListen(mappedServer).listenId;
 mappedServer.track_metadata.mbid_mapping={
  release_mbid:'11111111-1111-1111-1111-111111111111',
  release_group_mbid:'22222222-2222-2222-2222-222222222222',
  recording_mbid:'33333333-3333-3333-3333-333333333333',
  caa_release_mbid:'44444444-4444-4444-4444-444444444444',caa_id:32916450708
 };
 const serverTrack=h.normalizeListen(mappedServer);
 assert.equal(serverTrack.listenId,beforeMapping);
 assert.equal(serverTrack.releaseMbid,'11111111-1111-1111-1111-111111111111');
 assert.equal(serverTrack.coverArtUrl,'https://coverartarchive.org/release/44444444-4444-4444-4444-444444444444/32916450708-250.jpg');
 const incomplete=listen(100,'Song','Band','');delete incomplete.track_metadata.additional_info.recording_mbid;assert.equal(h.normalizeListen(incomplete),null);
 const oldNow=Date.now;Date.now=()=>2000000000000;
 try {
  let calls=[];
  const fetcher=await harness({request:async o=>{calls.push(o);let u=new URL(o.url),max=Number(u.searchParams.get('max_ts'));let base=Math.floor(Date.now()/1000);let ls=max>base-500?Array.from({length:1000},(_,i)=>listen(base-10-i,'T'+i,'A','R','id'+i)): [listen(base-1100,'Repeat','A','R','distinct')];return {status:200,json:{payload:{listens:ls}}};}});
  const data=await fetcher.fetchRecentTracks(null);
  assert.ok(calls.every(c=>c.headers['User-Agent']&&c.headers.Authorization===undefined));
  assert.ok(calls.every(c=>new URL(c.url).searchParams.get('count')==='1000'&&new URL(c.url).searchParams.has('max_ts')&&!new URL(c.url).searchParams.has('min_ts')));
  assert.ok(calls.length>=2);assert.ok(data.maxListenedAt>0);assert.ok(data.tracks.every(x=>x.timestamp===Number(x.timestamp)));
  const auth=await harness({token:'secret-token',request:async o=>{assert.equal(o.headers.Authorization,'Token secret-token');return {status:200,json:{payload:{listens:[]}}};}});
  await auth.fetchRecentTracks(null);
  const sec=Math.floor(Date.now()/1000);
  const single=await harness({request:async()=>({status:200,json:{payload:{listens:[listen(sec,'x','y','z'),listen(sec,'x','y','z')]}}})});
  assert.equal((await single.fetchRecentTracks(null)).tracks.length,1);
  const repeats=await harness({request:async()=>({status:200,json:{payload:{listens:[listen(sec,'x','y','z','play-1'),listen(sec+1,'x','y','z','play-2')]}}})});
  assert.equal((await repeats.fetchRecentTracks(null)).tracks.length,2);
  const html=await harness({request:async()=>({status:200,text:'<!DOCTYPE html>',get json(){throw new SyntaxError("Unexpected token <");}})});
  await assert.rejects(html.fetchRecentTracks(null),error=>{
    assert.match(error.message,/ListenBrainz enviou uma resposta inválida em vez de JSON/);
    assert.match(error.responseDiagnostic,/HTTP 200.*Content-Type: não informado.*Corpo: HTML/);
    assert.doesNotMatch(error.message,/DOCTYPE/);
    return true;
  });
  const typedHtml=await harness({token:'secret-token',request:async()=>({
    status:502,headers:{'Content-Type':'text/html; charset=utf-8','Set-Cookie':'private-cookie'},
    text:'<!DOCTYPE html><body>secret-token fixture-user</body>'
  })});
  await assert.rejects(typedHtml.fetchRecentTracks(null),error=>{
    assert.match(error.responseDiagnostic,/HTTP 502.*Content-Type: text\/html.*Corpo: HTML/);
    assert.doesNotMatch(error.message,/secret-token|fixture-user|private-cookie|DOCTYPE/);
    return true;
  });
  const empty=await harness({request:async()=>({status:200,text:'',headers:new Map([['content-type','application/json']])})});
  await assert.rejects(empty.fetchRecentTracks(null),/Content-Type: application\/json.*Corpo: vazio/);
  const network=await harness({request:async()=>{throw Error('private transport detail');}});
  await assert.rejects(network.fetchRecentTracks(null),/Sem resposta HTTP acessível ao Monitor/);
  for(const status of [401,404,429,500]) { const bad=await harness({request:async()=>({status,json:{}})}); await assert.rejects(bad.fetchRecentTracks(null),new RegExp('HTTP '+status)); }
 } finally {Date.now=oldNow;}
 assert.match(src,/config\.listenbrainz\?\.enabled === true/);
 assert.match(src,/fetchRecentTracks\(state\.listenBrainzCursorTs/);
 assert.match(src,/const work = structuredClone\(state\)/);
 assert.match(src,/processSessions\(sessions, work, catalog\)/);
 assert.match(src,/saveState\(work\)/);
 assert.doesNotMatch(src,/lastfm|Last\.fm/i);
 assert.match(src,/stateKey: "central-scrobble-monitor-v126-stable"/);
 assert.match(src,/controllerKey: "__centralScrobbleMonitorV126Stable"/);
 console.log('monitor ListenBrainz scenarios: ok');
})().catch(e=>{console.error(e);process.exitCode=1;});
