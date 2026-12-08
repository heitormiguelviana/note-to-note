const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');

const src = fs.readFileSync('src/Monitor.md', 'utf8');
const helperSource = fs.readFileSync('src/MusicBrainz.js', 'utf8');
const AsyncFunction = Object.getPrototypeOf(async function() {}).constructor;
const stateKey = 'central-scrobble-monitor-v126-stable';
const release = '11111111-1111-1111-1111-111111111111';
const group = '22222222-2222-2222-2222-222222222222';
const deluxe = '33333333-3333-3333-3333-333333333333';
const otherGroup = '44444444-4444-4444-4444-444444444444';
const minute = 60_000;
const start = Date.UTC(2026, 11, 8, 10);
const notePath = 'Musicas/The Off-Season - J. Cole.md';
const cover = 'https://archive.org/cover-500.jpg';

function fixture() {
  return {now:start, pages:[], listens:[], coverStatus:404, calls:[], storage:new Map()};
}

function listen(id, offset, {artist='J. Cole', title='The Off-Season', mapping={}, info={}}={}) {
  return {
    listen_id:id, listened_at:(start + offset) / 1000,
    track_metadata:{track_name:id, artist_name:artist, release_name:title, additional_info:info, mbid_mapping:mapping}
  };
}

function mediaDBNote(fields = {}) {
  return {
    type:'musicRelease', title:'The Off-Season', artists:['J. Cole'],
    dataSource:'MusicBrainz API', id:group, image:'https://covers.example/catalog.jpg',
    file:{path:notePath, name:'The Off-Season - J. Cole'}, ...fields
  };
}

function element(tag) {
  return {
    tag, children:[], dataset:{},
    createDiv(options) { return this.createEl('div', options); },
    createEl(tag, options) {
      const child = Object.assign(element(tag), options);
      child.remove = () => { this.children = this.children.filter(entry => entry !== child); };
      this.children.push(child);
      return child;
    }
  };
}

async function openMonitor(env, service) {
  const storage = {
    getItem:key => env.storage.get(key) ?? null,
    setItem(key, value) {
      if (env.failSave && key === stateKey) throw Error('quota');
      env.storage.set(key, value);
    }
  };
  const dv = {
    pages:() => env.pages,
    container:{},
    app:{
      metadataCache:{getFirstLinkpathDest:path => path === 'Covers/album.jpg' ? {path} : null},
      vault:{
        getResourcePath:file => 'app://vault/' + file.path,
        getAbstractFileByPath:() => ({}),
        read:async () => JSON.stringify({
          schemaVersion:1, listenbrainz:{enabled:true, username:'fixture'}, paths:{musicRoot:'Musicas', central:'Musicas/Central'}
        })
      }
    }
  };
  const requestUrl = async ({url}) => {
    const endpoint = new URL(url);
    env.calls.push(endpoint);
    if (endpoint.hostname === 'api.listenbrainz.org') {
      if (env.fetchError) return {status:500};
      return {status:200, json:{payload:{listens:endpoint.searchParams.get("count") === "30" ? (env.historicalListens || []) : env.listens}}};
    }
    if (endpoint.hostname === 'api.deezer.com') {
      if (env.deezerError) return {status:503};
      if (env.deezerHtml) return {status:200,text:'<!DOCTYPE html>',get json(){throw new SyntaxError('Unexpected token');}};
      return {status:200,json:{data:env.deezerAlbums || []}};
    }
    assert.equal(endpoint.hostname, 'coverartarchive.org');
    const status = typeof env.coverStatus === 'function' ? env.coverStatus(endpoint) : env.coverStatus;
    return {status, json:{images:[
      {front:false, approved:true, image:'https://images.example/back.jpg'},
      {front:true, approved:true, image:'http://archive.org/cover.jpg', thumbnails:{
        '500':'http://archive.org/cover-500.jpg', '250':'https://archive.org/cover-250.jpg', large:'javascript:invalid'
      }}
    ]}};
  };
  const clock = class extends Date { static now() { return env.now; } };
  const logic = src.slice(src.indexOf('\n') + 1, src.indexOf('function findMediaDBMusicReleaseCommand'));
  const render = src.slice(src.indexOf('function saveState'), src.indexOf('function render()'));
  const formatting = src.slice(src.indexOf('function formatTime'), src.indexOf('const container = dv.container;'));
  const scope = {NoteToNoteMusicBrainz:service, localStorage:storage, Date:clock, URL,
    setTimeout:callback => { env.now += 1000; callback(); }};
  const evaluateHelper = function(parameter, source) {
    return vm.runInNewContext(`(function(${parameter}){${source}})`, scope);
  };
  const run = new AsyncFunction('dv', 'localStorage', 'requestUrl', 'Date', 'globalThis', 'console', 'Function', 'window', 'setTimeout',
    logic + formatting + render + `
      CFG.requestDelayMs = 0;
      function render() {}
      return {groupCatalogedAlbums, poll, normalizeListen, groupIntoSessions, getCatalogEntries, findCatalogedEntry,
        enrichListenBrainzTracks, renderCatalogedSessions, renderCover, ignoreQueueItem, get state() { return state; }};
    `);
  return run(dv, storage, requestUrl, clock, scope, {warn(){}, error(){}}, evaluateHelper, {spotifysdk:env.spotify}, callback=>{env.now+=1000;callback();});
}

function stubService(env) {
  return {
    version:'1.2.1',
    resolveListen:async ({album}) => ({release:{match:'confirmed'}, album:{title:album || 'The Off-Season', releaseMbid:release, releaseGroupMbid:group}}),
    coverArt:async (id, kind) => {
      env.calls.push({host:'coverArt', id, kind});
      const status = typeof env.coverStatus === 'function' ? env.coverStatus(kind) : env.coverStatus;
      if (status === 503) throw Error('HTTP 503');
      if (status !== 200) return {available:false, front:null};
      return {available:true, front:{image:'http://archive.org/cover.jpg', thumbnails:{'500':'http://archive.org/cover-500.jpg', large:'javascript:bad'}}};
    }
  };
}

test('sessão atravessa consultas e reinicialização, e muda de aba sem uma nova audição', async () => {
  const env = fixture();
  let monitor = await openMonitor(env);
  env.listens = [listen('first', -2 * minute)];
  assert.equal(await monitor.poll(), true);
  assert.equal(monitor.state.queue.length, 0);
  assert.deepEqual(monitor.state.listenBrainzListenIds, ['first']);

  monitor = await openMonitor(env);
  env.listens = [listen('second', -minute), listen('first', -2 * minute)];
  assert.equal(await monitor.poll(), true);
  const [queued] = monitor.state.queue;
  assert.equal(queued.scrobbles, 2);
  assert.equal(queued.distinctTracks, 2);
  const cursor = monitor.state.listenBrainzCursorTs;

  env.pages = [mediaDBNote()];
  // Dataview updates, and ListenBrainz still returns only listens already seen.
  assert.equal(await monitor.poll(), true);
  assert.equal(monitor.state.queue.length, 0);
  assert.equal(monitor.state.catalogedSessions.length, 1);
  const [cataloged] = monitor.state.catalogedSessions;
  assert.equal(cataloged.notePath, notePath);
  assert.equal(cataloged.noteCover, env.pages[0].image);
  assert.equal(cataloged.releaseGroupMbid, group);
  for (const field of ['sessionId', 'album', 'artist', 'scrobbles', 'distinctTracks', 'firstTimestamp', 'lastTimestamp']) {
    assert.equal(cataloged[field], queued[field], field);
  }
  assert.equal(monitor.state.listenBrainzCursorTs, cursor);

  monitor = await openMonitor(env);
  const section = element('section');
  monitor.renderCatalogedSessions(section, monitor.state.catalogedSessions);
  assert.equal(section.children[0].children[0].children[0].src, env.pages[0].image);
  assert.equal(section.children[0].children[0].children[1].children.at(-1).children[0].dataset.path, notePath);
  env.listens = [];
  assert.equal(await monitor.poll(), true);
  assert.equal(monitor.state.catalogedSessions.length, 1);

  env.listens = [listen('third', 0)];
  assert.equal(await monitor.poll(), true);
  assert.equal(monitor.state.queue.length, 0);
  assert.equal(monitor.state.catalogedSessions.length, 1);
  assert.equal(monitor.state.catalogedSessions[0].scrobbles, 3);
  env.now += 73 * 60 * minute;
  env.listens = [];
  assert.equal(await monitor.poll(), true);
  assert.equal(monitor.state.catalogedSessions.length, 0);
  assert.equal(monitor.state.recentTracks.length, 0);
});

test('estado antigo transfere a fila uma vez e conserva cursor, IDs, dados da sessão e capa', async () => {
  const env = fixture();
  const item = {
    id:'legacy', sessionId:'processed-session', album:'The Off-Season', artist:'J. Cole, Bas',
    imageUrl:cover, releaseMbid:release, releaseGroupMbid:group, distinctTracks:4, scrobbles:8,
    firstTimestamp:start - 80 * 60 * minute, lastTimestamp:start - 79 * 60 * minute
  };
  const initialized = {
    version:'1.32.0', queue:[item], showCatalogedOnly:true, listenBrainzCursorTs:start - minute,
    listenBrainzListenIds:['old-1', 'old-2'], processedSessions:['processed-session'], ignoredSessions:['ignored']
  };
  env.storage.set(stateKey, JSON.stringify(initialized));
  const monitor = await openMonitor(env);
  assert.deepEqual(monitor.state.queue, [item]);
  assert.deepEqual(monitor.state.recentTracks, []);
  assert.deepEqual(monitor.state.catalogedSessions, []);
  env.pages = [mediaDBNote({image:{path:'Covers/album.jpg'}})];
  for (let i=0; i<2; i++) assert.equal(await monitor.poll(), true);

  const reloaded = await openMonitor(env);
  assert.equal(reloaded.state.queue.length, 0);
  assert.equal(reloaded.state.catalogedSessions.length, 1);
  const [record] = reloaded.state.catalogedSessions;
  for (const [key,value] of Object.entries(item)) assert.equal(record[key], value, key);
  assert.equal(record.noteCover, 'app://vault/Covers/album.jpg');
  assert.equal(record.notePath, notePath);
  for (const field of ['listenBrainzCursorTs', 'listenBrainzListenIds', 'processedSessions', 'ignoredSessions', 'showCatalogedOnly']) {
    assert.deepEqual(reloaded.state[field], initialized[field], field);
  }
});

test('capa chega em uma audição já vista, sem aumentar a contagem nem substituir uma capa válida', async () => {
  const env = fixture();
  const monitor = await openMonitor(env);
  env.listens = [listen('two', -minute), listen('one', -2 * minute)];
  await monitor.poll();
  const [old] = monitor.state.queue;
  assert.equal(old.imageUrl, '');
  const mapped = {release_mbid:release, release_group_mbid:group, caa_release_mbid:release, caa_id:123};
  env.listens[0].track_metadata.mbid_mapping = mapped;
  await monitor.poll();
  const [updated] = monitor.state.queue;
  assert.equal(updated.id, old.id);
  assert.equal(updated.imageUrl, `https://coverartarchive.org/release/${release}/123-250.jpg`);
  assert.equal(updated.releaseMbid, release);
  assert.equal(updated.scrobbles, 2);
  assert.equal(monitor.state.recentTracks.length, 2);
  env.listens[0].track_metadata.mbid_mapping = {...mapped, caa_id:456};
  await monitor.poll();
  assert.equal(monitor.state.queue[0].imageUrl, updated.imageUrl);
});

test('CAA tenta capa do grupo, distingue capa ausente e atualiza uma fila antiga sem novas audições', async () => {
  const env = fixture();
  const monitor = await openMonitor(env, stubService(env));
  const mapping = {release_mbid:release, release_group_mbid:group};
  env.listens = [listen('B', -minute, {mapping}), listen('A', -2 * minute, {mapping})];
  await monitor.poll();
  assert.equal(monitor.state.queue[0].imageUrl, '');
  assert.match(monitor.state.diagnostics.musicBrainzMessage, /sem capa frontal/);

  env.listens = [];
  env.coverStatus = kind => kind === 'release-group' ? 200 : 404;
  await monitor.poll();
  assert.equal(monitor.state.queue.length, 1);
  assert.equal(monitor.state.queue[0].imageUrl, cover);
  assert.equal(monitor.state.queue[0].releaseMbid, release);
  assert.ok(env.calls.some(call => call.kind === 'release-group' && call.id === group));

  env.pages = [mediaDBNote()];
  await monitor.poll();
  assert.equal(monitor.state.catalogedSessions[0].imageUrl, cover);
  const card = element('div');
  monitor.renderCover(card, monitor.state.catalogedSessions[0]);
  const [img] = card.children;
  assert.equal(img.src, cover);
  img.onerror();
  assert.equal(img.src, 'https://archive.org/cover.jpg');
  img.onerror();
  assert.equal(img.src, env.pages[0].image);
  img.onerror();
  assert.match(monitor.state.diagnostics.musicBrainzMessage, /inacessível neste dispositivo/);
  assert.equal(monitor.state.catalogedSessions[0].imageUrl, cover);
});

test('camada ausente, MBID ausente, URL inválida e falhas HTTP ou rede são distinguíveis', async () => {
  const env = fixture();
  const track = {album:'Album', albumKey:'album', artist:'Band', artistKey:'band'};
  const cases = [
    [null, {}, /MusicBrainz indisponível/],
    [{resolveListen:async () => ({release:{match:'ambiguous'}})}, {}, /MBID de lançamento ausente/],
    [{coverArt:async () => ({available:true, front:{image:'javascript:bad'}})}, {releaseMbid:release}, /URL da capa inválida/],
    [{coverArt:async () => { throw Error('HTTP 503'); }}, {releaseMbid:release}, /Cover Art Archive.*HTTP 503/],
    [{coverArt:async () => { throw Error('offline'); }}, {releaseMbid:release}, /Erro de rede no Cover Art Archive/]
  ];
  for (const [service, fields, message] of cases) {
    const monitor = await openMonitor(env, service && {version:'1.2.1', resolveListen(){}, coverArt(){}, ...service});
    const diagnostics = [];
    await monitor.enrichListenBrainzTracks([{...track, ...fields}], diagnostics);
    assert.match(diagnostics.join(' '), message);
  }
});

test('conflitos de MBID, créditos convidados, aliases e prioridade de edição', async () => {
  const env = fixture();
  const monitor = await openMonitor(env);
  const raw = (id, artist, releaseMbid, releaseGroupMbid, title) =>
    monitor.normalizeListen(listen(id, 0, {artist, title, mapping:{release_mbid:releaseMbid, release_group_mbid:releaseGroupMbid}}));
  assert.equal(monitor.groupIntoSessions([raw('one','J. Cole',release,group),raw('two','J. Cole, Bas',release,group)]).length, 1);
  assert.equal(monitor.groupIntoSessions([raw('one','J. Cole, Bas'),raw('two','Other, Bas')]).length, 2);
  assert.equal(monitor.groupIntoSessions([raw('one','J. Cole',release,group),raw('two','J. Cole',deluxe,group,'The Off-Season (Deluxe)')]).length, 2);
  assert.equal(monitor.groupIntoSessions([raw('one','J. Cole'),raw('two','J. Cole',undefined,undefined,'The Off-Season (Deluxe)')]).length, 2);

  env.pages = [
    mediaDBNote({dataSource:'Spotify', id:otherGroup, title:'The Off-Season - J. Cole', artists:undefined}),
    mediaDBNote({release_mbid:release}),
    mediaDBNote({title:'The Off-Season (Deluxe)', url:`https://musicbrainz.org/release/${deluxe}`, file:{path:'Musicas/Deluxe.md', name:'Deluxe'}}),
    mediaDBNote({file:{path:'Musicas/Central/Test.md', name:'Test'}})
  ];
  const catalog = monitor.getCatalogEntries();
  assert.equal(catalog.length, 3);
  assert.equal(catalog[0].title, 'The Off-Season');
  assert.equal(catalog[0].artist, 'J. Cole');
  assert.equal(catalog[0].releaseGroupMbid, '');
  assert.equal(catalog[1].releaseGroupMbid, group);
  assert.equal(monitor.findCatalogedEntry('The Off-Season', 'J. Cole', catalog, {releaseMbid:deluxe, releaseGroupMbid:group}).path, 'Musicas/Deluxe.md');
  assert.equal(monitor.findCatalogedEntry('The Off-Season', 'J. Cole feat. Bas', [catalog[1]], {releaseGroupMbid:otherGroup}), null);
  assert.equal(monitor.findCatalogedEntry('The Off-Season', 'Bas', [catalog[1]]), null);
  assert.equal(monitor.findCatalogedEntry('The Off-Season', 'J. Cole feat. Bas', [catalog[0]]).path, notePath);
});

test('falha de consulta ou gravação mantém a transação anterior; ignorar sobrevive à extensão da sessão', async () => {
  const env = fixture();
  const monitor = await openMonitor(env);
  env.listens = [listen('B', -minute), listen('A', -2 * minute)];
  await monitor.poll();
  const [item] = monitor.state.queue;
  env.pages = [mediaDBNote()];
  env.fetchError = true;
  assert.equal(await monitor.poll(), false);
  env.fetchError = false;
  env.failSave = true;
  assert.equal(await monitor.poll(), false);
  assert.equal(monitor.state.queue[0].id, item.id);
  assert.equal(monitor.state.catalogedSessions.length, 0);

  env.failSave = false;
  env.pages = [];
  monitor.ignoreQueueItem(item.id);
  env.listens.unshift(listen('C', 0));
  assert.equal(await monitor.poll(), true);
  assert.equal(monitor.state.queue.length, 0);
});

test('carregador substitui uma API global antiga e vincula o transporte à fonte instalada', async () => {
  const env = fixture();
  env.storage.set('ntn-musicbrainz-source-v1', helperSource);
  env.coverStatus = 200;
  const monitor = await openMonitor(env, {version:'0.0.1', coverArt(){ throw Error('stale'); }});
  const mapping = {release_mbid:release, release_group_mbid:group};
  env.listens = [listen('B', -minute, {mapping}), listen('A', -2 * minute, {mapping})];
  assert.equal(await monitor.poll(), true);
  assert.equal(monitor.state.queue[0].imageUrl, cover);
  assert.ok(env.calls.some(url => url.pathname === '/release/' + release));
});

test('fila legada recupera capa do histórico sem novo scrobble, sem MusicBrainz e sem tocar no cursor', async () => {
  const env = fixture();
  const queued = {
    id:'legacy-missing-cover', album:'The Off-Season', artist:'J. Cole', scrobbles:5, distinctTracks:4,
    firstTimestamp:start - 60 * minute, lastTimestamp:start - 58 * minute, imageUrl:'', coverAttemptAt:start - 1000
  };
  const cursor = start - minute;
  env.storage.set(stateKey, JSON.stringify({version:'1.32.2', queue:[queued], listenBrainzCursorTs:cursor, listenBrainzListenIds:['already-seen']}));
  const mapping = {release_mbid:release, release_group_mbid:group, caa_release_mbid:release, caa_id:987};
  env.historicalListens = [
    listen('same-title-other-artist', -58 * minute, {artist:'Other', mapping:{...mapping, caa_id:111}}),
    listen('old-listen', -59 * minute, {mapping})
  ];
  const monitor = await openMonitor(env);
  assert.equal(await monitor.poll(), true);
  assert.equal(monitor.state.queue.length, 1);
  assert.equal(monitor.state.queue[0].imageUrl, `https://coverartarchive.org/release/${release}/987-250.jpg`);
  assert.equal(monitor.state.queue[0].scrobbles, 5);
  assert.equal(monitor.state.listenBrainzCursorTs, cursor);
  assert.deepEqual(monitor.state.listenBrainzListenIds, ['already-seen']);
  assert.equal(monitor.state.recentTracks.length, 0);
});

test('o diagnóstico preserva o motivo durante o intervalo entre tentativas', async () => {
  const env = fixture();
  env.storage.set(stateKey, JSON.stringify({version:'1.4.0',
    queue:[{id:'pending', album:'Camp', artist:'Childish Gambino', coverAttemptAt:start - 1000}]
  }));
  const monitor = await openMonitor(env, stubService(env));
  assert.equal(await monitor.poll(), true);
  assert.match(monitor.state.diagnostics.musicBrainzMessage, /aguardando o intervalo de 15 minutos/);
  assert.equal(env.calls.length, 1);
});

test('uma atualização percorre todos os álbuns sem capa', async () => {
  const env = fixture();
  env.coverStatus = 200;
  env.storage.set(stateKey, JSON.stringify({queue:['A','B','C','D'].map((album,index)=>({
    id:String(index), album, artist:'Band', releaseMbid:release, releaseGroupMbid:group
  }))}));
  // Use different release IDs so they represent separate queue albums.
  const saved=JSON.parse(env.storage.get(stateKey));
  saved.queue.forEach((item,index)=>{
    item.releaseMbid=String(index+1).repeat(8)+'-1111-1111-1111-111111111111';
    item.releaseGroupMbid='';
  });
  env.storage.set(stateKey,JSON.stringify(saved));
  const monitor=await openMonitor(env,stubService(env));
  assert.equal(await monitor.poll(),true);
  assert.equal(monitor.state.queue.filter(item=>item.imageUrl).length,4);
});

test('capas alternativas validam título e artista e preservam o lançamento MusicBrainz', async () => {
  for (const provider of ['Deezer','Spotify']) {
    const env=fixture();
    const valid={title:'The Off-Season',artist:{name:'J. Cole'},cover_big:'https://covers.example/deezer.jpg'};
    env.deezerAlbums=provider==='Deezer' ? [
      {...valid,title:'The Off-Season (Deluxe)',cover_big:'https://covers.example/wrong.jpg'},valid
    ] : [{...valid,artist:{name:'Other'}}];
    let spotifyCalls=0;
    env.spotify={search:async()=>{spotifyCalls++;return {albums:{items:[
      {name:'The Off-Season (Deluxe)',artists:[{name:'J. Cole'}],images:[{url:'https://covers.example/wrong.jpg'}]},
      {name:'The Off-Season',artists:[{name:'J. Cole'}],images:[{url:'https://covers.example/spotify.jpg'}],external_urls:{spotify:'https://open.spotify.com/album/fixture'}}
    ]}};}};
    const monitor=await openMonitor(env,stubService(env));
    env.listens=[listen('A',-minute,{mapping:{release_mbid:release,release_group_mbid:group}}),
      listen('B',0,{mapping:{release_mbid:release,release_group_mbid:group}})];
    assert.equal(await monitor.poll(),true);
    const [item]=monitor.state.queue;
    assert.equal(item.coverSource,provider);
    assert.equal(item.imageUrl,'https://covers.example/'+provider.toLowerCase()+'.jpg');
    assert.equal(item.releaseMbid,release);
    assert.equal(spotifyCalls,provider==='Spotify'?1:0);
    assert.ok(monitor.state.diagnostics.musicBrainzMessage.includes(provider));
  }
});


test('catalogados agrupam sessões e edições por nota com contagens distintas corretas', async () => {
  const env=fixture();
  const monitor=await openMonitor(env);
  const first={sessionId:'one', notePath, album:'The Off-Season', artist:'J. Cole',
    catalogTitle:'The Off-Season', catalogArtist:'J. Cole', releaseMbid:release,
    trackKeys:['intro','song'], distinctTracks:2, scrobbles:3, firstTimestamp:start-minute,lastTimestamp:start,
    imageUrl:cover};
  const second={...first, sessionId:'two', album:'The Off-Season (Deluxe)', releaseMbid:deluxe,
    trackKeys:['song','bonus'], scrobbles:2, firstTimestamp:start+minute,lastTimestamp:start+2*minute};
  const snapshot=JSON.stringify([first,second]);
  const albums=monitor.groupCatalogedAlbums([first,second,second]);
  assert.equal(albums.length,1);
  assert.equal(albums[0].album,'The Off-Season');
  assert.equal(albums[0].sessionCount,2);
  assert.equal(albums[0].scrobbles,5);
  assert.equal(albums[0].distinctTracks,3);
  assert.equal(albums[0].lastTimestamp,second.lastTimestamp);
  assert.equal(JSON.stringify([first,second]),snapshot);
  assert.equal(monitor.groupCatalogedAlbums([first,{...second,notePath:'Musicas/Another edition.md'}]).length,2);

  const legacy={...second};
  delete legacy.trackKeys;
  assert.equal(monitor.groupCatalogedAlbums([first,legacy])[0].distinctTracks,null);
  assert.equal(monitor.groupCatalogedAlbums([legacy])[0].distinctTracks,2);
  const section=element('section');
  monitor.renderCatalogedSessions(section,albums);
  assert.equal(section.children[0].children.length,1);
  assert.doesNotMatch(src,/Testar Deezer e Spotify|function testCoverSources/);
});

test('Spotify continua o fluxo quando Deezer devolve HTML e preserva a origem após reabrir', async () => {
  const env=fixture();
  env.deezerHtml=true;
  env.spotify={search:async()=>({albums:{items:[{
    name:'The Off-Season',artists:[{name:'J. Cole'}],images:[{url:'https://covers.example/spotify.jpg'}],
    external_urls:{spotify:'https://open.spotify.com/album/fixture'}
  }]}})};
  const monitor=await openMonitor(env,stubService(env));
  const mapping={release_mbid:release,release_group_mbid:group};
  env.listens=[listen('A',-minute,{mapping}),listen('B',0,{mapping})];
  assert.equal(await monitor.poll(),true);
  assert.equal(monitor.state.queue[0].coverSource,'Spotify');
  const reloaded=await openMonitor(env,stubService(env));
  assert.equal(reloaded.state.queue[0].coverSource,'Spotify');
  const card=element('div');
  reloaded.renderCover(card,reloaded.state.queue[0]);
  assert.equal(card.children[1].href,'https://open.spotify.com/album/fixture');
});

test('falha HTTP mantém diagnóstico acessível depois de uma consulta bem-sucedida', async () => {
  const env=fixture();
  const monitor=await openMonitor(env);
  env.fetchError=true;
  assert.equal(await monitor.poll(),false);
  assert.match(monitor.state.diagnostics.lastListenBrainzFailure.detail,/HTTP 500/);
  env.fetchError=false;
  assert.equal(await monitor.poll(),true);
  assert.equal(monitor.state.diagnostics.lastApiStatus,'OK');
  const reloaded=await openMonitor(env);
  assert.match(reloaded.state.diagnostics.lastListenBrainzFailure.detail,/HTTP 500/);
});
