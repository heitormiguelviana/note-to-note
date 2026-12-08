const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync('src/Monitor.md','utf8');
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const extract=(start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));

const normalizeCode=extract('function safeString(value)', '// NORMALIZAÇÃO DE EDIÇÕES');
const albumCode=extract('function normalizeAlbumBase(value)', 'function releaseKey(album, artist)');
const releaseKeyCode=extract('function releaseKey(album, artist)', '// ListenBrainz normalizes');
const compatibilityCode=extract('function artistVariants(value)', 'function groupIntoSessions(tracks)');
const groupCode=extract('function groupIntoSessions(tracks)', '// CATÁLOGO MEDIADB');
const normFns=new Function(normalizeCode+albumCode+releaseKeyCode+compatibilityCode+';return {safeString,normalizeText,normalizeAlbumBase,albumKey,artistKey,releaseKey,artistsCompatible,artistsCompatibleCredits};')();
const CFG={maxSessionGapMinutes:45,minSessionTracks:2,musicRoot:'Musicas',centralPath:'Musicas/Central'};
const groupFns=new Function('CFG',...Object.keys(normFns),groupCode+';return {groupIntoSessions};')(CFG,...Object.values(normFns));

const enrichmentCode=extract('async function enrichListenBrainzTracks(tracks, diagnostics = [])', 'function artistVariants(value)');
const listen=(artist,extra={})=>({track:'Track '+artist,artist,album:'The Off-Season',timestamp:Date.now(),imageUrl:'',artistKey:normFns.artistKey(artist),albumKey:normFns.albumKey('The Off-Season'),listenId:artist,...extra});

(async()=>{
  // Release-group lookup must produce a concrete release MBID for CAA and carry it into tracks.
  const coverCalls=[];
  const service={
    resolveListen:async()=>({release:{match:'confirmed'},album:{title:'The Off-Season',releaseMbid:'release-1',releaseGroupMbid:'group-1',coverArtReleaseMbid:'release-1'}}),
    coverArt:async id=>{coverCalls.push(id);return {available:true,front:{image:'https://covers/front.jpg',thumbnails:{'500':'https://covers/500.jpg'}}};}
  };
  const enrich=await new AsyncFunction('musicBrainzService','albumKey','console',enrichmentCode+';return enrichListenBrainzTracks;')(service,normFns.albumKey,{warn(){}});
  const sourceTracks=[listen('J. Cole',{releaseGroupMbid:'group-1'}),listen('J. Cole, Bas',{releaseGroupMbid:'group-1'})];
  const enriched=await enrich(sourceTracks);
  assert.deepEqual(coverCalls,['release-1']);
  assert.ok(enriched.every(t=>t.releaseMbid==='release-1'&&t.releaseGroupMbid==='group-1'&&t.imageUrl==='https://covers/500.jpg'));

  // When ListenBrainz lacks an album title, a confirmed MusicBrainz resolution fills it.
  const missingAlbum=listen('J. Cole',{album:'',albumKey:'',releaseMbid:'release-1'});
  const metadataEnrich=await new AsyncFunction('musicBrainzService','albumKey','console',enrichmentCode+';return enrichListenBrainzTracks;')({
    resolveListen:async()=>({release:{match:'confirmed'},album:{title:'The Off-Season',releaseMbid:'release-1',releaseGroupMbid:'group-1',coverArtReleaseMbid:'release-1'}}),
    coverArt:async()=>({available:false,front:null,images:[]})
  },normFns.albumKey,{warn(){}});
  assert.equal((await metadataEnrich([missingAlbum]))[0].album,'The Off-Season');

  // API/CAA failures remain non-fatal and keep ListenBrainz metadata for the session engine.
  const unavailableEnrich=await new AsyncFunction('musicBrainzService','albumKey','console',enrichmentCode+';return enrichListenBrainzTracks;')({
    resolveListen:async()=>{throw new Error('fixture unavailable');},coverArt:async()=>{throw new Error('fixture unavailable');}
  },normFns.albumKey,{warn(){}});
  const failedDiagnostics=[];
  const fallback=await unavailableEnrich([listen('J. Cole',{releaseMbid:'release-1'})],failedDiagnostics);
  assert.equal(fallback.length,1);assert.equal(fallback[0].album,'The Off-Season');assert.equal(fallback[0].imageUrl,'');
  assert.ok(failedDiagnostics.some(x=>x.includes('Erro de rede na API MusicBrainz')));
  assert.ok(failedDiagnostics.some(x=>x.includes('Erro de rede no Cover Art Archive')));

  const noServiceDiagnostics=[];
  const noServiceEnrich=await new AsyncFunction('musicBrainzService','albumKey','console',enrichmentCode+';return enrichListenBrainzTracks;')(null,normFns.albumKey,{warn(){}});
  assert.equal((await noServiceEnrich([listen('J. Cole')],noServiceDiagnostics)).length,1);
  assert.ok(noServiceDiagnostics.some(x=>x.includes('MusicBrainz indisponível')));

  const noMbidDiagnostics=[];
  const ambiguousEnrich=await new AsyncFunction('musicBrainzService','albumKey','console',enrichmentCode+';return enrichListenBrainzTracks;')({
    resolveListen:async()=>({release:{match:'ambiguous'},album:null}),coverArt:async()=>{throw new Error('must not query without a release MBID');}
  },normFns.albumKey,{warn(){}});
  await ambiguousEnrich([listen('J. Cole')],noMbidDiagnostics);
  assert.ok(noMbidDiagnostics.some(x=>x.includes('MBID de lançamento ausente')));

  // A valid MusicBrainz result with no CAA artwork is also non-fatal.
  const noCoverEnrich=await new AsyncFunction('musicBrainzService','albumKey','console',enrichmentCode+';return enrichListenBrainzTracks;')({
    resolveListen:async()=>({release:{match:'confirmed'},album:{title:'The Off-Season',releaseMbid:'release-1',releaseGroupMbid:'group-1',coverArtReleaseMbid:'release-1'}}),
    coverArt:async()=>({available:false,front:null,images:[]})
  },normFns.albumKey,{warn(){}});
  const noCoverDiagnostics=[];
  const withoutCover=await noCoverEnrich([listen('J. Cole',{releaseGroupMbid:'group-1'})],noCoverDiagnostics);
  assert.equal(withoutCover[0].album,'The Off-Season');assert.equal(withoutCover[0].imageUrl,'');
  assert.ok(noCoverDiagnostics.some(x=>x.includes('sem capa frontal')));

  // ListenBrainz mbid_mapping can expose the canonical CAA release even when no release MBID is present.
  const mappedCoverCalls=[];
  const mappedCoverEnrich=await new AsyncFunction('musicBrainzService','albumKey','console',enrichmentCode+';return enrichListenBrainzTracks;')({
    resolveListen:async()=>{throw new Error('mapping should avoid an unnecessary lookup');},
    coverArt:async id=>{mappedCoverCalls.push(id);return {available:true,front:{image:'https://covers/mapped.jpg',thumbnails:{}}};}
  },normFns.albumKey,{warn(){}});
  const mappedCover=await mappedCoverEnrich([listen('J. Cole',{releaseGroupMbid:'group-1',coverArtReleaseMbid:'caa-release-1'})]);
  assert.deepEqual(mappedCoverCalls,['caa-release-1']);
  assert.equal(mappedCover[0].imageUrl,'https://covers/mapped.jpg');

  const invalidUrlEnrich=await new AsyncFunction('musicBrainzService','albumKey','console',enrichmentCode+';return enrichListenBrainzTracks;')({
    resolveListen:async()=>({release:{match:'confirmed'},album:{title:'The Off-Season',releaseGroupMbid:'group-1',coverArtReleaseMbid:'release-1'}}),
    coverArt:async()=>({available:true,front:{image:'javascript:alert(1)',thumbnails:{}}})
  },normFns.albumKey,{warn(){}});
  const invalidUrlDiagnostics=[];
  const invalidUrlTracks=await invalidUrlEnrich([listen('J. Cole',{releaseGroupMbid:'group-1'})],invalidUrlDiagnostics);
  assert.equal(invalidUrlTracks[0].imageUrl,'');
  assert.ok(invalidUrlDiagnostics.some(x=>x.includes('URL da capa inválida')));

  // Both stable IDs and legacy title/credit matching feed the real session grouping code.
  const sameGroup=groupFns.groupIntoSessions(enriched);
  assert.equal(sameGroup.length,1);assert.equal(sameGroup[0].tracks.length,2);
  assert.equal(sameGroup[0].imageUrl,'https://covers/500.jpg');
  const legacyTracks=[listen('J. Cole'),listen('J. Cole, Bas',{timestamp:Date.now()+60000})];
  assert.equal(groupFns.groupIntoSessions(legacyTracks).length,1);

  // Exercise the actual Dataview catalog field reader against common MediaDB/property aliases.
  const catalogCode=extract('function getCatalogTitle(page)', '// VERIFICAÇÃO DO CATÁLOGO');
  const catalogFns=new Function('dv','CFG','safeString','normalizeText','normalizeAlbumBase','albumKey','artistKey','releaseKey',
    catalogCode+';return {getCatalogEntries,getCatalogMusicBrainzIds};')(
      {pages:()=>[
        {title:'Different title',artists:['J. Cole'],musicbrainzReleaseGroupId:'group-1',file:{path:'Musicas/Existing.md',name:'Existing.md'}},
        {title:'The Off-Season - J. Cole, Bas',file:{path:'Musicas/The Off-Season - J. Cole, Bas.md',name:'The Off-Season - J. Cole, Bas.md'}},
        {title:'Old title',artist:'J. Cole',file:{path:'Musicas/ReleaseId.md',name:'ReleaseId.md',frontmatter:{musicbrainz_release_id:'release-1'}}}
      ]},CFG,normFns.safeString,normFns.normalizeText,normFns.normalizeAlbumBase,normFns.albumKey,normFns.artistKey,normFns.releaseKey);
  const catalog=catalogFns.getCatalogEntries();
  assert.equal(catalog[0].releaseGroupMbid,'group-1');
  assert.equal(catalog[1].title,'The Off-Season');
  assert.equal(catalog[1].artist,'J. Cole, Bas');
  const findCode=extract('function findCatalogedEntry(album, artist, catalog, ids = {})', '// IDENTIFICAÇÃO DE SESSÃO');
  const compatFns=new Function('albumKey','safeString','artistsCompatibleCredits',findCode+';return {findCatalogedEntry,isAlbumCataloged};')(
    normFns.albumKey,normFns.safeString,normFns.artistsCompatibleCredits);
  assert.equal(compatFns.isAlbumCataloged('The Off-Season','J. Cole, Bas',catalog,{releaseGroupMbid:'group-1'}),true);
  assert.equal(compatFns.isAlbumCataloged('Other title','Different artist',catalog,{releaseMbid:'release-1'}),true);
  assert.equal(compatFns.isAlbumCataloged('The Off-Season','J. Cole',catalog),true); // old note, no MBID

  // Catalog reconciliation and the cataloged-session view use identical MBID criteria.
  const reconcileCode=extract('function reconcileCatalog(targetState = state)', '// PROCESSAMENTO DAS SESSÕES');
  const reconcileFns=new Function('getCatalogEntries','isAlbumCataloged',reconcileCode+';return {reconcileCatalog};')(
    ()=>catalog,(album,artist,entries,ids)=>compatFns.isAlbumCataloged(album,artist,entries,ids));
  const catalogQueue={queue:[{album:'Different title',artist:'Someone else',releaseMbid:'release-1'}]};
  assert.equal(reconcileFns.reconcileCatalog(catalogQueue),1);
  assert.equal(catalogQueue.queue.length,0);
  const viewCode=extract('function buildCatalogedSessionView(sessions)', '// POLL');
  const viewFns=new Function('getCatalogEntries','findCatalogedEntry','normalizeText','CFG','makeSessionId',
    viewCode+';return {buildCatalogedSessionView};')(()=>catalog,compatFns.findCatalogedEntry,normFns.normalizeText,CFG,()=> 'catalog-session');
  const view=viewFns.buildCatalogedSessionView([
    {album:'Wrong title',artist:'Wrong artist',releaseMbid:'release-1',releaseGroupMbid:'',tracks:[{track:'A'},{track:'B'}],firstTimestamp:1,lastTimestamp:2},
    {album:'Wrong title',artist:'Wrong artist',releaseMbid:'',releaseGroupMbid:'group-1',tracks:[{track:'C'},{track:'D'}],firstTimestamp:3,lastTimestamp:4}
  ]);
  assert.equal(view.length,2);
  assert.equal(view[0].notePath,'Musicas/Existing.md');
  assert.match(src,/findCatalogedEntry\(\s*session\.album,\s*session\.artist,\s*catalog,\s*\{releaseMbid:session\.releaseMbid,releaseGroupMbid:session\.releaseGroupMbid\}\s*\)/);

  // Processing sees the same catalog result and does not enqueue an existing release.
  const queueCode=extract('function queueContainsAlbum(album, artist, targetState = state, ids = {})', '// SESSÕES DE ÁLBUNS CATALOGADOS');
  const catalogState={queue:[],processedSessions:[],ignoredSessions:[]};
  const processFns=new Function('state','CFG','albumKey','artistsCompatibleCredits','normalizeText','getCatalogEntries','isAlbumCataloged','makeSessionId','Date',queueCode+';return {processSessions,queueContainsAlbum};')(
    catalogState,{minSessionTracks:2},normFns.albumKey,normFns.artistsCompatibleCredits,normFns.normalizeText,()=>catalog,(a,b,c,ids)=>compatFns.isAlbumCataloged(a,b,c,ids),session=>'session-1',Date);
  const session={artist:'J. Cole, Bas',album:'The Off-Season',artistKey:'j cole bas',albumKey:'the off season',releaseMbid:'',releaseGroupMbid:'group-1',tracks:[{track:'A'},{track:'B'}]};
  processFns.processSessions([session],catalogState);
  assert.equal(catalogState.queue.length,0);
  assert.deepEqual(catalogState.processedSessions,['session-1']);

  const queueSource=extract('function queueContainsAlbum(album, artist, targetState = state, ids = {})', '// SESSÕES DE ÁLBUNS CATALOGADOS');
  const emptyCatalogState={queue:[],processedSessions:[],ignoredSessions:[]};
  const emptyCatalogFns=new Function('state','CFG','albumKey','artistsCompatibleCredits','normalizeText','getCatalogEntries','isAlbumCataloged','makeSessionId','Date',queueSource+';return {processSessions};')(
    emptyCatalogState,{minSessionTracks:2},normFns.albumKey,normFns.artistsCompatibleCredits,normFns.normalizeText,()=>[],()=>false,()=> 'covered-session',Date);
  emptyCatalogFns.processSessions(sameGroup,emptyCatalogState);
  assert.equal(emptyCatalogState.queue[0].imageUrl,'https://covers/500.jpg');

  // A group MBID also prevents a duplicate queue row across guest-credit variants.
  const queueState={queue:[{album:'The Off-Season',artist:'J. Cole',releaseGroupMbid:'group-1'}]};
  assert.equal(processFns.queueContainsAlbum('The Off-Season','J. Cole, Bas',queueState,{releaseGroupMbid:'group-1'}),true);

  // The monitor initializes the shared API from the release manager's storage key and rejects stale globals.
  assert.match(src,/MUSICBRAINZ_REQUIRED_VERSION = "1\.2\.0"/);
  assert.match(src,/existing\?\.version === MUSICBRAINZ_REQUIRED_VERSION/);
  assert.match(src,/new Function\("requestUrl", helperSource\)\(http\)/);
  assert.match(src,/typeof musicBrainzService\?\.resolveListen !== "function"/);
  // Execute the real loader with a stale global to prove the released source replaces it before use.
  const loaderCode=extract('// Optional shared enrichment:', '// ESTADO');
  const vm=require('node:vm');
  const loaderCtx={localStorage:{getItem:key=>key==='ntn-musicbrainz-source-v1'?fs.readFileSync('src/MusicBrainz.js','utf8'):null},
    globalThis:null,requestUrl:()=>{},window:{},console:{warn(){}}};
  loaderCtx.globalThis=loaderCtx;
  loaderCtx.NoteToNoteMusicBrainz={version:'0.0.1',resolveListen(){},coverArt(){}};
  vm.createContext(loaderCtx);
  vm.runInContext('let musicBrainzService=null;const MUSICBRAINZ_SOURCE_KEY="ntn-musicbrainz-source-v1";const MUSICBRAINZ_REQUIRED_VERSION="1.2.0";'+loaderCode+';globalThis.__resolved=musicBrainzService;',loaderCtx);
  assert.equal(loaderCtx.__resolved.version,'1.2.0');
  assert.equal(typeof loaderCtx.__resolved.resolveListen,'function');
  console.log('Monitor MusicBrainz integration scenarios: ok');
})().catch(error=>{console.error(error);process.exitCode=1;});
