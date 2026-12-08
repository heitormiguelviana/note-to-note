const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('src/MusicBrainz.js','utf8');
const store=new Map(); let calls=[]; let callTimes=[]; let fakeNow=10000;
const localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,String(v))};
const ctx={localStorage,URL,Date:{now:()=>fakeNow},setTimeout:(fn,ms)=>{fakeNow+=ms;fn();return 0;},requestUrl:async o=>{
 calls.push(o); callTimes.push(fakeNow); const u=new URL(o.url); let json={};
 if(u.hostname==='coverartarchive.org') json={images:[{front:true,approved:true,image:'https://img/front.jpg',thumbnails:{large:'https://img/large.jpg'}}]};
 else if(u.pathname.endsWith('/release')) json={releases:[{id:'11111111-1111-1111-1111-111111111111',title:'The Off-Season','artist-credit':[{name:'J. Cole'},{name:'Bas'}]}]};
 else if(u.pathname.endsWith('/release-group')) json={'release-groups':[{id:'22222222-2222-2222-2222-222222222222',title:'The Off-Season','artist-credit':[{name:'J. Cole'}]}]};
 else if(u.pathname.endsWith('/recording')) json={recordings:[{id:'33333333-3333-3333-3333-333333333333',title:'Song','artist-credit':[{name:'J. Cole'}]}]};
 else if(u.pathname.endsWith('/artist')) json={artists:[{id:'44444444-4444-4444-4444-444444444444',name:'J. Cole'}]};
 else if(u.pathname.includes('/release/111')) json={id:'11111111-1111-1111-1111-111111111111',title:'The Off-Season','artist-credit':[{name:'J. Cole'},{name:'Bas'}],'release-group':{id:'22222222-2222-2222-2222-222222222222',title:'The Off-Season'}};
 else if(u.pathname.includes('/release-group/222')) json={id:'22222222-2222-2222-2222-222222222222','primary-type':'Album',title:'The Off-Season','artist-credit':[{name:'J. Cole'}]};
 else if(u.pathname.includes('/recording/333')) json={id:'33333333-3333-3333-3333-333333333333',title:'Song'};
 else if(u.pathname.includes('/artist/444')) json={id:'44444444-4444-4444-4444-444444444444',name:'J. Cole'};
 return {status:200,json};
}};
vm.createContext(ctx); vm.runInContext(source,ctx);
(async()=>{
 const mb=ctx.NoteToNoteMusicBrainz;
 assert.equal(typeof mb.searchArtists,'function');
 await mb.searchArtists('J. Cole'); assert.match(calls[0].headers['User-Agent'],/NoteToNote/);
 const rel=await mb.searchReleases('The Off-Season','J. Cole'); assert.equal(rel.length,1);
 const match=mb.matchRelease(rel,'The Off-Season',['J. Cole','Bas']);assert.equal(match.match,'confirmed');
 assert.equal(mb.matchRelease([...rel,{...rel[0],id:'55555555-5555-5555-5555-555555555555'}],'The Off-Season','J. Cole').match,'ambiguous');
 assert.deepEqual(Array.from(mb.artistCredits({'artist-credit':[{name:'J. Cole'},{name:'Bas'}]})),['J. Cole','Bas']);
 const group=mb.identifyAlbum({'id':'22222222-2222-2222-2222-222222222222','primary-type':'Album',title:'The Off-Season'});
 assert.equal(group.releaseMbid,'');assert.equal(group.releaseGroupMbid,'22222222-2222-2222-2222-222222222222');
 const art=await mb.coverArt('11111111-1111-1111-1111-111111111111'); assert.equal(art.front.thumbnails.large,'https://img/large.jpg');
 const before=calls.length; await mb.searchArtists('J. Cole'); assert.equal(calls.length,before);
 await mb.lookupArtist('44444444-4444-4444-4444-444444444444');
 assert.ok(store.has('ntn-musicbrainz-cache-v1'));
 assert.ok(callTimes.slice(1).every((t,i)=>t-callTimes[i]>=1000), 'requests are throttled to one per second');
 vm.runInContext(source,ctx); await ctx.NoteToNoteMusicBrainz.searchArtists('J. Cole'); assert.equal(calls.length,before+1, 'persistent localStorage cache survives helper reload');
 const manifest=JSON.parse(fs.readFileSync('manifest.json','utf8'));
 const asset=manifest.sharedAssets.find(x=>x.id==='musicbrainz');
 assert.ok(asset);assert.equal(asset.source,'MusicBrainz.js');assert.equal(asset.storageKey,'ntn-musicbrainz-source-v1');
 assert.equal(asset.sha256,require('node:crypto').createHash('sha256').update(source).digest('hex'));
 assert.equal(asset.version,mb.version);
 const config=fs.readFileSync('src/Configuracoes.md','utf8');
 assert.doesNotMatch(config,/NoteToNote-MusicBrainz\.js|Instalar \/ atualizar camada MusicBrainz|musicBrainzServiceB64/);
 assert.match(config,/localStorage\.setItem\(shared\.storageKey,content\)/);
 const monitor=fs.readFileSync('src/Monitor.md','utf8');
 assert.match(monitor,/localStorage\.getItem\(MUSICBRAINZ_SOURCE_KEY\)/);
 assert.doesNotMatch(monitor,/NoteToNote-MusicBrainz\.js/);
 const callsBeforeKnownRelease=calls.length;
 const resolved=await ctx.NoteToNoteMusicBrainz.resolveListen({
   recordingMbid:'bad-recording-mbid',releaseMbid:'11111111-1111-1111-1111-111111111111'
 });
 assert.equal(resolved.album.releaseGroupMbid,'22222222-2222-2222-2222-222222222222');
 assert.ok(calls.slice(callsBeforeKnownRelease).every(item=>!item.url.includes('/recording/')));
 assert.equal(mb.matchRelease([{...rel[0],'artist-credit':[{name:'Other'},{name:'J. Cole'}]}],'The Off-Season','J. Cole').match,'probable');
 const groupArt=await mb.coverArt('22222222-2222-2222-2222-222222222222','release-group');
 assert.equal(groupArt.available,true);
 assert.ok(calls.some(item=>item.url.includes('/release-group/222')));
 assert.equal(mb.identifyAlbum({id:'group','primary-type':'Album',releases:[{id:'an-arbitrary-release'}]}).coverArtReleaseMbid,'');

 // API outages do not create definitive cache entries; a missing CAA image is a normal result.
 let failingNow=50000; let coverAppeared=false; const failingStore=new Map(); const failures=[];
 const failingCtx={localStorage:{getItem:k=>failingStore.get(k)||null,setItem:(k,v)=>failingStore.set(k,String(v))},URL,
   Date:{now:()=>failingNow},setTimeout:(fn,ms)=>{failingNow+=ms;fn();return 0;},
   requestUrl:async({url})=>{failures.push(url);if(url.includes('77777777-7777-7777-7777-777777777777'))return {status:200,json:{images:[{front:false,approved:true,image:'https://img/back.jpg'}]}};if(url.includes('coverartarchive.org')&&coverAppeared)return {status:200,json:{images:[{front:true,thumbnails:{'250':'https://img/new.jpg'}}]}};
     return url.includes('coverartarchive.org')?{status:404,json:{}}:{status:503,json:{error:'unavailable'}};}};
 vm.createContext(failingCtx);vm.runInContext(source,failingCtx);
 await assert.rejects(failingCtx.NoteToNoteMusicBrainz.searchArtists('Unavailable'),/HTTP 503/);
 assert.equal(failingStore.has('ntn-musicbrainz-cache-v1'),false);
 const missingArt=await failingCtx.NoteToNoteMusicBrainz.coverArt('66666666-6666-6666-6666-666666666666');
 assert.equal(missingArt.available,false);
 assert.ok(failingStore.has('ntn-musicbrainz-cache-v1'), 'CAA 404 is cached as an unavailable cover, not as API metadata');
 const backOnly=await failingCtx.NoteToNoteMusicBrainz.coverArt('77777777-7777-7777-7777-777777777777');
 assert.equal(backOnly.available,false);
 const missingId='66666666-6666-6666-6666-666666666666';
 const requestsBeforeRetry=failures.length;
 coverAppeared=true;
 assert.equal((await failingCtx.NoteToNoteMusicBrainz.coverArt(missingId)).available,false);
 assert.equal(failures.length,requestsBeforeRetry);
 failingNow+=16*60*1000;
 assert.equal((await failingCtx.NoteToNoteMusicBrainz.coverArt(missingId)).front.thumbnails['250'],'https://img/new.jpg');
 await assert.rejects(failingCtx.NoteToNoteMusicBrainz.coverArt('not-an-mbid'),/MBID de lançamento inválido/);
 console.log('shared MusicBrainz layer scenarios: ok');
})().catch(error=>{console.error(error);process.exitCode=1;});
