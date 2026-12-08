```dataviewjs
// ============================================================
// RELATÓRIO MUSICAL V4.0.0 — LISTENBRAINZ
// Estatísticas, sessões, Wrapped e Topster com enriquecimento opcional.
// ============================================================

const MUSICAL_CONFIG_PATH = "Musicas/Sistema/Configuracoes.json";
const musicalConfigFile = dv.app.vault.getAbstractFileByPath(MUSICAL_CONFIG_PATH);
if (!musicalConfigFile) {
  throw new Error("Relatório Musical: configure o Musical primeiro (Musicas/Sistema/Configuracoes.json não encontrado).");
}
let musicalConfig;
try {
  musicalConfig = JSON.parse(await dv.app.vault.read(musicalConfigFile));
} catch (error) {
  throw new Error("Relatório Musical: não foi possível ler Configuracoes.json. Confira as Configurações.");
}
if (musicalConfig?.schemaVersion !== 1) throw new Error("Atualize as Configurações do Note to Note.");
const listenBrainzUser = String(musicalConfig.listenbrainz?.username || "").trim();
if (musicalConfig.listenbrainz?.enabled !== true || !listenBrainzUser) {
  dv.container.createDiv({text:"Habilite o ListenBrainz e informe seu usuário nas Configurações do Note to Note."});
  return;
}
function configuredPath(value, fallback) {
  const path = String(value || fallback).trim().replace(/\\/g,"/").replace(/\/$/,"");
  if (!path || path.startsWith("/") || /^[A-Za-z]:/.test(path) || path.split("/").some(part=>!part||part==="."||part===".."))
    throw new Error("Confira os caminhos nas Configurações do Note to Note.");
  return path;
}

const CFG = {
  root: configuredPath(musicalConfig.paths?.musicRoot,"Musicas"),
  central: configuredPath(musicalConfig.paths?.central,"Musicas/Central"),

  listenBrainzUser,
  spotifyEnabled:musicalConfig.integrations?.spotifyEnabled !== false,
  mediaDbEnabled:musicalConfig.integrations?.mediaDbEnabled !== false,
  deezerURL: "https://api.deezer.com",

  pageSize: 1000,
  maxPages: 250, // limite de segurança; avisar se a coleta ficar incompleta
  delay: 1000,

  stateKey: "relatorio-musical-v30",

  minSessionTracks: 2,
  maxSessionGapMinutes: 45,

  artistCacheKey: "relatorio-musical-artists-v40",
  genreCacheKey: "relatorio-musical-genres-v40",
  coverCacheKey: "relatorio-musical-covers-v40",

  artistImageLimit: 30,
  genreArtistLimit: 60,
  deezerConcurrency: 3,
  deezerDelay: 150,

  // EXPORTAÇÃO (a altura do Wrapped agora é calculada)
  exportWidth: 1400,
  exportScale: 2,
  exportMaxPixels: 16000000,
  mobileExportMaxPixels: 3500000,
  mobileExportMaxSide: 4096,
  exportFolder: "Exportacoes",
  exportArtistLimit: 8,
  exportTrackLimit: 8,
  exportAlbumLimit: 6
};

// ============================================================
// PERÍODOS
// ============================================================

const PERIODS = {
  week: "Esta semana",
  month: "Este mês",
  quarter: "3 meses",
  year: "Este ano",
  custom: "Personalizado"
};

// ============================================================
// ESTADO
// ============================================================

let state = {
  period: localStorage.getItem(CFG.stateKey + ":period") || "month",
  tab: localStorage.getItem(CFG.stateKey + ":tab") || "overview",
  customFrom: localStorage.getItem(CFG.stateKey + ":customFrom") || "",
  customTo: localStorage.getItem(CFG.stateKey + ":customTo") || ""
};

if(["catalog","insights"].includes(state.tab)){
  state.tab="overview";
  localStorage.setItem(CFG.stateKey+":tab",state.tab);
}

const TOPSTER_DEFAULTS = {
  source: "albums",
  size: 4,
  list: "side",
  counts: true,
  gap: false,
  theme: "dark",
  hq: true
};

let topsterOpts = (() => {
  try {
    return {
      ...TOPSTER_DEFAULTS,
      ...JSON.parse(localStorage.getItem(CFG.stateKey + ":topster") || "{}")
    };
  } catch (_) {
    return { ...TOPSTER_DEFAULTS };
  }
})();

function saveTopsterOpts() {
  try {
    localStorage.setItem(CFG.stateKey + ":topster", JSON.stringify(topsterOpts));
  } catch (_) {}
}

// ============================================================
// UTILIDADES
// ============================================================

function arr(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === "object" && typeof value.array === "function") return value.array();
  return [value];
}

function textValue(value) {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value.path) return value.path;
  if (value.value != null) return textValue(value.value);
  if (value.display != null) return String(value.display);
  return String(value);
}

function norm(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function artistKey(value) {
  return norm(value).replace(/\s*(feat\.?|ft\.?|featuring)\s+.*$/i, "").trim();
}

function trackKey(artist, track) {
  return artistKey(artist) + "::" + norm(track).replace(/\s*(feat\.?|ft\.?|featuring)\s+.*$/i, "");
}

function normalizeAlbumTitle(album, compactWhitespace = true) {
  const title = norm(album)
    .replace(/\b(deluxe|expanded|special|limited|anniversary|remastered|reissue|bonus|extended)\b/g, "")
    .trim();

  // albumKey compacta espaços; a chave alternativa do catálogo preserva
  // exatamente o comportamento histórico após remover esses sufixos.
  return compactWhitespace ? title.replace(/\s+/g, " ") : title;
}

function albumKey(artist, album) {
  return `${artistKey(artist)}::${normalizeAlbumTitle(album)}`;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function pct(value) {
  return Math.round(Number(value || 0) * 100) + "%";
}

const ESTIMATED_SECONDS_PER_SCROBBLE = 180;

function formatEstimatedMinutes(seconds) {
  const minutes = Math.max(0, Math.round((Number(seconds) || 0) / 60));
  return `${minutes} min`;
}

function sortedMap(map) {
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

// ============================================================
// CACHE
// ============================================================

function loadCache(key) {
  try {
    const saved=JSON.parse(localStorage.getItem(key) || "null");
    if(saved?.version===4 && Date.now()-saved.at<7*86400000 &&
      saved.value && typeof saved.value==="object" && !Array.isArray(saved.value)) return saved.value;
  } catch (_) {}
  return {};
}
function saveCache(key,value) {
  for (const stale of Object.keys(value).slice(0,Math.max(0,Object.keys(value).length-300))) delete value[stale];
  try {localStorage.setItem(key,JSON.stringify({version:4,at:Date.now(),value}));} catch (_) {}
}

const metadataPartition=":"+encodeURIComponent(CFG.listenBrainzUser)+":"+String(CFG.spotifyEnabled);
CFG.artistCacheKey+=metadataPartition;
CFG.genreCacheKey+=metadataPartition;
CFG.coverCacheKey+=metadataPartition;
const artistCache = loadCache(CFG.artistCacheKey);
const genreCache = loadCache(CFG.genreCacheKey);
const coverCache = loadCache(CFG.coverCacheKey);

// ============================================================
// VALIDAÇÃO DE IMAGENS
// ============================================================

const failedImageUrls=new Set();
const GENERIC_IMAGE_HASH = "2a96cbd8b46e442fc41c2b86b821562f";

function isPlaceholderImage(url) {
  if (!url) return true;
  return String(url).toLowerCase().includes(GENERIC_IMAGE_HASH);
}

function validImage(url) {
  if (!url || failedImageUrls.has(String(url))) return "";
  if (isPlaceholderImage(url)) return "";
  try {
    const parsed = new URL(String(url));
    if (parsed.protocol === "http:" && /(^|\.)archive\.org$|^coverartarchive\.org$/.test(parsed.hostname)) parsed.protocol = "https:";
    return ["https:","http:","app:"].includes(parsed.protocol) ? parsed.href : "";
  } catch (_) { return ""; }
}

// ============================================================
function reportHttp() {
  const http = typeof requestUrl === "function" ? requestUrl :
    typeof window !== "undefined" && typeof window.requestUrl === "function" ? window.requestUrl :
      typeof require === "function" ? require("obsidian").requestUrl : null;
  if (typeof http !== "function") throw new Error("Transporte do Obsidian indisponível.");
  return http;
}

let musicBrainzService = null;
try {
  const saved = localStorage.getItem("ntn-musicbrainz-source-v1");
  const current = globalThis.NoteToNoteMusicBrainz;
  if ((!current || Number(String(current.version).split(".")[1])<3 || typeof current.lookupRecording !== "function") && saved) {
    new Function("requestUrl", saved)(reportHttp());
  }
  const service = globalThis.NoteToNoteMusicBrainz;
  if (typeof service?.resolveListen === "function") musicBrainzService = service;
} catch (_) { /* Enrichment is optional. */ }

const pendingMetadata = new Map();
function onceMetadata(key, worker) {
  if (pendingMetadata.has(key)) return pendingMetadata.get(key);
  const task = Promise.resolve().then(worker).finally(() => pendingMetadata.delete(key));
  pendingMetadata.set(key, task);
  return task;
}

function mbid(value) {
  const text = String(value || "").trim().toLowerCase();
  return /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/.test(text) ? text : "";
}
function validDuration(value) {
  const ms = Number(value);
  return Number.isFinite(ms) && ms > 0 && ms <= 2073600000 ? ms : null;
}
function releaseIdentity(track) {
  // Edition titles and explicit release IDs remain distinct for coverage.
  return track.releaseMbid ? "release:" + track.releaseMbid :
    track.releaseGroupMbid ? "group:" + track.releaseGroupMbid + ":" + norm(track.album) :
      artistKey(track.artist) + "::" + norm(track.album);
}
function recordingIdentity(track) {
  return track.recordingMbid || track.spotifyId || trackKey(track.artist, track.name)+"::"+norm(track.album);
}
function jsonResponse(response, provider) {
  const status = Number(response.status || 200);
  if (status < 200 || status >= 300) throw new Error(provider + " HTTP " + status);
  try {
    return response.json || JSON.parse(response.text);
  } catch (_) {
    throw new Error(provider + " retornou uma resposta inválida em vez de JSON.");
  }
}

// A shared in-memory gate also coordinates with the Monitor on this device.
async function listenBrainzPage(url) {
  const gate = globalThis.__ntnListenBrainzRequests ||= {pending:Promise.resolve(), at:0};
  for (let attempt = 0; attempt < 3; attempt++) {
    let response;
    try {
      const task = gate.pending.then(async () => {
        const delay = Math.max(0, gate.at + 1000 - Date.now());
        if (delay) await sleep(delay);
        gate.at = Date.now();
        return reportHttp()({url, method:"GET", throw:false,
          headers:{"User-Agent":"NoteToNote/4.0 (Obsidian; https://github.com/heitormiguelviana/note-to-note)", Accept:"application/json"}});
      });
      gate.pending = task.catch(() => {});
      response = await task;
    } catch (_) {
      if (attempt === 2) throw new Error("Falha de rede ao consultar o ListenBrainz.");
      await sleep(1000 * (attempt + 1));
      continue;
    }
    const status = Number(response.status || 200);
    const header = name => {
      if (typeof response.headers?.get === "function") return response.headers.get(name);
      return Object.entries(response.headers || {}).find(([key]) => key.toLowerCase() === name)?.[1];
    };
    const reset = Number(header("x-ratelimit-reset-in"));
    if (Number(header("x-ratelimit-remaining")) === 0 && Number.isFinite(reset) && reset > 0) {
      gate.at = Math.max(gate.at, Date.now() + Math.min(reset, 300) * 1000 - 1000);
    }
    if ((status === 429 || status >= 500) && attempt < 2) {
      await sleep(status === 429 && reset > 0 ? Math.min(reset, 300) * 1000 : 1000 * (attempt + 1));
      continue;
    }
    const json = jsonResponse(response, "ListenBrainz");
    if (!Array.isArray(json?.payload?.listens)) throw new Error("ListenBrainz retornou um histórico inválido.");
    return json.payload.listens;
  }
}

// Historical snapshots use IndexedDB, not large localStorage values.
// Four complete bounded snapshots expire after five minutes. Older listens
// are revalidated too, since imports and deletions can change any period.
let historyDbPromise;
const historyMemory = new Map();
function historyDb() {
  if (!historyDbPromise) historyDbPromise = new Promise(resolve => {
    if (typeof indexedDB === "undefined") { resolve(null); return; }
    try {
      let unavailable=false;
      const request = indexedDB.open("note-to-note-report-v4", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("history", {keyPath:"key"});
      request.onsuccess = () => {
        if(unavailable){request.result.close();return;}
        request.result.onversionchange=()=>request.result.close();
        resolve(request.result);
      };
      request.onerror = request.onblocked = () => {unavailable=true;resolve(null);};
    } catch (_) { resolve(null); }
  });
  return historyDbPromise;
}
async function readHistorySnapshots() {
  const db = await historyDb();
  if (!db) return [...historyMemory.values()];
  return new Promise(resolve => {
    try {
      const request = db.transaction("history").objectStore("history").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve([]);
    } catch (_) { resolve([]); }
  });
}
async function saveHistorySnapshot(snapshot) {
  if (snapshot.tracks.length > 20000) return;
  historyMemory.set(snapshot.key, structuredClone(snapshot));
  while (historyMemory.size > 4) historyMemory.delete(historyMemory.keys().next().value);
  const db = await historyDb();
  if (!db) return;
  const all = await readHistorySnapshots();
  await new Promise(resolve => {
    try {
      const tx = db.transaction("history", "readwrite"), store = tx.objectStore("history");
      store.put(snapshot);
      const keep = [...all.filter(item => item.key !== snapshot.key), snapshot].sort((a,b) => b.at-a.at);
      for (const stale of keep.slice(4)) store.delete(stale.key);
      for (const stale of keep.slice(0,4)) if (Date.now()-stale.at > 300000) store.delete(stale.key);
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch (_) { resolve(); }
  });
}

function parseTrack(item) {
  const meta = item?.track_metadata || {}, info = meta.additional_info || {}, mapping = meta.mbid_mapping || {};
  const uts = Number(item?.listened_at);
  const artist = String(meta.artist_name || "").trim(), name = String(meta.track_name || "").trim();
  if (!artist || !name || !Number.isInteger(uts) || uts <= 0) return null;
  const releaseMbid = mbid(info.release_mbid) || mbid(mapping.release_mbid);
  const groupConflict=mbid(info.release_group_mbid)&&mbid(mapping.release_group_mbid)&&
    mbid(info.release_group_mbid)!==mbid(mapping.release_group_mbid);
  const sameMapping = !groupConflict && (!mbid(info.release_mbid) || !mbid(mapping.release_mbid) ||
    releaseMbid === mbid(mapping.release_mbid) ||
    (mbid(info.release_group_mbid) && mbid(info.release_group_mbid) === mbid(mapping.release_group_mbid)));
  const releaseGroupMbid = mbid(info.release_group_mbid || (sameMapping && mapping.release_group_mbid));
  const coverReleaseMbid = mbid(info.caa_release_mbid || (sameMapping && mapping.caa_release_mbid));
  const caaId = String(mapping.caa_id || "");
  const image = coverReleaseMbid && /^\d+$/.test(caaId)
    ? "https://coverartarchive.org/release/" + coverReleaseMbid + "/" + caaId + "-500.jpg" : "";
  const urls = [info.spotify_id, info.origin_url, ...arr(mapping.url_rels).map(item => item.url)];
  const spotifyId = urls.map(url => String(url || "").match(/(?:open\.spotify\.com\/track\/|spotify:track:)([A-Za-z0-9]{22})/)?.[1]).find(Boolean) || null;
  const durationMs = validDuration(info.duration_ms) || validDuration(Number(info.duration) * 1000);
  return {artist, album:String(meta.release_name || "").trim(), name, uts, image, durationMs,
    durationSource:durationMs ? "listenbrainz" : null,
    recordingMbid:mbid(mapping.recording_mbid || info.recording_mbid),
    releaseMbid, releaseGroupMbid, coverArtReleaseMbid:coverReleaseMbid,
    artistMbids:arr(info.artist_mbids || mapping.artist_mbids).map(mbid).filter(Boolean),
    artistCredits:arr(mapping.artists).map(credit=>({name:String(credit.artist_credit_name||"").trim(),mbid:mbid(credit.artist_mbid)})).filter(credit=>credit.name),
    spotifyId, source:"listenbrainz",
    listenId:String(item.listen_id || item.listen_uuid || "") ||
      [uts, item.recording_msid || "", norm(artist), norm(name), norm(meta.release_name)].join("::")};
}

async function getScrobbles(from, to, {force = false, active = () => true} = {}) {
  const snapshots = force ? [] : await readHistorySnapshots();
  const snapshot = snapshots.filter(item => item && item.version === 4 && item.user === CFG.listenBrainzUser &&
    item.from === from && item.to <= to && Date.now()-item.at >= 0 && Date.now()-item.at < 300000 &&
    Array.isArray(item.tracks) && item.tracks.every(track => track && typeof track.artist==="string" &&
      typeof track.name==="string" && track.source === "listenbrainz" && track.listenId && track.uts >= from && track.uts <= item.to))
    .sort((a,b) => b.to-a.to)[0];
  if (snapshot?.to === to) return {tracks:structuredClone(snapshot.tracks), complete:true, warning:""};
  const floor = snapshot ? Math.max(from, snapshot.to-7200) : from;
  // Re-fetch the overlap to reflect deletions and metadata corrections.
  const found = new Map((snapshot?.tracks || []).filter(track => track.uts < floor).map(track => [track.listenId, track]));
  let cursor = to + 1, complete = false, warning = "";
  for (let page = 0; page < CFG.maxPages; page++) {
    if (!active()) return {tracks:[], complete:false, warning:"Consulta substituída."};
    let batch;
    try { batch = await listenBrainzPage("https://api.listenbrainz.org/1/user/" + encodeURIComponent(CFG.listenBrainzUser) +
      "/listens?count=" + CFG.pageSize + "&max_ts=" + cursor); }
    catch (error) {
      if (!found.size) throw error;
      warning = "Coleta interrompida. Os dados do período estão incompletos. " + error.message;
      break;
    }
    if (!batch.length) { complete = true; break; }
    let oldest = Infinity, invalid = 0;
    for (const raw of batch) {
      const seconds = Number(raw.listened_at);
      if (Number.isInteger(seconds) && seconds > 0) oldest = Math.min(oldest, seconds);
      const track = parseTrack(raw);
      if (!track) { invalid++; continue; }
      if (track.uts >= floor && track.uts <= to) found.set(track.listenId, track);
    }
    if (invalid) warning = "Parte das reproduções tem metadados inválidos e foi omitida.";
    if (!Number.isFinite(oldest)) { warning = "Página sem timestamps válidos. Dados incompletos."; break; }
    if (oldest < floor || batch.length < CFG.pageSize) { complete = !warning; break; }
    // Overlap the boundary second. If a whole page occupies one second,
    // this endpoint cannot expose a further offset: report the truncation.
    const next = oldest + 1;
    if (next >= cursor) { warning = "Limite de paginação no mesmo segundo. Dados incompletos."; break; }
    cursor = next;
    if (page === CFG.maxPages-1) warning = "Limite de coleta atingido. Dados incompletos.";
  }
  const tracks = [...found.values()].sort((a,b) => a.uts-b.uts);
  if (complete && !warning && active()) await saveHistorySnapshot({key:CFG.listenBrainzUser+"::"+from+"::"+to,
    version:4,user:CFG.listenBrainzUser,from,to,at:Date.now(),tracks});
  return {tracks, complete:complete && !warning, warning};
}

// ============================================================
// DEEZER
// ============================================================

let secondaryQueue=Promise.resolve();
let lastSecondaryAt=0;
function secondaryJson(url) {
  const task=secondaryQueue.then(async()=>{
    const wait=1000-(Date.now()-lastSecondaryAt);
    if(wait>0)await sleep(wait);
    lastSecondaryAt=Date.now();
    return jsonResponse(await reportHttp()({url,method:"GET",throw:false}),"Serviço complementar");
  });
  secondaryQueue=task.catch(()=>{});
  return task;
}
function localCover(value,path) {
  const direct=validImage(textValue(value));
  if(direct)return direct;
  const link=value?.path || textValue(value).replace(/^!?\[\[|\]\]$/g,"").split("|")[0];
  if(!link)return "";
  const file=dv.app.metadataCache?.getFirstLinkpathDest(link,path);
  return file ? dv.app.vault.getResourcePath(file) : "";
}
function localAlbumImage(track,library) {
  const matches=library.filter(item=>{
    if(track.releaseGroupMbid&&item.releaseGroupMbid&&track.releaseGroupMbid!==item.releaseGroupMbid)return false;
    if(track.releaseMbid&&item.releaseMbid)return track.releaseMbid===item.releaseMbid;
    return norm(item.album)===norm(track.album)&&exactCredit(track.artist,item.artists);
  });
  return matches.length===1 ? matches[0].image : "";
}
async function deezerAlbumCover(artist,album) {
  const key="deezer:"+artistKey(artist)+"::"+norm(album);
  if(coverCache[key])return validImage(coverCache[key]);
  return onceMetadata(key,async()=>{
    try{
      const query='artist:"'+primaryCredit(artist).replace(/"/g,"")+'" album:"'+album.replace(/"/g,"")+'"';
      const data=await secondaryJson(CFG.deezerURL+"/search/album?q="+encodeURIComponent(query)+"&limit=5");
      if(data.error)return "";
      const matches=arr(data.data).filter(item=>norm(item.title)===norm(album)&&exactCredit(artist,[item.artist?.name]));
      const image=matches.flatMap(item=>[item.cover_xl,item.cover_big,item.cover_medium]).map(validImage).find(Boolean)||"";
      if(image){coverCache[key]=image;saveCache(CFG.coverCacheKey,coverCache);}
      return image;
    }catch(_){return "";}
  });
}
async function resolveReportCover(release,library=[]) {
  return onceMetadata("cover:"+release.key,async()=>{
    const local=localAlbumImage(release,library);
    if(local)return local;
    if(validImage(release.image))return validImage(release.image);
    const key="album:"+release.key;
    if(validImage(coverCache[key]))return validImage(coverCache[key]);
    let image="";
    if(musicBrainzService){
      const choices=[[release.releaseMbid,"release"],[release.coverArtReleaseMbid,"release"],[release.releaseGroupMbid,"release-group"]];
      for(const [id,type] of choices.filter(([id])=>id)){
        try{
          const art=await musicBrainzService.coverArt(id,type);
          if(!art.available||!art.front)continue;
          const thumbs=art.front.thumbnails||{};
          image=[thumbs["1200"],thumbs.large,thumbs["500"],art.front.image].map(validImage).find(Boolean)||"";
          if(image)break;
        }catch(_){}
      }
    }
    if(!image){
      const sdk=spotifySdk();
      if(typeof sdk?.search==="function"){
        try{
          const response=await sdk.search('album:"'+release.album.replace(/"/g,"")+'" artist:"'+primaryCredit(release.artist).replace(/"/g,"")+'"',["album"],undefined,5);
          const match=arr(response?.albums?.items).find(item=>norm(item.name)===norm(release.album)&&
            exactCredit(release.artist,arr(item.artists).map(artist=>artist.name)));
          image=arr(match?.images).map(item=>validImage(item.url)).find(Boolean)||"";
          if(image)release.spotifyUrl=match.external_urls?.spotify||"";
        }catch(_){}
      }
    }
    if(!image)image=await deezerAlbumCover(release.artist,release.album);
    if(image){coverCache[key]=image;saveCache(CFG.coverCacheKey,coverCache);}
    return image;
  });
}
async function resolveTrackArtwork(track){
  return onceMetadata("track-art:"+recordingIdentity(track),async()=>{
    const key="track:"+recordingIdentity(track);
    if(validImage(coverCache[key]))return validImage(coverCache[key]);
    const sdk=spotifySdk();
    let image="";
    if(sdk){
      try{
        let candidates=[];
        if(track.spotifyId&&typeof sdk.tracks?.get==="function")candidates=[await sdk.tracks.get(track.spotifyId)];
        else if(typeof sdk.search==="function"){
          const response=await sdk.search('track:"'+track.name.replace(/"/g,"")+'" artist:"'+
            primaryCredit(track.artist).replace(/"/g,"")+'"',["track"],undefined,10);
          candidates=arr(response?.tracks?.items);
        }
        const matches=candidates.filter(item=>norm(item.name)===norm(track.name)&&
          exactCredit(track.artist,arr(item.artists).map(artist=>artist.name))&&
          (!track.album||norm(item.album?.name)===norm(track.album)));
        const albums=[...new Set(matches.map(item=>item.album?.id||item.album?.name).filter(Boolean))];
        if(albums.length===1)image=matches.flatMap(item=>arr(item.album?.images)).map(item=>validImage(item.url)).find(Boolean)||"";
      }catch(_){}
    }
    if(!image){
      try{
        const query='track:"'+track.name.replace(/"/g,"")+'" artist:"'+primaryCredit(track.artist).replace(/"/g,"")+'"';
        const response=await secondaryJson(CFG.deezerURL+"/search?q="+encodeURIComponent(query)+"&limit=5");
        const matches=arr(response.data).filter(item=>norm(item.title)===norm(track.name)&&
          exactCredit(track.artist,[item.artist?.name])&&(!track.album||norm(item.album?.title)===norm(track.album)));
        const albums=[...new Set(matches.map(item=>item.album?.id||item.album?.title).filter(Boolean))];
        if(albums.length===1)image=matches.flatMap(item=>[item.album?.cover_xl,item.album?.cover_big]).map(validImage).find(Boolean)||"";
      }catch(_){}
    }
    if(image){coverCache[key]=image;saveCache(CFG.coverCacheKey,coverCache);}
    return image;
  });
}

async function enrichImages(data,active=()=>true,changed=()=>{}) {
  const priority=new Set(data.tracks.slice(0,30).map(releaseIdentity));
  const selected=[...data.releases].sort((a,b)=>Number(priority.has(b.key))-Number(priority.has(a.key))||b.scrobbles-a.scrobbles);
  for(const release of selected.slice(0,60)){
    if(!active())return;
    const image=await resolveReportCover(release,data.library);
    if(!active())return;
    if(image){
      release.image=image;
      for(const track of release.listens)track.image ||= image;
      for(const album of data.albums)if(releaseIdentity(album)===release.key)album.image ||= image;
      for(const track of data.tracks)if(release.listens.some(play=>recordingIdentity(play)===recordingIdentity(track)))track.image ||= image;
    }
    changed();
  }
  for(const track of data.tracks.slice(0,30)){
    if(!active())return;
    if(validImage(track.image))continue;
    const image=await resolveTrackArtwork(track);
    if(!active())return;
    if(image){track.image=image;changed();}
  }
}

// ============================================================
// PERÍODO
// ============================================================

function parseLocalDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return null;
  const [y,m,d] = value.split("-").map(Number);
  const date = new Date(y,m-1,d);
  return date.getFullYear() === y && date.getMonth() === m-1 && date.getDate() === d ? date : null;
}
function formatLocalISODate(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}
function defaultCustomDateRange(now = new Date()) {
  return {
    from: formatLocalISODate(new Date(now.getFullYear(),now.getMonth(),1)),
    to: formatLocalISODate(now)
  };
}
function periodBounds(period) {
  const now = new Date();
  const year = now.getFullYear(), month = now.getMonth();
  let from, to = now;
  if (period === "custom") {
    const start = parseLocalDate(state.customFrom), end = parseLocalDate(state.customTo);
    if (!start || !end || start > end || start > now) throw new Error("Selecione um intervalo personalizado válido.");
    from = start;
    to = new Date(Math.min(now.getTime(), new Date(end.getFullYear(),end.getMonth(),end.getDate()+1).getTime()-1));
  } else if (period === "week") {
    const mondayOffset = (now.getDay()+6)%7;
    from = new Date(year,month,now.getDate()-mondayOffset);
  } else if (period === "quarter") {
    from = new Date(year,month-2,1);
  } else if (period === "year") {
    from = new Date(year,0,1);
  } else {
    from = new Date(year,month,1);
  }
  return {from:Math.floor(from.getTime()/1000),to:Math.floor(to.getTime()/1000)};
}
function periodLabel() {
  if (state.period !== "custom") return PERIODS[state.period] || PERIODS.month;
  try { return rangeText(periodBounds("custom")); } catch (_) { return "Período personalizado"; }
}

// ============================================================
// SCROBBLES
// ============================================================

// CATÁLOGO
// ============================================================

function getLibrary() {
  if (!CFG.mediaDbEnabled) return [];
  const pages = dv.pages().where(page => page.file.path.startsWith(CFG.root + "/"));

  const result = [];

  for (const page of pages) {
    const path = page.file.path;

    if (path === CFG.central || path.startsWith(CFG.central + "/")) continue;

    if (page.file.name.toLowerCase().includes("template")) continue;

    const type = textValue(page.type).toLowerCase();

    const tags = arr(page.file.tags).map(value=>textValue(value).replace(/^#/,"").toLowerCase());

    if (type !== "musicrelease" && !tags.includes("mediadb/music/album")) continue;

    const artists = arr(page.artists || page.artist).map(textValue).filter(Boolean);

    const album = textValue(page.title || page.album || page.name || page.file.name);

    if (!artists.length || !album) continue;

    result.push({
      artists,
      album,
      rating: Number(page.personalRating || 0),
      image:localCover(page.image,path),
      releaseMbid:mbid(page.releaseMbid || page.musicbrainz_release_id),
      releaseGroupMbid:mbid(page.releaseGroupMbid || page.musicbrainz_release_group_id ||
        (page.dataSource === "MusicBrainz API" ? page.id : "")),
      path
    });
  }

  return result;
}

function buildCatalog(library) {
  const exact = new Set();
  const albumArtists = new Map();

  for (const item of library) {
    for (const artist of item.artists) {
      exact.add(albumKey(artist, item.album));

      const key = normalizeAlbumTitle(item.album, false);

      if (!albumArtists.has(key)) albumArtists.set(key, new Set());

      albumArtists.get(key).add(artistKey(artist));
    }
  }

  return { exact, albumArtists };
}

function catalogHas(catalog, artist, album) {
  if (catalog.exact.has(albumKey(artist, album))) return true;

  const key = normalizeAlbumTitle(album, false);

  const artists = catalog.albumArtists.get(key);

  return Boolean(artists && artists.has(artistKey(artist)));
}

// ============================================================
// CONTAGENS
// ============================================================

function trackArtistCredits(track){
  const structured=arr(track.artistCredits);
  const official=structured.find(credit=>norm(credit.name)===norm(track.artist));
  const names=official?[official.name]:String(track.artist||"").split(/\s*,\s*|\s+(?:feat\.?|ft\.?|featuring|with)\s+/i);
  const unique=new Map();
  for(const raw of names){
    const name=raw.trim();
    if(!name)continue;
    const key=artistKey(name);
    const credit=structured.find(item=>artistKey(item.name)===key);
    const index=names.indexOf(raw);
    unique.set(key,{name,mbid:credit?.mbid||(!structured.length?track.artistMbids?.[index]:"")||""});
  }
  return [...unique.values()];
}
function trackHasArtist(track,artist){
  return trackArtistCredits(track).some(credit=>artistKey(credit.name)===artistKey(artist));
}

function buildCounts(scrobbles) {
  const artists = new Map();
  const artistLabels = new Map();
  const tracks = new Map();
  const albums = new Map();

  for (const track of scrobbles) {
    for(const credit of trackArtistCredits(track)){
      const canonical=artistKey(credit.name);
      const display=artistLabels.get(canonical)||credit.name;
      artistLabels.set(canonical,display);
      artists.set(display,(artists.get(display)||0)+1);
    }

    const tk = recordingIdentity(track);

    if (!tracks.has(tk)) {
      tracks.set(tk, {
        ...track,
        artist: track.artist,
        name: track.name,
        image: track.image,
        count: 0
      });
    }

    const t = tracks.get(tk);
    t.count++;

    if (track.image && !t.image) t.image = track.image;

    if (!track.album) continue;
    const ak = releaseIdentity(track);

    if (!albums.has(ak)) {
      albums.set(ak, {
        ...track,
        artist: track.artist,
        album: track.album,
        image: track.image,
        count: 0
      });
    }

    const a = albums.get(ak);
    a.count++;

    if (track.image && !a.image) a.image = track.image;
  }

  return {
    artists: sortedMap(artists),
    tracks: [...tracks.values()].sort((a, b) => b.count - a.count),
    albums: [...albums.values()].sort((a, b) => b.count - a.count)
  };
}

// ============================================================
// SESSÕES
// ============================================================

function compatibleArtists(a, b) {
  const aa = artistKey(a);
  const bb = artistKey(b);

  if (aa === bb) return true;

  const partsA = aa.split(/\s*(?:,|&|and)\s*/);
  const partsB = bb.split(/\s*(?:,|&|and)\s*/);

  return partsA.some(part => part.length >= 4 && partsB.includes(part));
}

function groupSessions(tracks) {
  const sessions = [];

  let current = [];

  for (const track of tracks) {
    if (!current.length) {
      current = [track];
      continue;
    }

    const previous = current[current.length - 1];

    const gap = (track.uts - previous.uts) / 60;

    const sameAlbum =
      releaseIdentity(track) === releaseIdentity(previous);

    const compatible = (track.releaseMbid && track.releaseMbid===previous.releaseMbid) ||
      compatibleArtists(track.artist, previous.artist);

    if (gap >= 0 && gap <= CFG.maxSessionGapMinutes && sameAlbum && Boolean(track.album) && Boolean(previous.album) && compatible) {
      current.push(track);
    } else {
      if (current.length >= CFG.minSessionTracks) sessions.push(current);
      current = [track];
    }
  }

  if (current.length >= CFG.minSessionTracks) sessions.push(current);

  return sessions.map(tracks => ({
    tracks,
    key:releaseIdentity(tracks[0]),
    artist: tracks[0].artist,
    album: tracks[0].album,
    start: tracks[0].uts,
    end: tracks[tracks.length - 1].uts
  }));
}

// ============================================================
// LANÇAMENTOS
// ============================================================

function analyzeReleases(scrobbles, sessions) {
  const map = new Map();

  for (const track of scrobbles) {
    if (!track.album) continue;
    const key = releaseIdentity(track);

    if (!map.has(key)) {
      map.set(key, {
        key,
        artist: track.artist,
        album: track.album,
        scrobbles: 0,
        tracks: new Set(),
        sessions: [],
        image: track.image,
        releaseMbid:track.releaseMbid,
        releaseGroupMbid:track.releaseGroupMbid,
        coverArtReleaseMbid:track.coverArtReleaseMbid,
        listens:[]
      });
    }

    const release = map.get(key);

    release.scrobbles++;
    release.tracks.add(trackKey(track.artist, track.name));

    if (track.image && !release.image) release.image = track.image;
  }

  for (const session of sessions) {
    const key = session.key;
    const release = map.get(key);

    if (release) release.sessions.push(session);
  }

  return [...map.values()].map(release => {
    const distinct = release.tracks.size;

    const bestSession = [...release.sessions].sort((a, b) => b.tracks.length - a.tracks.length)[0];

    let interaction = "contact";

    if (distinct <= 1) {
      interaction = "isolated";
    } else if (bestSession && new Set(bestSession.tracks.map(t=>trackKey(t.artist,t.name))).size >= 3) {
      interaction = "session";
    } else if (distinct >= 3) {
      interaction = "exploration";
    }

    return {
      ...release,
      distinctTracks: distinct,
      bestSession,
      interaction,
      // A quantidade ouvida não revela o tipo real do lançamento.
      type: "unknown"
    };
  });
}

// Metadados oficiais: sem tracklist validada, nunca declarar álbum completo.
const durationCache = loadCache("relatorio-duration-v4");
const releaseMetaCacheKey = "relatorio-release-tracklists-v4";
const releaseMetaCache = loadCache(releaseMetaCacheKey);

function spotifySdk() {
  return CFG.spotifyEnabled && typeof window !== "undefined" ? window.spotifysdk : null;
}
function exactCredit(artist, credits) {
  const wanted = artistKey(primaryCredit(artist));
  return Boolean(wanted) && artistKey(credits[0]) === wanted;
}
async function resolveReportRelease(release) {
  if (!musicBrainzService) return null;
  return onceMetadata("release:" + release.key, async () => {
    const result = await musicBrainzService.resolveListen({
      artist:release.artist, album:release.album, releaseMbid:release.releaseMbid, releaseGroupMbid:release.releaseGroupMbid
    });
    if (result.release?.match !== "confirmed") return null;
    let entity = result.release.entity;
    const id = result.album?.releaseMbid;
    if (id) entity = await musicBrainzService.lookupRelease(id);
    // A group does not select an edition's tracklist.
    return {entity, releaseMbid:id || "", releaseGroupMbid:result.album?.releaseGroupMbid || ""};
  });
}
function metadataFromRelease(entity, release) {
  if (!entity?.media || !release.releaseMbid || norm(entity.title)!==norm(release.album)) return null;
  const media = arr(entity.media);
  if (!media.length || media.some(disc => !Array.isArray(disc.tracks) ||
      disc.tracks.length !== Number(disc["track-count"] || disc.tracks.length))) return null;
  const tracks = media.flatMap((disc,index) => disc.tracks.map((track,position) => ({
    name:norm(track.title || track.recording?.title),
    recordingMbid:mbid(track.recording?.id),
    durationMs:validDuration(track.length || track.recording?.length),
    position:String(disc.position || index+1) + ":" + String(track.position || position+1)
  })));
  if (!tracks.length || tracks.some(track => !track.name)) return null;
  return {tracks, title:entity.title, releaseMbid:release.releaseMbid,
    type:String(entity["release-group"]?.["primary-type"] || "unknown").toLowerCase(),
    date:entity.date || entity["release-group"]?.["first-release-date"] || "", at:Date.now()};
}
function applyReleaseCoverage(release, meta) {
  if (!meta || meta.releaseMbid !== release.releaseMbid || !Array.isArray(meta.tracks)) return;
  release.type = meta.type || "unknown";
  release.releaseDate = meta.date || "";
  release.officialTrackCount = meta.tracks.length;
  const positionOf = track => {
    const matches = meta.tracks.filter(item => track.recordingMbid && item.recordingMbid
      ? item.recordingMbid === track.recordingMbid : item.name === norm(track.name));
    // Repeated titles/recordings on a multidisc release are ambiguous.
    return matches.length === 1 ? matches[0].position : null;
  };
  const ratio = tracks => new Set(tracks.map(positionOf).filter(Boolean)).size / meta.tracks.length;
  release.coverage = ratio(release.listens);
  release.completeSessions = release.sessions.filter(session => ratio(session.tracks) >= .9).length;
  for(const play of release.listens){
    if(play.durationMs)continue;
    const position=positionOf(play);
    const duration=meta.tracks.find(track=>track.position===position)?.durationMs;
    if(validDuration(duration)){play.durationMs=duration;play.durationSource="musicbrainz";}
  }
  if (release.completeSessions) release.interaction = "complete";
  for (const item of meta.tracks) if (item.durationMs && item.recordingMbid) {
    durationCache[item.recordingMbid] = {durationMs:item.durationMs,source:"musicbrainz"};
  }
}

async function enrichMissingAlbums(tracks,active) {
  if(!musicBrainzService)return false;
  const groups=new Map();
  for(const track of tracks){
    if(track.album||!track.recordingMbid)continue;
    if(!groups.has(track.recordingMbid))groups.set(track.recordingMbid,[]);
    groups.get(track.recordingMbid).push(track);
  }
  let changed=false;
  for(const plays of [...groups.values()].slice(0,24)){
    if(!active())return changed;
    try{
      const first=plays[0];
      const resolved=await musicBrainzService.resolveListen({recordingMbid:first.recordingMbid,
        track:first.name,artist:first.artist,album:""});
      if(!active())return changed;
      if(resolved.release?.match!=="confirmed"||!resolved.album?.title)continue;
      for(const track of plays){
        track.album=resolved.album.title;
        track.releaseMbid ||= resolved.album.releaseMbid;
        track.releaseGroupMbid ||= resolved.album.releaseGroupMbid;
        track.coverArtReleaseMbid ||= resolved.album.coverArtReleaseMbid;
        changed=true;
      }
    }catch(_){}
  }
  return changed;
}

async function enrichReleaseMetadata(releases, active = () => true) {
  if (!musicBrainzService) return;
  for (const release of [...releases].sort((a,b) => b.scrobbles-a.scrobbles).slice(0,24)) {
    if (!active()) return;
    const saved = releaseMetaCache[release.key];
    if (saved) {
      release.releaseMbid ||= saved.releaseMbid;
      applyReleaseCoverage(release,saved); continue;
    }
    try {
      const resolved = await resolveReportRelease(release);
      if (!active() || !resolved) continue;
      release.releaseMbid ||= resolved.releaseMbid;
      release.releaseGroupMbid ||= resolved.releaseGroupMbid;
      const group=resolved.entity["release-group"] || resolved.entity;
      release.type=String(group["primary-type"] || "unknown").toLowerCase();
      release.releaseDate=resolved.entity.date || group["first-release-date"] || "";
      const meta = metadataFromRelease(resolved.entity, release);
      if (meta) {
        releaseMetaCache[release.key] = meta;
        applyReleaseCoverage(release, meta);
      }
    } catch (_) { /* Keep unknown metadata on provider failure. */ }
  }
  saveCache(releaseMetaCacheKey, releaseMetaCache);
  saveCache("relatorio-duration-v4", durationCache);
}

async function durationForTrack(track) {
  return onceMetadata("duration:" + recordingIdentity(track), async () => {
    if (musicBrainzService && track.recordingMbid) {
      try {
        const recording = await musicBrainzService.lookupRecording(track.recordingMbid);
        const durationMs = validDuration(recording.length);
        if (durationMs) return {durationMs,source:"musicbrainz"};
      } catch (_) {}
    }
    const sdk = spotifySdk();
    if (sdk) {
      try {
        let candidate;
        if (track.spotifyId && typeof sdk.tracks?.get === "function") candidate = await sdk.tracks.get(track.spotifyId);
        else if (typeof sdk.search === "function") {
          const response = await sdk.search('track:"' + track.name.replace(/"/g,"") + '" artist:"' +
            track.artist.replace(/"/g,"") + '"',["track"],undefined,5);
          candidate = response?.tracks?.items?.find(item => norm(item.name) === norm(track.name) &&
            exactCredit(track.artist,arr(item.artists).map(artist=>artist.name)) &&
            (!track.album || norm(item.album?.name) === norm(track.album)));
        }
        const durationMs = validDuration(candidate?.duration_ms);
        if (durationMs) return {durationMs,source:"spotify"};
      } catch (_) {}
    }
    try {
      const query = 'track:"' + track.name.replace(/"/g,"") + '" artist:"' + track.artist.replace(/"/g,"") + '"';
      const response = await secondaryJson(CFG.deezerURL + "/search?q=" + encodeURIComponent(query) + "&limit=5");
      const candidate = arr(response.data).find(item => norm(item.title) === norm(track.name) &&
        exactCredit(track.artist,[item.artist?.name]) && (!track.album || norm(item.album?.title) === norm(track.album)));
      const durationMs = validDuration(Number(candidate?.duration)*1000);
      if (durationMs) return {durationMs,source:"deezer"};
    } catch (_) {}
    return null;
  });
}
async function enrichDurations(tracks, active = () => true, changed = () => {}) {
  const groups = new Map();
  for (const track of tracks) {
    const key = recordingIdentity(track);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(track);
  }
  const selected = [...groups.entries()].sort((a,b) => b[1].length-a[1].length);
  let requests = 0;
  for (const [key,plays] of selected) {
    if (!active()) return;
    let info = plays.find(track => track.durationMs);
    info = info ? {durationMs:info.durationMs,source:info.durationSource} : durationCache[key];
    if (!info && requests < 120) {
      requests++;
      info = await durationForTrack(plays[0]);
    }
    if (!active()) return;
    if (validDuration(info?.durationMs)) {
      durationCache[key] = info;
      for (const track of plays) if (!track.durationMs) {
        track.durationMs = info.durationMs; track.durationSource = info.source;
      }
      changed();
    }
  }
  saveCache("relatorio-duration-v4",durationCache);
}

function primaryCredit(artist){
  return String(artist||"").split(/\s*,\s*|\s+(?:feat\.?|ft\.?|featuring|with)\s+/i)[0].trim();
}
const spotifyArtistCache=loadCache("relatorio-spotify-artists-v4"+metadataPartition);
async function spotifyArtistDetails(artist,tracks=[]){
  const sdk=spotifySdk();
  if(!sdk)return null;
  const primary=primaryCredit(artist);
  const key=artistKey(artist);
  if(spotifyArtistCache[key])return spotifyArtistCache[key];
  return onceMetadata("spotify-artist:"+key,async()=>{
    let id="";
    // A known Spotify recording links directly to its credited artists.
    for(const play of tracks.filter(track=>trackHasArtist(track,artist)&&track.spotifyId).slice(0,2)){
      if(typeof sdk.tracks?.get!=="function")break;
      try{
        const recording=await sdk.tracks.get(play.spotifyId);
        if(norm(recording.name)!==norm(play.name))continue;
        const credited=arr(recording.artists).find(item=>norm(item.name)===norm(artist)||norm(item.name)===norm(primary));
        if(credited?.id){id=credited.id;break;}
      }catch(_){}
    }
    if(!id&&musicBrainzService){
      try{
        const entity=await identifyArtist(artist,tracks);
        id=arr(entity?.relations).map(relation=>relation.url?.resource?.match(/^https:\/\/open\.spotify\.com\/artist\/([A-Za-z0-9]{22})/)?.[1]).find(Boolean)||"";
      }catch(_){}
    }
    if(!id&&typeof sdk.search==="function"){
      try{
        const response=await sdk.search('artist:"'+primary.replace(/"/g,"")+'"',["artist"],undefined,10);
        const exact=arr(response?.artists?.items).filter(item=>norm(item.name)===norm(artist)||norm(item.name)===norm(primary));
        const ids=[...new Set(exact.map(item=>item.id).filter(Boolean))];
        if(ids.length===1)id=ids[0];
      }catch(_){}
    }
    if(!id||typeof sdk.artists?.get!=="function")return null;
    try{
      const entity=await sdk.artists.get(id);
      if(norm(entity.name)!==norm(artist)&&norm(entity.name)!==norm(primary))return null;
      const detail={id:entity.id,name:entity.name,genres:arr(entity.genres).filter(tag=>typeof tag==="string"),
        images:arr(entity.images).map(item=>({url:validImage(item.url)})).filter(item=>item.url),
        url:entity.external_urls?.spotify||""};
      spotifyArtistCache[key]=detail;
      saveCache("relatorio-spotify-artists-v4"+metadataPartition,spotifyArtistCache);
      return detail;
    }catch(_){return null;}
  });
}

async function identifyArtist(artist, tracks) {
  if (!musicBrainzService) return null;
  const plays = tracks.filter(track => trackHasArtist(track,artist));
  const ids = [...new Set(plays.map(track => trackArtistCredits(track).find(credit=>artistKey(credit.name)===artistKey(artist))?.mbid).filter(Boolean))];
  if (ids.length === 1) {
    const entity = await musicBrainzService.lookupArtist(ids[0]);
    if (artistKey(entity.name) === artistKey(artist)||artistKey(entity.name)===artistKey(primaryCredit(artist))) return entity;
    return null;
  }
  const results = await musicBrainzService.searchArtists(primaryCredit(artist),5);
  const exact = results.filter(entity => artistKey(entity.name) === artistKey(artist)||artistKey(entity.name)===artistKey(primaryCredit(artist)));
  return exact.length === 1 ? musicBrainzService.lookupArtist(exact[0].id) : null;
}
async function loadGenres(artists, tracks = [], active = () => true) {
  const result = new Map();
  let failures=0,matched=0;
  const finish=(state,message)=>{
    const rows=sortedMap(result);
    rows.status={state,message};
    return rows;
  };
  if(!musicBrainzService&&!spotifySdk())return finish("unavailable","Os gêneros não puderam ser consultados. Prepare o serviço MusicBrainz nas Configurações.");
  const [major,minor]=String(musicBrainzService?.version||"").split(".").map(Number);
  if(musicBrainzService&&(major!==1||minor<3)&&!spotifySdk())return finish("unavailable","Atualize o serviço MusicBrainz para a versão 1.3.0 ou compatível nas Configurações.");
  for (let i=0;i<artists.length;i++) {
    if (!active()) return [];
    const [artist,creditedCount] = artists[i];
    const plays=tracks.filter(track=>trackHasArtist(track,artist));
    // Artist rankings count each credited artist. Genre shares conserve plays.
    const share=plays.length?plays.reduce((sum,track)=>sum+1/trackArtistCredits(track).length,0)/plays.length:1;
    const count=creditedCount*share;
    const identity = [...new Set(plays.flatMap(track=>trackArtistCredits(track)
      .filter(credit=>artistKey(credit.name)===artistKey(artist)).map(credit=>credit.mbid).filter(Boolean)))].sort().join(",");
    const key = identity || "name:" + artistKey(artist);
    let tags = genreCache[key];
    if (!tags && i < CFG.genreArtistLimit) {
      try {
        const entity = await identifyArtist(artist,tracks);
        if (!active()) return [];
        tags = arr(entity?.genres?.length ? entity.genres : entity?.tags)
          .filter(tag=>Number(tag.count ?? 1)>0).map(tag=>String(tag.name || "")).filter(Boolean);
        // A release or recording can have genre metadata when its artist has none.
        if(!tags.length){
          const play=plays.find(track=>track.releaseMbid||track.recordingMbid);
          let detail;
          if(play?.releaseMbid)detail=await musicBrainzService.lookupRelease(play.releaseMbid);
          else if(play?.recordingMbid)detail=await musicBrainzService.lookupRecording(play.recordingMbid);
          if(!active())return [];
          tags=arr(detail?.genres?.length?detail.genres:detail?.tags)
            .filter(tag=>Number(tag.count ?? 1)>0).map(tag=>String(tag.name||"")).filter(Boolean);
        }
        if (tags.length) genreCache[key] = tags;
      } catch (_) {failures++;}
      if(!tags?.length){
        const spotify=await spotifyArtistDetails(artist,tracks);
        if(!active())return [];
        if(spotify?.genres?.length){tags=spotify.genres;genreCache[key]=tags;}
      }
    }
    const buckets = [...new Set((tags || []).map(genreBucket))];
    if (!buckets.length)result.set("Sem gênero identificado",(result.get("Sem gênero identificado") || 0)+count);
    else {
      matched+=count;
      for (const bucket of buckets) result.set(bucket,(result.get(bucket) || 0)+count/buckets.length);
    }
  }
  saveCache(CFG.genreCacheKey,genreCache);
  if(failures && result.has("Sem gênero identificado"))return finish("partial",matched
    ? "Parte dos gêneros não pôde ser consultada. Você pode tentar novamente."
    : "Não foi possível obter gêneros nesta consulta. Tente novamente em alguns instantes.");
  return finish("ready",matched?"":"Nenhum gênero confiável foi encontrado para os artistas consultados.");
}

async function loadArtistImages(artists,tracks=[],active=()=>true,changed=()=>{}) {
  for(const [artist] of artists.slice(0,CFG.artistImageLimit)){
    if(!active())return artistCache;
    const key=artistKey(artist);
    if(validImage(artistCache[key]))continue;
    let image="";
    const spotify=await spotifyArtistDetails(artist,tracks);
    if(!active())return artistCache;
    image=arr(spotify?.images).map(item=>validImage(item.url)).find(Boolean)||"";
    if(!image&&musicBrainzService){
      try{
        const entity=await identifyArtist(artist,tracks);
        const urls=arr(entity?.relations).map(relation=>relation.url?.resource).filter(Boolean);
        const id=urls.map(url=>url.match(/^https?:\/\/(?:www\.)?deezer\.com\/(?:[a-z]{2}\/)?artist\/(\d+)/)?.[1]).find(Boolean);
        if(id){
          const result=await secondaryJson(CFG.deezerURL+"/artist/"+id);
          image=validImage(result.picture_xl)||validImage(result.picture_big);
        }
      }catch(_){}
    }
    if(active()&&image){artistCache[key]=image;changed(key,image);}
  }
  saveCache(CFG.artistCacheKey,artistCache);
  return artistCache;
}

function genreBucket(tag) {
  const t = norm(tag);

  if (/hip hop|hip-hop|rap|trap/.test(t)) return "Hip-Hop / Rap";
  if (/r and b|rnb|soul|neo soul|funk/.test(t)) return "R&B / Soul";
  if (/rock|metal|punk|grunge/.test(t)) return "Rock / Metal";
  if (/pop|dance pop|electropop/.test(t)) return "Pop";
  if (/electronic|electronica|house|techno|edm|ambient/.test(t)) return "Eletrônica";
  if (/jazz|blues/.test(t)) return "Jazz / Blues";
  if (/folk|country|americana/.test(t)) return "Folk / Country";
  if (/indie|alternative|shoegaze/.test(t)) return "Indie / Alternative";

  return "Outros";
}

// EVOLUÇÃO
// ============================================================

function evolution(scrobbles) {
  const map = new Map();

  for (const track of scrobbles) {
    const date = new Date(track.uts * 1000);

    let key;

    if (state.period === "year") {
      key = date.toLocaleDateString("pt-BR", { month: "short" });
    } else {
      key = date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
    }

    map.set(key, (map.get(key) || 0) + 1);
  }

  return [...map.entries()];
}

// ============================================================
// TEMPO
// ============================================================

function listeningTime(scrobbles) {
  let seconds=0, known=0;
  for (const track of scrobbles) {
    const duration=validDuration(track.durationMs);
    seconds += duration ? duration/1000 : ESTIMATED_SECONDS_PER_SCROBBLE;
    if (duration) known++;
  }
  return {estimated:seconds, known, unknown:scrobbles.length-known,
    coverage:scrobbles.length ? known/scrobbles.length : 0};
}

// CSS
// ============================================================

const CSS = `
/* NTN VISUAL — START */
/* Tokens e aliases locais */
.music-report.ntn-visual {
  --ntn-ui-bg:#191d23;
  --ntn-ui-surface:#22272e;
  --ntn-ui-raised:#292f38;
  --ntn-ui-border:#3b4652;
  --ntn-ui-text:#e9edf0;
  --ntn-ui-muted:#a6b2bf;
  --ntn-ui-accent:#9bb6ce;
  --ntn-ui-selected:#2c3b4a;
  --ntn-ui-success:#8fc5ad;
  --ntn-ui-warning:#d9bb82;
  --ntn-ui-error:#e3a0a0;
  --ntn-ui-radius:8px;
  --ntn-ui-control:38px;
  --ntn-ui-space-1:4px;
  --ntn-ui-space-2:8px;
  --ntn-ui-space-3:12px;
  --ntn-ui-space-4:16px;
  --ntn-ui-space-5:24px;
  --nt-bg:var(--ntn-ui-bg);
  --nt-surface:var(--ntn-ui-surface);
  --nt-surface-2:var(--ntn-ui-raised);
  --nt-line:var(--ntn-ui-border);
  --nt-ink:var(--ntn-ui-text);
  --nt-muted:var(--ntn-ui-muted);
  --nt-accent:var(--ntn-ui-accent);
  --nt-accent-bg:var(--ntn-ui-selected);
  --ntn-bg:var(--ntn-ui-bg);
  --ntn-panel:var(--ntn-ui-surface);
  --ntn-raised:var(--ntn-ui-raised);
  --ntn-border:var(--ntn-ui-border);
  --ntn-accent:var(--ntn-ui-accent);
  --ntn-ink:var(--ntn-ui-text);
  --ntn-muted:var(--ntn-ui-muted);
  --nr-bg:var(--ntn-ui-bg);
  --nr-panel:var(--ntn-ui-surface);
  --nr-border:var(--ntn-ui-border);
  --nr-accent:var(--ntn-ui-accent);
  --nr-muted:var(--ntn-ui-muted);

  box-sizing:border-box;
  width:100%;
  max-width:1100px!important;
  min-width:0;
  margin:0 auto;
  padding:24px!important;
  border:1px solid var(--ntn-ui-border);
  border-radius:10px;
  background:var(--ntn-ui-bg)!important;
  color:var(--ntn-ui-text)!important;
  font-family:var(--font-interface),system-ui,sans-serif;
  font-size:14px;
  line-height:1.55;
  color-scheme:dark;
}

/* Estrutura geral e tipografia */
.music-report.ntn-visual *,
.music-report.ntn-visual *::before,
.music-report.ntn-visual *::after { box-sizing:border-box; }
.music-report.ntn-visual > * { min-width:0; }
.music-report.ntn-visual .hero { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin-bottom:12px; padding-bottom:17px; border-bottom:1px solid var(--ntn-ui-border); }
.music-report.ntn-visual .hero-main { min-width:0; }
.music-report.ntn-visual .hero-main::before { content:"NOTE TO NOTE / RELATÓRIO"; display:block; margin-bottom:8px; color:var(--ntn-ui-accent); font-size:10px; font-weight:800; letter-spacing:2px; }
.music-report.ntn-visual h1 { margin:0; font-size:clamp(25px,3.5vw,34px); font-weight:750; line-height:1.18; letter-spacing:-.035em; overflow-wrap:anywhere; }
.music-report.ntn-visual :is(h2,h3) { line-height:1.3; overflow-wrap:anywhere; }
.music-report.ntn-visual :is(summary,label) { overflow-wrap:anywhere; }
.music-report.ntn-visual summary { min-height:32px; cursor:pointer; }
.music-report.ntn-visual .subtitle,
.music-report.ntn-visual .section-subtitle,
.music-report.ntn-visual .stat-label,
.music-report.ntn-visual .tp-label,
.music-report.ntn-visual .tp-status { color:var(--ntn-ui-muted)!important; }
.music-report.ntn-visual .subtitle { margin-top:4px; font-size:.9em; }
.music-report.ntn-visual .section-title { margin-bottom:3px; font-size:17px; font-weight:800; }
.music-report.ntn-visual .section-subtitle { margin-bottom:13px; font-size:.78em; }

/* Painéis, métricas, listas e gráficos */
.music-report.ntn-visual .panel,
.music-report.ntn-visual .stat,
.music-report.ntn-visual .card { border:1px solid var(--ntn-ui-border)!important; border-radius:var(--ntn-ui-radius)!important; background:var(--ntn-ui-surface)!important; }
.music-report.ntn-visual .panel { margin-bottom:12px; padding:20px!important; }
.music-report.ntn-visual .stats { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; margin-bottom:12px; }
.music-report.ntn-visual .stat { padding:14px; }
.music-report.ntn-visual .stat-value { color:var(--ntn-ui-accent); font-size:1.35em; font-weight:800; font-variant-numeric:tabular-nums; }
.music-report.ntn-visual .stat-label { margin-top:3px; font-size:.73em; }
.music-report.ntn-visual .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(180px,1fr)); gap:10px; }
.music-report.ntn-visual .card { overflow:hidden; transition:transform .12s ease,border-color .12s ease; }
.music-report.ntn-visual .card:hover { border-color:var(--ntn-ui-accent)!important; transform:translateY(-1px); }
.music-report.ntn-visual .cover { display:block; width:100%; aspect-ratio:1; object-fit:cover; }
.music-report.ntn-visual .card-body { padding:10px; }
.music-report.ntn-visual .card-title { font-weight:750; line-height:1.2; }
.music-report.ntn-visual .card-subtitle { margin-top:3px; color:var(--ntn-ui-muted); font-size:.78em; }
.music-report.ntn-visual .card-meta { display:flex; flex-wrap:wrap; gap:5px; margin-top:8px; }
.music-report.ntn-visual .badge { padding:3px 6px; border-radius:5px; background:var(--ntn-ui-bg); color:var(--ntn-ui-muted); font-size:.68em; }
.music-report.ntn-visual .artist-list,
.music-report.ntn-visual .track-list { display:flex; flex-direction:column; gap:7px; }
.music-report.ntn-visual .row { display:flex; align-items:center; gap:11px; padding:8px; border:1px solid var(--ntn-ui-border); border-radius:10px; background:var(--ntn-ui-bg); }
.music-report.ntn-visual .row-cover { display:block; width:68px; height:68px; flex:0 0 68px; border-radius:9px; object-fit:cover; }
.music-report.ntn-visual .artist-cover { display:block; width:68px; height:68px; flex:0 0 68px; border-radius:50%; background:var(--ntn-ui-bg); object-fit:cover; }
.music-report.ntn-visual .row-info { min-width:0; flex:1; }
.music-report.ntn-visual .row-title { overflow:hidden; font-weight:750; text-overflow:ellipsis; white-space:nowrap; }
.music-report.ntn-visual .row-subtitle { margin-top:2px; color:var(--ntn-ui-muted); font-size:.77em; }
.music-report.ntn-visual .row-count { color:var(--ntn-ui-accent); font-size:.85em; font-weight:800; }
.music-report.ntn-visual .bars { display:flex; flex-direction:column; gap:9px; }
.music-report.ntn-visual .bar-row { display:grid; grid-template-columns:minmax(95px,145px) minmax(0,1fr) 52px; align-items:center; gap:8px; }
.music-report.ntn-visual .bar-name { font-size:.78em; }
.music-report.ntn-visual .bar-bg { height:8px; overflow:hidden; border-radius:5px; background:var(--ntn-ui-bg); }
.music-report.ntn-visual .bar-fill { height:100%; border-radius:5px; background:var(--ntn-ui-accent); }
.music-report.ntn-visual .bar-value { color:var(--ntn-ui-muted); font-size:.72em; text-align:right; }
.music-report.ntn-visual .loading { padding:30px; color:var(--ntn-ui-muted); text-align:center; }
.music-report.ntn-visual .empty { padding:25px; color:var(--ntn-ui-muted); text-align:center; }

/* Controles e estados */
.music-report.ntn-visual .periods,
.music-report.ntn-visual .tabs { display:flex; min-width:0; flex-wrap:wrap; gap:8px; }
.music-report.ntn-visual .periods { margin:12px 0 7px; }
.music-report.ntn-visual .tabs { margin:8px 0 15px; }
.music-report.ntn-visual .export-button { flex:0 0 auto; font-weight:750; }
.music-report.ntn-visual .hero-actions,
.music-report.ntn-visual .tp-actions { display:flex; align-items:center; flex-wrap:wrap; gap:7px; }
.music-report.ntn-visual .hero-actions { justify-content:flex-end; gap:6px; }
.music-report.ntn-visual button {
  appearance:none;
  min-height:var(--ntn-ui-control)!important;
  max-width:100%;
  height:auto;
  padding:8px 12px!important;
  border:1px solid var(--ntn-ui-border)!important;
  border-radius:6px!important;
  background:var(--ntn-ui-surface)!important;
  color:var(--ntn-ui-text)!important;
  box-shadow:none!important;
  font-family:inherit;
  font-size:12px!important;
  font-weight:600;
  line-height:1.35;
  letter-spacing:0;
  white-space:normal!important;
  overflow-wrap:anywhere;
  touch-action:manipulation;
  cursor:pointer;
  transition:background .15s,border-color .15s,color .15s;
}
.music-report.ntn-visual button:hover:not(:disabled) { border-color:var(--ntn-ui-accent)!important; }
.music-report.ntn-visual :is(.hero-actions,.periods,.tabs,.tp-choices,.tp-actions) button:hover:not(:disabled):not(.active):not(.is-active):not(.export-button):not(.nr-apply) { background:#2a313b!important; color:#edf3f8!important; }
.music-report.ntn-visual :is(.export-button,.nr-apply,button.active,button.is-active) { border-color:var(--ntn-ui-accent)!important; background:var(--ntn-ui-selected)!important; color:var(--ntn-ui-text)!important; }
.music-report.ntn-visual button:disabled { opacity:.5; cursor:default; }
.music-report.ntn-visual :is(button,input,select,textarea,a,summary):focus-visible { outline:2px solid var(--ntn-ui-accent); outline-offset:3px; }
.music-report.ntn-visual :is(input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea) {
  min-width:0;
  max-width:100%;
  min-height:var(--ntn-ui-control);
  padding:8px 10px;
  border:1px solid var(--ntn-ui-border)!important;
  border-radius:6px!important;
  background:var(--ntn-ui-bg)!important;
  color:var(--ntn-ui-text)!important;
  font-family:inherit;
  font-size:12px;
}
.music-report.ntn-visual :is(input[type=checkbox],input[type=radio],input[type=range]) { accent-color:var(--ntn-ui-accent); }
.music-report.ntn-visual .nr-custom-range { display:flex; align-items:center; flex-wrap:wrap; gap:7px; margin:7px 0 11px; }
.music-report.ntn-visual .nr-custom-range input[type="date"] { flex:1 1 130px; color-scheme:dark; }
.music-report.ntn-visual .nr-date-field { display:flex; min-width:0; flex:1 1 250px; align-items:center; gap:6px; }
.music-report.ntn-visual .nr-date-field input[type="date"] { min-width:0; flex:1 1 130px; }
.music-report.ntn-visual .nr-custom-range input[type="date"].nr-custom-date-desktop {
  max-width:100%;
  padding:8px 10px;
  direction:ltr;
  text-align:left;
}
.music-report.ntn-visual .nr-custom-range input[type="date"].nr-custom-date-desktop::-webkit-calendar-picker-indicator {
  opacity:0;
}
.music-report.ntn-visual .nr-date-picker {
  display:grid;
  width:38px;
  min-width:38px;
  min-height:38px!important;
  flex:0 0 38px;
  place-items:center;
  padding:6px!important;
  font-size:16px!important;
  line-height:1;
  white-space:nowrap!important;
}
.music-report.ntn-visual .nr-album-details,
.music-report.ntn-visual .nr-missing { margin-top:9px; color:var(--ntn-ui-muted); font-size:11px; line-height:1.7; }
.music-report.ntn-visual .nr-album-details summary,
.music-report.ntn-visual .nr-missing summary { color:var(--ntn-ui-accent); cursor:pointer; }
.music-report.ntn-visual :is(table,pre) { max-width:100%; }
.music-report.ntn-visual pre { overflow-wrap:anywhere; white-space:pre-wrap; }

/* Topster */
.music-report.ntn-visual .tp-controls { display:flex; flex-direction:column; gap:9px; margin-bottom:12px; }
.music-report.ntn-visual .tp-row { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
.music-report.ntn-visual .tp-label { flex:0 0 74px; font-size:.76em; font-weight:700; }
.music-report.ntn-visual .tp-choices { display:flex; min-width:0; flex-wrap:wrap; gap:6px; }
.music-report.ntn-visual .tp-status { min-height:1.4em; margin-bottom:8px; font-size:.78em; }
.music-report.ntn-visual .tp-preview { max-width:100%; min-height:80px; margin-bottom:12px; overflow:auto; }
.music-report.ntn-visual .tp-preview canvas { display:block; width:100%; height:auto; border:1px solid var(--ntn-ui-border); border-radius:6px; }

/* Janela de exportação, anexada ao body pelo próprio módulo */
.nr-export-overlay { position:fixed; inset:0; z-index:99999; display:flex; align-items:center; justify-content:center; overflow-y:auto; padding:18px; background:rgba(7,10,14,.84); backdrop-filter:blur(6px); }
.nr-export-dialog { width:min(100%,460px); padding:23px; border:1px solid #455160; border-radius:12px; background:#22272e; color:#e7ecf2; box-shadow:0 18px 65px rgba(0,0,0,.42); font-family:var(--font-interface); }
.nr-export-eyebrow { margin-bottom:12px; color:#8ca9c7; font-size:10px; font-weight:800; letter-spacing:1.7px; }
.nr-export-dialog h2 { margin:0; font-size:21px; font-weight:800; letter-spacing:-.025em; }
.nr-export-dialog p { margin:9px 0 20px; color:#abb8c6; font-size:13px; line-height:1.5; }
.nr-export-actions { display:grid; grid-template-columns:1fr 1fr; gap:9px; }
.nr-export-actions button { min-width:0; min-height:44px; padding:10px; border-radius:7px; font-size:12px; font-weight:750; white-space:normal; }
.nr-export-primary { border:1px solid #8ca9c7!important; background:#8ca9c7!important; color:#191d23!important; }
.nr-export-secondary { border:1px solid #455160!important; background:#191d23!important; color:#dbe4ef!important; }
.nr-export-actions button:disabled { opacity:.55; }
.nr-export-status { min-height:38px; margin-top:15px; padding:11px 12px; border:1px solid #39424d; border-radius:6px; background:#191d23; color:#b5c2cf; font-size:12px; line-height:1.45; overflow-wrap:anywhere; }
.nr-export-footer { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-top:15px; padding-top:13px; border-top:1px solid #39424d; }
.nr-export-footer span { min-width:0; overflow:hidden; color:#8795a5; font-size:11px; text-overflow:ellipsis; white-space:nowrap; }
.nr-export-footer button { flex-shrink:0; padding:7px 12px; border:1px solid #455160; border-radius:6px; background:transparent; color:#c9d4e0; cursor:pointer; }
.music-report.ntn-visual .nr-export-copy { border-color:var(--ntn-ui-border)!important; background:var(--ntn-ui-surface)!important; color:#dce6f0!important; }
.music-report.ntn-visual .nr-export-copy:hover { border-color:var(--ntn-ui-accent)!important; }

/* Responsividade e movimento reduzido */
@media (max-width:700px) {
  .music-report.ntn-visual .hero { align-items:stretch; flex-direction:column; }
  .music-report.ntn-visual .export-button { width:100%; }
  .music-report.ntn-visual .stats { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .music-report.ntn-visual .grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .music-report.ntn-visual .tp-label { flex-basis:100%; }
}
@media (max-width:650px) {
  .music-report.ntn-visual { padding:16px 12px 24px!important; }
  .music-report.ntn-visual button { min-height:44px!important; }
  .music-report.ntn-visual :is(input:not([type=checkbox]):not([type=radio]):not([type=range]),select) { min-height:42px; }
}
@media (max-width:600px) {
  .music-report.ntn-visual .hero { gap:9px; }
  .music-report.ntn-visual .hero-actions { justify-content:flex-start; }
  .music-report.ntn-visual .hero-actions button { flex:1 1 125px; }
  .music-report.ntn-visual .bar-row { grid-template-columns:95px minmax(0,1fr) 48px; }
}
@media (max-width:460px) {
  .nr-export-dialog { padding:18px; }
  .nr-export-actions { grid-template-columns:1fr; }
  .music-report.ntn-visual .hero-actions { width:100%; }
  .music-report.ntn-visual .hero-actions button { flex:1 1 auto; }
}
@media (max-width:430px) {
  .music-report.ntn-visual .grid { grid-template-columns:1fr; }
  .music-report.ntn-visual .row-cover,
  .music-report.ntn-visual .artist-cover { width:58px; height:58px; flex-basis:58px; }
}
@media (prefers-reduced-motion:reduce) {
  .music-report.ntn-visual *,
  .music-report.ntn-visual *::before,
  .music-report.ntn-visual *::after { animation-duration:.01ms!important; animation-iteration-count:1!important; transition-duration:.01ms!important; scroll-behavior:auto!important; }
}
/* NTN VISUAL — END */
`;

// ============================================================
// COMPONENTES
// ============================================================

function addStyles(root) {
  const style = root.createEl("style");
  style.textContent = CSS;
}

function panel(root, title, subtitle) {
  const box = root.createDiv({ cls: "panel" });

  if (title) box.createDiv({ cls: "section-title", text: title });
  if (subtitle) box.createDiv({ cls: "section-subtitle", text: subtitle });

  return box;
}

function addImage(root, url, cls, recover) {
  const valid = validImage(url);

  if (!valid) return null;

  const img = root.createEl("img", { cls });

  img.src = valid;
  img.loading = "lazy";
  img.onerror = async () => {
    failedImageUrls.add(img.src);
    try{
      const next=validImage(recover?await recover():"");
      if(next&&img.isConnected){img.src=next;return;}
    }catch(_){}
    img.remove();
  };

  return img;
}

function stat(root, value, label) {
  const box = root.createDiv({ cls: "stat" });

  box.createDiv({ cls: "stat-value", text: String(value) });
  box.createDiv({ cls: "stat-label", text: label });
}

function badge(root, text) {
  root.createSpan({ cls: "badge", text: String(text) });
}

// ============================================================
// VISÃO GERAL
// ============================================================

function renderOverview(root, data) {
  const stats = root.createDiv({ cls: "stats" });

  stat(stats, data.scrobbles.length, "Scrobbles");
  stat(stats, data.artists.length, "Artistas");
  stat(stats, data.tracks.length, "Faixas");
  stat(stats, data.releases.length, "Lançamentos");

  const summary = panel(root, "Resumo da escuta", "Principais números do período");

  const list = summary.createDiv({ cls: "artist-list" });

  const items = [
    ["Artista mais ouvido", data.artists[0]?.[0] || "—"],
    ["Faixa mais ouvida", data.tracks[0] ? `${data.tracks[0].artist} — ${data.tracks[0].name}` : "—"],
    ["Álbum mais ouvido", data.albums[0] ? `${data.albums[0].artist} — ${data.albums[0].album}` : "—"],
    ["Tempo estimado", formatEstimatedMinutes(data.listening.estimated)],
    ["Durações conhecidas",`${data.listening.known} reproduções · ${pct(data.listening.coverage)} de cobertura`],
    ["Durações estimadas",`${data.listening.unknown} reproduções · 3 min por reprodução`]
  ];

  for (const [label, value] of items) {
    const row = list.createDiv({ cls: "row" });
    const info = row.createDiv({ cls: "row-info" });

    info.createDiv({ cls: "row-subtitle", text: label });
    info.createDiv({ cls: "row-title", text: value });
  }

  summary.createDiv({cls:"section-subtitle",text:"O total estima a escuta pela duração das faixas. O registro de uma reprodução não comprova execução integral."});
  renderActivity(root,data);
  renderEvolution(root, data);
}

// ============================================================
// EVOLUÇÃO
// ============================================================

function renderEvolution(root, data) {
  const box = panel(root, "Evolução da escuta", "Scrobbles ao longo do período");

  if (!data.evolution.length) {
    box.createDiv({ cls: "empty", text: "Sem dados." });
    return;
  }

  const max = Math.max(...data.evolution.map(x => x[1]));

  const bars = box.createDiv({ cls: "bars" });

  for (const [label, value] of data.evolution) {
    const row = bars.createDiv({ cls: "bar-row" });

    row.createDiv({ cls: "bar-name", text: label });

    const bg = row.createDiv({ cls: "bar-bg" });
    const fill = bg.createDiv({ cls: "bar-fill" });

    fill.style.width = `${(value / max) * 100}%`;

    row.createDiv({ cls: "bar-value", text: Number(value).toLocaleString("pt-BR") });
  }
}

// ============================================================
// ARTISTAS
// ============================================================

function renderArtists(root, data) {
  const box = panel(root, "Artistas mais ouvidos", "Principais artistas do período");

  const list = box.createDiv({ cls: "artist-list" });

  for (let i = 0; i < Math.min(data.artists.length, 30); i++) {
    const [artist, count] = data.artists[i];

    const row = list.createDiv({ cls: "row" });

    const photo=validImage(data.artistImages[artistKey(artist)]);
    const fallback=bestAlbumOf(data,artist);
    const image=photo||fallback?.image;
    const source=spotifyArtistCache[artistKey(artist)];
    const linked=photo&&source?.images?.some(item=>item.url===photo)&&/^https:\/\/open\.spotify\.com\/artist\//.test(source.url||"");
    const picture=linked?row.createEl("a",{attr:{"aria-label":"Abrir "+artist+" no Spotify"}}):row;
    if(linked){picture.href=source.url;picture.target="_blank";picture.rel="noopener noreferrer";}
    addImage(picture,image,"artist-cover",async()=>fallback?.image||"");

    const info = row.createDiv({ cls: "row-info" });

    info.createDiv({ cls: "row-title", text: artist });
    info.createDiv({ cls: "row-subtitle", text: `${count} scrobbles${!photo&&fallback?.image ? " · capa de "+fallback.album : ""}` });
    row.createDiv({ cls: "row-count", text: `#${i + 1}` });
  }
}

// ============================================================
// MÚSICAS
// ============================================================

function renderTracks(root, data) {
  const box = panel(root, "Faixas mais ouvidas", "Capas disponíveis para as faixas do período");

  const list = box.createDiv({ cls: "track-list" });

  for (const track of data.tracks.slice(0, 30)) {
    const row = list.createDiv({ cls: "row" });

    addImage(row,track.image,"row-cover",async()=>{
      const release=data.releases.find(item=>item.key===releaseIdentity(track))||
        {...track,key:releaseIdentity(track)};
      const image=await resolveReportCover({...release,image:""},data.library)||await resolveTrackArtwork(track);
      if(image)track.image=image;
      return image;
    });

    const info = row.createDiv({ cls: "row-info" });

    info.createDiv({ cls: "row-title", text: track.name });
    info.createDiv({ cls: "row-subtitle", text: track.artist });

    row.createDiv({ cls: "row-count", text: String(track.count) });
  }
}

// ============================================================
// ÁLBUNS
// ============================================================

function renderAlbums(root, data) {
  const box = panel(root, "Álbuns e lançamentos", "Principais lançamentos ouvidos");

  const grid = box.createDiv({ cls: "grid" });

  const releases = [...data.releases]
    .sort((a, b) => b.scrobbles - a.scrobbles)
    .filter(x => x.album && x.type !== "single")
    .slice(0, 24);

  for (const release of releases) {
    const card = grid.createDiv({ cls: "card" });

    addImage(card, release.image, "cover");

    const body = card.createDiv({ cls: "card-body" });

    body.createDiv({ cls: "card-title", text: release.album });
    body.createDiv({ cls: "card-subtitle", text: release.artist });

    const meta = body.createDiv({ cls: "card-meta" });

    badge(meta, `${release.scrobbles} plays`);
    badge(meta, `${release.distinctTracks} faixas`);
    badge(meta, release.interaction === "complete" ? "Sessão completa" : release.interaction);
    const details=body.createEl("details",{cls:"nr-album-details"});
    details.createEl("summary",{text:"Detalhes da escuta"});
    const best=release.bestSession;
    const distinctInSession=best ? new Set(best.tracks.map(t=>trackKey(t.artist,t.name))).size : 0;
    details.createDiv({text:`Sessões: ${release.sessions.length} · Maior sessão: ${distinctInSession} faixas distintas`});
    details.createDiv({text:release.officialTrackCount ? `Cobertura da maior sessão: ${Math.round(100*distinctInSession/release.officialTrackCount)}%` : "Cobertura oficial: metadados indisponíveis"});
  }
}

// ============================================================
// ACERVO
// ============================================================

// ============================================================
// GÊNEROS
// ============================================================

function renderGenres(root, data) {
  const box = panel(root, "Gêneros", "Reproduções distribuídas proporcionalmente entre gêneros conhecidos; dados ausentes aparecem separadamente");

  const status=data.genreStatus||data.genres.status;
  if(status?.state==="loading"){
    box.createDiv({cls:"empty",text:"Carregando gêneros..."});
    return;
  }
  if(status?.message)box.createDiv({cls:"section-subtitle",text:status.message});
  if(status?.state==="unavailable"||status?.state==="partial"){
    const retry=box.createEl("button",{text:"Tentar novamente"});
    retry.onclick=async()=>{
      retry.disabled=true;
      data.genreStatus={state:"loading"};
      renderTab(root,data);
      const genres=await loadGenres(data.artists,data.scrobbles,()=>root.isConnected);
      if(!root.isConnected)return;
      data.genres=genres;data.genreStatus=genres.status;
      renderTab(root,data);
    };
  }
  if(!data.genres.length)return;
  if(status?.state==="partial" && data.genres.every(([genre])=>genre==="Sem gênero identificado"))return;

  const max = data.genres[0][1];
  const total = data.scrobbles.length;

  const bars = box.createDiv({ cls: "bars" });

  for (const [genre, value] of data.genres) {
    const row = bars.createDiv({ cls: "bar-row" });

    row.createDiv({ cls: "bar-name", text: genre });

    const bg = row.createDiv({ cls: "bar-bg" });
    const fill = bg.createDiv({ cls: "bar-fill" });

    fill.style.width = `${(value / max) * 100}%`;

    row.createDiv({ cls: "bar-value", text: total > 0 ? `${(100 * value / total).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "0%" });
  }
}

// ============================================================
// INSIGHTS
// ============================================================

function renderActivity(root,data){
  const box=panel(root,"Padrões de escuta","Dias e horários no fuso local do dispositivo");
  const hours=new Array(24).fill(0),days=new Array(7).fill(0);
  for(const track of data.scrobbles){
    const date=new Date(track.uts*1000);
    hours[date.getHours()]++;
    days[(date.getDay()+6)%7]++;
  }
  const names=["Segunda","Terça","Quarta","Quinta","Sexta","Sábado","Domingo"];
  const day=Math.max(...days),hour=Math.max(...hours);
  const list=box.createDiv({cls:"artist-list"});
  for(const [label,value] of [
    ["Dia com mais escutas",day?names[days.indexOf(day)]+" · "+day:"—"],
    ["Horário de maior atividade",hour?String(hours.indexOf(hour)).padStart(2,"0")+":00 · "+hour:"—"]
  ]){
    const row=list.createDiv({cls:"row"});
    row.createDiv({cls:"row-info",text:label});
    row.createDiv({cls:"row-count",text:value});
  }
}

// ============================================================
// TABS

// ============================================================

function renderTab(root, data) {
  root.empty();

  if (state.tab === "overview") renderOverview(root, data);
  else if (state.tab === "artists") renderArtists(root, data);
  else if (state.tab === "tracks") renderTracks(root, data);
  else if (state.tab === "albums") renderAlbums(root, data);
  else if (state.tab === "topster") renderTopster(root, data);
  else if (state.tab === "genres") renderGenres(root, data);
  else renderOverview(root,data);
}

// ============================================================
// EXPORTAÇÃO — IMAGENS
// ============================================================

async function fetchImageForCanvas(url) {
  const valid = validImage(url);

  if (!valid) return null;

  try {
    const response = await window.requestUrl({ url: valid, method: "GET" });

    let blob = null;

    if (response.arrayBuffer) {
      blob = new Blob([response.arrayBuffer], {
        type: response.headers?.["content-type"] || ""
      });
    } else if (response.text) {
      const text = response.text;

      if (text.startsWith("data:image")) {
        const image = new Image();

        image.src = text;

        await new Promise(resolve => (image.onload = resolve));

        return image;
      }

      return null;
    }

    if (!blob) return null;

    const objectURL = URL.createObjectURL(blob);

    try {
      const image = new Image();

      image.src = objectURL;

      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
      });

      return image;
    } finally {
      URL.revokeObjectURL(objectURL);
    }
  } catch (error) {
    console.warn("Exportação — imagem:", valid, error);
    return null;
  }
}

// Cache de imagens já carregadas (Wrapped e Topster compartilham).
const imageCache = new Map();

function loadImage(url) {
  const valid = validImage(url);

  if (!valid) return Promise.resolve(null);

  if (!imageCache.has(valid)) {
    const promise = fetchImageForCanvas(valid).catch(error => { imageCache.delete(valid); throw error; });
    imageCache.set(valid, promise);
  }

  return imageCache.get(valid);
}

// Estatística 16x16 da imagem: cor média e desvio de luminosidade.
function imageStats(img) {
  if (!img) return null;
  if (img.__stats !== undefined) return img.__stats;

  let stats = null;

  try {
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 16;

    const x = c.getContext("2d", { willReadFrequently: true });

    x.drawImage(img, 0, 0, 16, 16);

    const d = x.getImageData(0, 0, 16, 16).data;
    const n = d.length / 4;

    let r = 0, g = 0, b = 0, lum = 0;

    for (let i = 0; i < d.length; i += 4) {
      r += d[i];
      g += d[i + 1];
      b += d[i + 2];
      lum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    }

    r /= n; g /= n; b /= n; lum /= n;

    let variance = 0;

    for (let i = 0; i < d.length; i += 4) {
      const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      variance += (l - lum) * (l - lum);
    }

    stats = { r, g, b, lum, stdev: Math.sqrt(variance / n) };
  } catch (_) {}

  try { img.__stats = stats; } catch (_) {}

  return stats;
}

// Imagem praticamente de uma cor só (ex.: foto de artista toda preta).
function isBlankImage(img) {
  const s = imageStats(img);

  return !!s && s.stdev < 6;
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;

  let h = 0;
  let s = 0;

  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));

    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;

    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  return [h, s, l];
}

// Matiz de destaque a partir da capa principal (padrão: laranja quente).
function themeFromImage(img) {
  let hue = 24;

  const s = img && !isBlankImage(img) ? imageStats(img) : null;

  if (s) {
    const [h, sat] = rgbToHsl(s.r, s.g, s.b);
    if (sat > 0.12) hue = h;
  }

  return {
    hue,
    accent: `hsl(${hue}, 78%, 66%)`,
    accentSoft: `hsla(${hue}, 78%, 66%, 0.55)`
  };
}

// Capa do álbum: Deezer em alta resolução (se ligado) ou imagem do ListenBrainz.
async function albumCoverImage(artist, album, fallbackUrl, hq = true) {
  if(validImage(fallbackUrl)){
    const preferred=hq ? fallbackUrl.replace(/-500\.jpg$/,"-1200.jpg") : fallbackUrl;
    const loaded=await loadImage(preferred);
    if(loaded)return loaded;
  }
  if (hq && album) {
    const url = await deezerAlbumCover(artist, album);

    if (url) {
      const img = await loadImage(url);
      if (img) return img;
    }
  }

  return loadImage(fallbackUrl);
}

function bestAlbumOf(data, artist) {
  return (
    data.releases
      .filter(r => r.album && (r.listens||[]).some(track=>trackHasArtist(track,artist)))
      .sort((a, b) => b.scrobbles - a.scrobbles)[0] || null
  );
}

// Foto do artista; se vier em branco/preta, usa a capa do álbum mais ouvido dele.
async function artistPhotoImage(artist, data) {
  const img = await loadImage(data.artistImages?.[artistKey(artist)]);

  if (img && !isBlankImage(img)) return img;

  const release = bestAlbumOf(data, artist);

  if (release) {
    const cover = await albumCoverImage(release.artist, release.album, release.image, false);
    if (cover) return cover;
  }

  return null;
}

async function runLimited(items, limit, worker) {
  let next = 0;

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (true) {
        const k = next++;

        if (k >= items.length) return;

        try {
          await worker(items[k], k);
        } catch (error) {
          console.warn(error);
        }
      }
    })
  );
}

// ============================================================
// EXPORTAÇÃO — PRIMITIVAS DE CANVAS
// ============================================================

const FONT = `system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;

const PAL = {
  bg: "#111113",
  card: "#1b1b1e",
  line: "rgba(255,255,255,0.10)",
  text: "#ffffff",
  muted: "#9b9ba3",
  faint: "#6d6d75"
};

function setFont(ctx, size, weight = 400) {
  ctx.font = `${weight} ${size}px ${FONT}`;
}

function setSpacing(ctx, px) {
  try { ctx.letterSpacing = `${px}px`; } catch (_) {}
}

function ellipsize(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;

  let lo = 0;
  let hi = text.length;

  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);

    if (ctx.measureText(text.slice(0, mid) + "…").width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }

  return text.slice(0, lo).trimEnd() + "…";
}

function drawText(ctx, text, x, y, o = {}) {
  const {
    size = 16,
    weight = 400,
    color = PAL.text,
    align = "left",
    spacing = 0,
    maxWidth = 0
  } = o;

  setFont(ctx, size, weight);
  setSpacing(ctx, spacing);

  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";

  let value = String(text ?? "");

  if (maxWidth) value = ellipsize(ctx, value, maxWidth);

  ctx.fillText(value, x, y);

  setSpacing(ctx, 0);
}

// A fonte precisa estar definida (setFont) antes de chamar.
function wrapLines(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];

  let current = "";

  for (let i = 0; i < words.length; i++) {
    const test = current ? `${current} ${words[i]}` : words[i];

    if (!current || ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (lines.length === maxLines - 1) {
        current = [current, ...words.slice(i)].join(" ");
        break;
      }

      lines.push(current);
      current = words[i];
    }
  }

  if (current) lines.push(current);

  return lines
    .slice(0, maxLines)
    .map(line => (ctx.measureText(line).width > maxWidth ? ellipsize(ctx, line, maxWidth) : line));
}

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawImageCover(ctx, image, x, y, width, height, radius = 0) {
  if (!image) return;

  const iw = image.naturalWidth || image.width;
  const ih = image.naturalHeight || image.height;

  if (!iw || !ih) return;

  const scale = Math.max(width / iw, height / ih);

  const sw = width / scale;
  const sh = height / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;

  ctx.save();

  if (radius > 0) {
    roundedRect(ctx, x, y, width, height, radius);
    ctx.clip();
  }

  ctx.drawImage(image, sx, sy, sw, sh, x, y, width, height);

  ctx.restore();
}

function hueFrom(text) {
  let h = 0;

  for (const c of String(text || "")) h = (h * 31 + c.charCodeAt(0)) % 360;

  return h;
}

function initials(text) {
  const words = String(text || "").replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean);

  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2)).toUpperCase();
}

// Quadro de reserva quando não existe imagem.
function drawPlaceholder(ctx, x, y, w, h, radius, label) {
  const hue = hueFrom(label);

  const g = ctx.createLinearGradient(x, y, x + w, y + h);

  g.addColorStop(0, `hsl(${hue}, 32%, 30%)`);
  g.addColorStop(1, `hsl(${hue}, 32%, 16%)`);

  roundedRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = g;
  ctx.fill();

  const size = Math.max(12, Math.min(w, h) * 0.34);

  drawText(ctx, initials(label), x + w / 2, y + h / 2 + size * 0.35, {
    size,
    weight: 800,
    color: "rgba(255,255,255,0.75)",
    align: "center"
  });
}

// Imagem ou quadro de reserva; radius >= w/2 gera círculo.
function drawPicture(ctx, img, x, y, w, h, radius, label) {
  if (img) drawImageCover(ctx, img, x, y, w, h, radius);
  else drawPlaceholder(ctx, x, y, w, h, radius, label);
}

function drawCard(ctx, x, y, w, h, radius = 20, fill = PAL.card, stroke = PAL.line) {
  roundedRect(ctx, x, y, w, h, radius);

  ctx.fillStyle = fill;
  ctx.fill();

  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function paintBackground(ctx, W, H, theme, base = PAL.bg) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(W, 900) * 0.95);

  glow.addColorStop(0, `hsla(${theme.hue}, 55%, 24%, 0.85)`);
  glow.addColorStop(1, `hsla(${theme.hue}, 55%, 12%, 0)`);

  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
}

// ============================================================
// EXPORTAÇÃO — DOWNLOAD
// ============================================================

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function isMobileReport() {
  return Boolean(app?.isMobile || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || ""));
}

function exportCanvasScale(W, H, preferred = 1) {
  const mobile = isMobileReport();
  const maxPixels = mobile ? CFG.mobileExportMaxPixels : CFG.exportMaxPixels;
  const maxSide = mobile ? CFG.mobileExportMaxSide : 8192;
  return Math.min(preferred, Math.sqrt(maxPixels / Math.max(1, W * H)),
    maxSide / Math.max(1, W), maxSide / Math.max(1, H));
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    try {
      if (!canvas.width || !canvas.height) throw new Error("Canvas vazio");
      if (typeof canvas.toBlob === "function") {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Falha ao codificar PNG")), "image/png");
      } else {
        const data = canvas.toDataURL("image/png");
        const bin = atob(data.split(",")[1]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        resolve(new Blob([bytes], { type: "image/png" }));
      }
    } catch (error) { reject(error); }
  });
}

// V3.5.1 estável — mantém os dois métodos que funcionaram no Android.
// A cópia também pode ser usada no computador sem modificar o download.
async function copyExportImage(blobOrPromise, unavailableMessage = "Este ambiente não disponibiliza a cópia de imagens.") {
  if (typeof navigator.clipboard?.write !== "function" || typeof globalThis.ClipboardItem !== "function")
    throw new Error(unavailableMessage);
  // Importante: iniciar a escrita diretamente no clique, sem awaits anteriores.
  const write = navigator.clipboard.write([new globalThis.ClipboardItem({ "image/png": blobOrPromise })]);
  await write;
}

function showMobileShareDialog(blob, filename) {
  const overlay = document.createElement("div");
  overlay.className = "nr-export-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Exportar imagem");
  const dialog = document.createElement("div");
  dialog.className = "nr-export-dialog";
  const eyebrow = document.createElement("div");
  eyebrow.className = "nr-export-eyebrow";
  eyebrow.textContent = "NOTE TO NOTE  /  EXPORTAÇÃO";
  const title = document.createElement("h2");
  title.textContent = "Imagem pronta";
  const hint = document.createElement("p");
  hint.textContent = "Escolha como usar seu PNG. A cópia não cria arquivos no cofre.";
  const actions = document.createElement("div");
  actions.className = "nr-export-actions";
  const status = document.createElement("div");
  status.className = "nr-export-status";
  status.setAttribute("role", "status");
  status.textContent = "A imagem está pronta para exportação.";
  const close = () => overlay.remove();
  const mk = (label, primary, handler) => {
    const button = document.createElement("button");
    button.textContent = label;
    button.className = primary ? "nr-export-primary" : "nr-export-secondary";
    button.addEventListener("click", handler);
    actions.appendChild(button);
    return button;
  };
  const copy = mk("Copiar imagem", true, async () => {
    copy.disabled = true;
    try {
      await copyExportImage(blob);
      status.textContent = "Imagem copiada! Cole em um aplicativo que aceite imagens.";
      new Notice("PNG copiado para a área de transferência", 2500);
    } catch (error) {
      status.textContent = `Não foi possível copiar: ${error?.message || String(error)}`;
      console.error("Relatório Musical — cópia:", error);
    } finally { copy.disabled = false; }
  });
  const external = mk("Abrir em outro app", false, async () => {
    external.disabled = true;
    let created = null;
    try {
      if (typeof app?.openWithDefaultApp !== "function") throw new Error("Abertura externa indisponível.");
      if (typeof app?.vault?.createBinary !== "function") throw new Error("Gravação de PNG indisponível.");
      // Método já validado no Android: não alterar o caminho nem a abertura.
      const dir = CFG.root+"/Exportacoes/Temporarios";
      if (!app.vault.getAbstractFileByPath("Musicas/Exportacoes")) await app.vault.createFolder("Musicas/Exportacoes");
      if (!app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
      const clean = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${dir}/${Date.now()}-${clean}`;
      created = await app.vault.createBinary(path, await blob.arrayBuffer());
      await app.openWithDefaultApp(created.path);
      status.textContent = "Imagem aberta no aplicativo externo. Use a opção de compartilhar ou salvar dele. Uma cópia permanece na pasta de exportações do acervo.";
    } catch (error) {
      status.textContent = `Não foi possível abrir: ${error?.message || String(error)}` + (created ? ` Arquivo mantido: ${created.path}` : "");
      console.error("Relatório Musical — abertura externa:", error);
    } finally { external.disabled = false; }
  });
  const footer = document.createElement("div");
  footer.className = "nr-export-footer";
  const filenameLabel = document.createElement("span");
  filenameLabel.textContent = filename;
  const closeButton = document.createElement("button");
  closeButton.textContent = "Fechar";
  closeButton.addEventListener("click", close);
  footer.append(filenameLabel, closeButton);
  dialog.append(eyebrow, title, hint, actions, status, footer);
  overlay.appendChild(dialog);
  overlay.addEventListener("click", event => { if (event.target === overlay) close(); });
  document.body.appendChild(overlay);
}
async function saveExportBlob(blob, filename) {
  if(!isMobileReport()) {downloadBlob(blob,filename);return {method:"download",path:filename};}
  showMobileShareDialog(blob,filename);
  return {method:"dialog",path:null};
}

function fmtShort(ts) {
  return new Date(ts * 1000)
    .toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })
    .replace(".", "");
}

function rangeText(bounds) {
  const a = new Date(bounds.from * 1000);
  const b = new Date(bounds.to * 1000);

  if (a.getFullYear() === b.getFullYear()) {
    return `${fmtShort(bounds.from)} – ${fmtShort(bounds.to)} de ${b.getFullYear()}`;
  }

  return `${fmtShort(bounds.from)} ${a.getFullYear()} – ${fmtShort(bounds.to)} ${b.getFullYear()}`;
}

function fileSlug(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9áéíóúãõç-]/gi, "");
}

// ============================================================
// EXPORTAÇÃO — WRAPPED: DADOS
// ============================================================

// Carrega o que o relatório normalmente busca em segundo plano.
async function ensureExportData(data) {
  if(data.enrichment)await data.enrichment;
  if(data.imagesReady)await data.imagesReady;
  if(data.genresReady)await data.genresReady;
  if(!(data.genres||[]).length)data.genres=await loadGenres(data.artists,data.scrobbles);
}

function buildWrappedModel(data) {
  const bounds = data.bounds;
  const total = data.scrobbles.length;

  const days = new Map();

  for (const s of data.scrobbles) {
    const d = new Date(s.uts * 1000);
    const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const e = days.get(k) || { count: 0, ts: s.uts };

    e.count++;
    days.set(k, e);
  }

  let peak = null;

  for (const e of days.values()) if (!peak || e.count > peak.count) peak = e;

  const daysInPeriod = Math.max(1, Math.ceil((bounds.to - bounds.from) / 86400));

  const albums = [...data.releases]
    .filter(r => r.album && r.type !== "single")
    .sort((a, b) => b.scrobbles - a.scrobbles);

  const countOf = key => data.releases.filter(r => r.interaction === key).length;

  const genres = (data.genres || []).slice(0, 6);

  return {
    bounds,
    range: rangeText(bounds),
    total,
    artistsCount: data.artists.length,
    tracksCount: data.tracks.length,
    releasesCount: data.releases.length,
    listening: data.listening.estimated,
    durationKnown:data.listening.known,
    durationUnknown:data.listening.unknown,
    activeDays: days.size,
    daysInPeriod,
    avgPerDay: total / daysInPeriod,
    peak,
    hero: albums[0] || null,
    albums: albums.slice(1, 1 + CFG.exportAlbumLimit),
    artists: data.artists.slice(0, CFG.exportArtistLimit),
    tracks: data.tracks.slice(0, CFG.exportTrackLimit),
    genres,
    genresTotal: total,
    evolution: data.evolution,
    complete: countOf("complete"),
    session: countOf("session"),
    exploration: countOf("exploration"),
    heard: data.catalog.heard,
    rate: data.catalog.rate
  };
}

async function loadWrappedAssets(m, data) {
  const assets = {
    heroCover: null,
    albumCovers: [],
    artistPhotos: [],
    trackCovers: []
  };

  const jobs = [];

  if (m.hero) {
    jobs.push(async () => {
      assets.heroCover = await albumCoverImage(m.hero.artist, m.hero.album, m.hero.image, true);
    });
  }

  m.albums.forEach((r, i) => {
    jobs.push(async () => {
      assets.albumCovers[i] = await albumCoverImage(r.artist, r.album, r.image, true);
    });
  });

  m.artists.forEach(([artist], i) => {
    jobs.push(async () => {
      assets.artistPhotos[i] = await artistPhotoImage(artist, data);
    });
  });

  m.tracks.forEach((t, i) => {
    jobs.push(async () => {
      assets.trackCovers[i] = await loadImage(t.image);
    });
  });

  await runLimited(jobs, 4, job => job());

  return assets;
}

// ============================================================
// EXPORTAÇÃO — WRAPPED: DESENHO
// ============================================================

function drawLabel(ctx, text, x, y, theme) {
  drawText(ctx, text, x, y + 14, { size: 14, weight: 800, color: PAL.muted, spacing: 2.5 });

  ctx.fillStyle = theme.accent;
  ctx.fillRect(x, y + 24, 32, 3);
}

function drawStatCard(ctx, x, y, w, h, value, label, theme) {
  drawCard(ctx, x, y, w, h, 18);

  drawText(ctx, value, x + 24, y + 58, { size: 40, weight: 800, maxWidth: w - 48 });
  drawText(ctx, label, x + 24, y + h - 22, {
    size: 12,
    weight: 700,
    color: PAL.muted,
    spacing: 1.5,
    maxWidth: w - 48
  });
}

function buildWrappedSections(m, a, theme, W, M, CW) {
  const S = [];
  const nf = n => Number(n).toLocaleString("pt-BR");

  // ---------------------------------------------------- CABEÇALHO
  S.push({
    h: 190,
    draw(ctx, y) {
      drawText(ctx, "RELATÓRIO MUSICAL", M, y + 24, { size: 16, weight: 800, color: theme.accent, spacing: 5 });
      drawText(ctx, periodLabel(), M, y + 106, { size: 88, weight: 800, maxWidth: CW });
      drawText(ctx, `${m.range}  ·  @${CFG.listenBrainzUser}  ·  ListenBrainz · tempo estimado`, M, y + 152, {
        size: 22,
        weight: 500,
        color: PAL.muted,
        maxWidth: CW
      });

      ctx.fillStyle = PAL.line;
      ctx.fillRect(M, y + 182, CW, 1);
    }
  });

  // ---------------------------------------------------- NÚMEROS
  S.push({
    h: 244,
    draw(ctx, y) {
      const w = (CW - 60) / 4;

      const row1 = [
        [nf(m.total), "SCROBBLES"],
        [nf(m.artistsCount), "ARTISTAS"],
        [nf(m.tracksCount), "FAIXAS"],
        [nf(m.releasesCount), "LANÇAMENTOS"]
      ];

      const row2 = [
        [formatEstimatedMinutes(m.listening), "TEMPO ESTIMADO"],
        [`${m.activeDays}/${m.daysInPeriod}`, "DIAS COM ESCUTA"],
        [m.avgPerDay.toFixed(1).replace(".", ","), "MÉDIA POR DIA"],
        [m.peak ? fmtShort(m.peak.ts) : "—", m.peak ? `DIA MAIS INTENSO · ${m.peak.count}` : "DIA MAIS INTENSO"]
      ];

      row1.forEach(([v, l], i) => drawStatCard(ctx, M + i * (w + 20), y, w, 112, v, l, theme));
      row2.forEach(([v, l], i) => drawStatCard(ctx, M + i * (w + 20), y + 132, w, 112, v, l, theme));
    }
  });

  // ---------------------------------------------------- DESTAQUES
  S.push({
    h: 204,
    draw(ctx, y) {
      drawLabel(ctx, "SEUS DESTAQUES", M, y, theme);

      const w = (CW - 20) / 2;
      const cy = y + 44;

      // artista #1
      const ta = m.artists[0];

      drawCard(ctx, M, cy, w, 160, 20);
      drawPicture(ctx, a.artistPhotos[0], M + 25, cy + 25, 110, 110, 55, ta ? ta[0] : "?");

      drawText(ctx, "ARTISTA #1", M + 160, cy + 54, { size: 13, weight: 800, color: PAL.muted, spacing: 2 });
      drawText(ctx, ta ? ta[0] : "—", M + 160, cy + 96, { size: 34, weight: 800, maxWidth: w - 184 });
      drawText(
        ctx,
        ta ? `${nf(ta[1])} scrobbles · ${pct(ta[1] / Math.max(1, m.total))} do total` : "—",
        M + 160,
        cy + 128,
        { size: 18, color: PAL.muted, maxWidth: w - 184 }
      );

      // faixa #1
      const tt = m.tracks[0];
      const x2 = M + w + 20;

      drawCard(ctx, x2, cy, w, 160, 20);
      drawPicture(ctx, a.trackCovers[0], x2 + 25, cy + 25, 110, 110, 14, tt ? tt.name : "?");

      drawText(ctx, "FAIXA #1", x2 + 160, cy + 54, { size: 13, weight: 800, color: PAL.muted, spacing: 2 });
      drawText(ctx, tt ? tt.name : "—", x2 + 160, cy + 96, { size: 30, weight: 800, maxWidth: w - 184 });
      drawText(ctx, tt ? tt.artist : "—", x2 + 160, cy + 128, { size: 19, color: PAL.muted, maxWidth: w - 184 });
      drawText(ctx, tt ? `${nf(tt.count)} scrobbles` : "", x2 + 160, cy + 150 - 2, {
        size: 14,
        weight: 700,
        color: theme.accent
      });
    }
  });

  // ---------------------------------------------------- ÁLBUM #1
  S.push({
    h: 384,
    draw(ctx, y) {
      drawLabel(ctx, "ÁLBUM MAIS OUVIDO", M, y, theme);

      const cy = y + 44;

      drawCard(ctx, M, cy, CW, 340, 24);

      const r = m.hero;

      if (!r) {
        drawText(ctx, "Nenhum álbum completo ouvido neste período.", M + 32, cy + 180, {
          size: 22,
          color: PAL.muted
        });
        return;
      }

      drawPicture(ctx, a.heroCover, M + 20, cy + 20, 300, 300, 16, r.album);

      const tx = M + 350;
      const tw = CW - 350 - 30;

      drawText(ctx, "ÁLBUM #1", tx, cy + 58, { size: 13, weight: 800, color: theme.accent, spacing: 2.5 });

      setFont(ctx, 46, 800);

      const lines = wrapLines(ctx, r.album, tw, 2);

      lines.forEach((line, i) => drawText(ctx, line, tx, cy + 108 + i * 52, { size: 46, weight: 800 }));

      drawText(ctx, r.artist, tx, cy + 108 + (lines.length - 1) * 52 + 44, {
        size: 26,
        color: PAL.muted,
        maxWidth: tw
      });

      const boxes = [
        [nf(r.scrobbles), "SCROBBLES"],
        [String(r.distinctTracks), "FAIXAS DIFERENTES"],
        [formatEstimatedMinutes(r.scrobbles * ESTIMATED_SECONDS_PER_SCROBBLE), "TEMPO ESTIMADO"]
      ];

      boxes.forEach(([v, l], i) => {
        const bx = tx + i * 196;
        const by = cy + 232;

        drawCard(ctx, bx, by, 180, 76, 14, PAL.bg, PAL.line);
        drawText(ctx, v, bx + 16, by + 38, { size: 28, weight: 800, maxWidth: 150 });
        drawText(ctx, l, bx + 16, by + 62, { size: 11, weight: 700, color: PAL.muted, spacing: 1.2, maxWidth: 150 });
      });

      // situação no acervo
      const label = r.inCatalog ? "NO ACERVO" : "FORA DO ACERVO";

      setFont(ctx, 13, 800);
      setSpacing(ctx, 1.5);

      const pw = ctx.measureText(label).width + 52;

      setSpacing(ctx, 0);

      const px = tx + 3 * 196 + 6;

      roundedRect(ctx, px, cy + 252, pw, 36, 18);
      ctx.fillStyle = r.inCatalog ? theme.accentSoft : "rgba(255,255,255,0.08)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px + 20, cy + 270, 5, 0, Math.PI * 2);
      ctx.fillStyle = r.inCatalog ? "#ffffff" : PAL.muted;
      ctx.fill();

      drawText(ctx, label, px + 36, cy + 275, { size: 13, weight: 800, spacing: 1.5 });
    }
  });

  // ---------------------------------------------------- TOP ARTISTAS / FAIXAS
  const rows = Math.max(m.artists.length, m.tracks.length, 1);

  S.push({
    h: 44 + rows * 86,
    draw(ctx, y) {
      const colW = (CW - 60) / 2;
      const xr = M + colW + 60;
      const maxArtist = m.artists[0] ? m.artists[0][1] : 1;

      drawLabel(ctx, "TOP ARTISTAS", M, y, theme);
      drawLabel(ctx, "TOP FAIXAS", xr, y, theme);

      m.artists.forEach(([artist, count], i) => {
        const ry = y + 44 + i * 86;

        drawText(ctx, `#${i + 1}`, M, ry + 40, { size: 16, weight: 800, color: PAL.faint });
        drawPicture(ctx, a.artistPhotos[i], M + 46, ry + 4, 64, 64, 32, artist);

        const tx = M + 128;

        drawText(ctx, artist, tx, ry + 30, { size: 22, weight: 800, maxWidth: colW - 128 });
        drawText(ctx, `${nf(count)} scrobbles`, tx, ry + 52, { size: 15, color: PAL.muted });

        ctx.fillStyle = "rgba(255,255,255,0.08)";
        roundedRect(ctx, tx, ry + 62, colW - 128, 5, 3);
        ctx.fill();

        ctx.fillStyle = i === 0 ? theme.accent : theme.accentSoft;
        roundedRect(ctx, tx, ry + 62, Math.max(8, (colW - 128) * (count / maxArtist)), 5, 3);
        ctx.fill();
      });

      m.tracks.forEach((t, i) => {
        const ry = y + 44 + i * 86;

        drawText(ctx, `#${i + 1}`, xr, ry + 40, { size: 16, weight: 800, color: PAL.faint });
        drawPicture(ctx, a.trackCovers[i], xr + 46, ry + 4, 64, 64, 10, t.name);

        const tx = xr + 128;

        drawText(ctx, t.name, tx, ry + 30, { size: 21, weight: 800, maxWidth: colW - 128 - 90 });
        drawText(ctx, t.artist, tx, ry + 54, { size: 15, color: PAL.muted, maxWidth: colW - 128 - 90 });
        drawText(ctx, `${nf(t.count)}×`, xr + colW, ry + 40, {
          size: 20,
          weight: 800,
          color: theme.accent,
          align: "right"
        });
      });
    }
  });

  // ---------------------------------------------------- ÁLBUNS EM DESTAQUE
  if (m.albums.length) {
    const n = m.albums.length;
    const s = Math.min(190, Math.floor((CW - (n - 1) * 20) / n));

    S.push({
      h: 44 + s + 104,
      draw(ctx, y) {
        drawLabel(ctx, "ÁLBUNS EM DESTAQUE", M, y, theme);

        m.albums.forEach((r, i) => {
          const x = M + i * (s + 20);
          const cy = y + 44;

          drawPicture(ctx, a.albumCovers[i], x, cy, s, s, 14, r.album);

          // selo de posição
          roundedRect(ctx, x + 10, cy + 10, 46, 28, 14);
          ctx.fillStyle = "rgba(0,0,0,0.7)";
          ctx.fill();

          drawText(ctx, `#${i + 2}`, x + 33, cy + 30, { size: 15, weight: 800, align: "center" });

          setFont(ctx, 16, 800);

          wrapLines(ctx, r.album, s, 2).forEach((line, li) =>
            drawText(ctx, line, x, cy + s + 26 + li * 20, { size: 16, weight: 800 })
          );

          drawText(ctx, r.artist, x, cy + s + 70, { size: 14, color: PAL.muted, maxWidth: s });
          drawText(ctx, `${nf(r.scrobbles)} scrobbles`, x, cy + s + 92, {
            size: 14,
            weight: 700,
            color: theme.accent
          });
        });
      }
    });
  }

  // ---------------------------------------------------- GÊNEROS / EVOLUÇÃO
  S.push({
    h: 44 + 300,
    draw(ctx, y) {
      const hasGenres = m.genres.length > 0;
      const gw = hasGenres ? (CW - 20) / 2 : 0;
      const ew = hasGenres ? gw : CW;
      const ex = hasGenres ? M + gw + 20 : M;
      const cy = y + 44;

      if (hasGenres) {
        drawLabel(ctx, "GÊNEROS", M, y, theme);
        drawCard(ctx, M, cy, gw, 300, 20);

        const maxG = m.genres[0][1];

        m.genres.forEach(([name, value], i) => {
          const ry = cy + 36 + i * 42;
          const bx = M + 28 + 190;
          const bw = gw - 56 - 190 - 64;

          drawText(ctx, name, M + 28, ry + 18, { size: 18, weight: 700, maxWidth: 180 });

          ctx.fillStyle = "rgba(255,255,255,0.08)";
          roundedRect(ctx, bx, ry + 6, bw, 12, 6);
          ctx.fill();

          ctx.fillStyle = i === 0 ? theme.accent : theme.accentSoft;
          roundedRect(ctx, bx, ry + 6, Math.max(10, bw * (value / maxG)), 12, 6);
          ctx.fill();

          drawText(ctx, pct(value / Math.max(1, m.genresTotal)), M + gw - 28, ry + 18, {
            size: 16,
            weight: 700,
            color: PAL.muted,
            align: "right"
          });
        });
      }

      drawLabel(ctx, "EVOLUÇÃO DA ESCUTA", ex, y, theme);
      drawCard(ctx, ex, cy, ew, 300, 20);

      const ev = m.evolution;

      if (!ev.length) {
        drawText(ctx, "Sem dados.", ex + 28, cy + 150, { size: 18, color: PAL.muted });
        return;
      }

      const max = Math.max(...ev.map(e => e[1]));
      const ch = 170;
      const cx0 = ex + 28;
      const cw = ew - 56;
      const gapBar = ev.length > 45 ? 1 : 3;
      const barW = Math.max(2, (cw - (ev.length - 1) * gapBar) / ev.length);
      const baseY = cy + 60 + ch;

      ev.forEach(([label, value], i) => {
        const bh = Math.max(3, (value / max) * ch);
        const bx = cx0 + i * (barW + gapBar);

        ctx.fillStyle = value === max ? theme.accent : theme.accentSoft;
        roundedRect(ctx, bx, baseY - bh, barW, bh, Math.min(3, barW / 2));
        ctx.fill();
      });

      drawText(ctx, ev[0][0], cx0, baseY + 30, { size: 14, color: PAL.muted });
      drawText(ctx, ev[ev.length - 1][0], cx0 + cw, baseY + 30, { size: 14, color: PAL.muted, align: "right" });
      drawText(ctx, `pico: ${nf(max)} por ${state.period === "year" ? "mês" : "dia"}`, cx0 + cw, cy + 40, {
        size: 14,
        weight: 700,
        color: PAL.muted,
        align: "right"
      });
    }
  });

  // ---------------------------------------------------- ACERVO / INSIGHTS
  S.push({
    h: 44 + 112,
    draw(ctx, y) {
      drawLabel(ctx, "SUA ESCUTA E O ACERVO", M, y, theme);

      const w = (CW - 60) / 4;

      const items = [
        [nf(m.complete), "ÁLBUNS COMPLETOS"],
        [nf(m.session), "SESSÕES DE ÁLBUM"],
        [nf(m.exploration), "EXPLORAÇÕES"],
        [`${nf(m.heard)} de ${nf(m.releasesCount)}`, `NO ACERVO · ${m.rate}`]
      ];

      items.forEach(([v, l], i) => drawStatCard(ctx, M + i * (w + 20), y + 44, w, 112, v, l, theme));
    }
  });

  return S;
}

// ============================================================
// EXPORTAÇÃO — WRAPPED
// ============================================================

async function exportWrapped(data, button, copyOnly = false) {
  const originalText = button.textContent;

  button.disabled = true;
  button.textContent = "⏳ Preparando dados...";

  const restore = delay =>
    setTimeout(() => {
      button.textContent = originalText;
      button.disabled = false;
    }, delay);

  try {
    await ensureExportData(data);

    const model = buildWrappedModel(data);

    button.textContent = "⏳ Carregando imagens...";

    const assets = await loadWrappedAssets(model, data);

    const theme = themeFromImage(assets.heroCover);

    button.textContent = "⏳ Montando imagem...";

    const W = CFG.exportWidth;
    const M = 80;
    const CW = W - 2 * M;

    const sections = buildWrappedSections(model, assets, theme, W, M, CW);

    const TOP = 70;
    const GAP = 48;
    const BOTTOM = 120;

    const H = TOP + sections.reduce((sum, s) => sum + s.h, 0) + GAP * (sections.length - 1) + BOTTOM;

    // limita o tamanho total em pixels (celulares têm limite de canvas)
    const scale = exportCanvasScale(W, H, CFG.exportScale);

    const canvas = document.createElement("canvas");

    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);

    const ctx = canvas.getContext("2d");

    ctx.scale(scale, scale);

    paintBackground(ctx, W, H, theme);

    let y = TOP;

    for (const section of sections) {
      section.draw(ctx, y);
      y += section.h + GAP;
    }

    // rodapé em espaço reservado
    ctx.fillStyle = PAL.line;
    ctx.fillRect(M, H - 78, CW, 1);

    drawText(ctx, `RELATÓRIO MUSICAL  ·  @${CFG.listenBrainzUser}`, M, H - 40, {
      size: 14,
      weight: 800,
      color: PAL.faint,
      spacing: 2
    });

    drawText(ctx, `ListenBrainz · ${data.collection.complete ? "período coletado" : "DADOS INCOMPLETOS"} · duração conhecida em ${pct(data.listening.coverage)}`, W - M, H - 40, {
      size: 14,
      weight: 500,
      color: PAL.faint,
      align: "right"
    });

    drawText(ctx,`Tempo estimado · ${model.durationKnown} reproduções com duração conhecida · ${model.durationUnknown} estimadas em 3 min · execução integral não comprovada`,
      M,H-18,{size:12,color:PAL.faint,maxWidth:CW});
    const blob = await canvasToBlob(canvas);

    if (!blob) throw new Error("Não foi possível gerar o PNG.");

    const saved = copyOnly ? (await copyExportImage(blob), {method:"copy"}) : await saveExportBlob(blob, `relatorio-musical-${fileSlug(rangeText(data.bounds))}.png`);

    if (saved.method === "cancelled") { button.textContent = "Exportação cancelada"; restore(1800); return; }
    button.textContent = saved.method === "copy" ? "✓ Imagem copiada" : "✓ Imagem exportada";

    restore(1800);
  } catch (error) {
    console.error("Relatório Musical V3 — exportação:", error);

    button.textContent = "⚠️ Erro na exportação";

    restore(2500);

    new Notice("Não foi possível gerar a imagem do Wrapped. Veja o console para mais detalhes.", 5000);
  }
}

// ============================================================
// TOPSTER — DADOS
// ============================================================

const TOPSTER_SOURCES = {
  albums: "Álbuns",
  artists: "Artistas",
  tracks: "Faixas"
};

const TOPSTER_THEMES = {
  dark: { bg: "#121214", text: "#ffffff", muted: "#9b9ba3", tile: "#1f1f23", line: "rgba(255,255,255,0.12)" },
  black: { bg: "#000000", text: "#ffffff", muted: "#8d8d95", tile: "#161616", line: "rgba(255,255,255,0.12)" },
  light: { bg: "#f3f1ec", text: "#141414", muted: "#6b6b70", tile: "#e1ded7", line: "rgba(0,0,0,0.12)" }
};

function buildTopsterItems(data, source) {
  if (source === "artists") {
    return data.artists.map(([artist, count]) => ({
      kind: "artist",
      title: artist,
      subtitle: "",
      artist,
      count
    }));
  }

  if (source === "tracks") {
    return data.tracks.map(t => ({
      kind: "track",
      title: t.name,
      subtitle: t.artist,
      artist: t.artist,
      count: t.count,
      imageUrl: t.image
    }));
  }

  return [...data.releases]
    .filter(r => r.album && r.type !== "single")
    .sort((a, b) => b.scrobbles - a.scrobbles)
    .map(r => ({
      kind: "album",
      title: r.album,
      subtitle: r.artist,
      artist: r.artist,
      album: r.album,
      count: r.scrobbles,
      imageUrl: r.image
    }));
}

async function resolveTopsterImages(items, opts, data, onProgress) {
  const out = new Array(items.length).fill(null);

  let done = 0;

  const limit = opts.hq ? CFG.deezerConcurrency : 6;

  await runLimited(items, limit, async (item, i) => {
    if (item.kind === "album") {
      out[i] = await albumCoverImage(item.artist, item.album, item.imageUrl, opts.hq);
    } else if (item.kind === "artist") {
      out[i] = await artistPhotoImage(item.title, data);
    } else {
      out[i] = await loadImage(item.imageUrl);
    }

    done++;
    onProgress(done, items.length);
  });

  return out;
}

// ============================================================
// TOPSTER — DESENHO
// ============================================================

function renderTopsterCanvas(items, images, opts, meta) {
  const T = TOPSTER_THEMES[opts.theme] || TOPSTER_THEMES.dark;

  const N = opts.size;
  const M = 70;
  const HEADER = 190;
  const FOOTER = 90;

  const gridPx = { 3: 1500, 4: 1600, 5: 1750, 7: 1750, 10: 1800 }[N] || 1700;
  const gap = opts.gap ? (N <= 5 ? 10 : 6) : 0;
  const cell = Math.floor((gridPx - gap * (N - 1)) / N);
  const gridW = cell * N + gap * (N - 1);

  // lista lateral
  const withList = opts.list === "side" && items.length > 0;
  const listFont = N <= 4 ? 30 : N <= 5 ? 26 : 20;
  const rowH = Math.round(listFont * 1.7);
  const colW = N <= 5 ? 600 : 440;
  const rowsPerCol = Math.max(1, Math.floor(gridW / rowH));
  const cols = withList ? Math.ceil(items.length / rowsPerCol) : 0;
  const listW = withList ? 60 + cols * colW : 0;

  const W = Math.max(1400, M * 2 + gridW + listW);
  const H = M + HEADER + gridW + FOOTER;

  const canvas = document.createElement("canvas");

  const scale = exportCanvasScale(W, H, 1);
  canvas.width = Math.max(1, Math.floor(W * scale));
  canvas.height = Math.max(1, Math.floor(H * scale));

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível neste dispositivo");
  ctx.scale(scale, scale);

  const theme = themeFromImage(images.find(Boolean) || null);

  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, W, H);

  if (opts.theme !== "black") {
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(W, 900) * 0.8);

    const alpha = opts.theme === "light" ? 0.22 : 0.7;

    glow.addColorStop(0, `hsla(${theme.hue}, 55%, ${opts.theme === "light" ? 70 : 24}%, ${alpha})`);
    glow.addColorStop(1, `hsla(${theme.hue}, 55%, ${opts.theme === "light" ? 70 : 12}%, 0)`);

    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }

  const accent = opts.theme === "light" ? `hsl(${theme.hue}, 70%, 40%)` : theme.accent;

  // cabeçalho
  drawText(ctx, "TOPSTER", M, M + 24, { size: 17, weight: 800, color: accent, spacing: 6 });
  drawText(ctx, `${TOPSTER_SOURCES[opts.source]} · ${periodLabel()}`, M, M + 98, {
    size: 60,
    weight: 800,
    color: T.text,
    maxWidth: W - 2 * M
  });
  drawText(ctx, `${meta.range}  ·  @${CFG.listenBrainzUser}  ·  ListenBrainz · tempo estimado`, M, M + 144, {
    size: 22,
    weight: 500,
    color: T.muted,
    maxWidth: W - 2 * M
  });

  // grade
  const gx = M;
  const gy = M + HEADER;
  const radius = gap ? 8 : 0;

  for (let i = 0; i < N * N; i++) {
    const x = gx + (i % N) * (cell + gap);
    const y = gy + Math.floor(i / N) * (cell + gap);
    const item = items[i];

    if (!item) {
      roundedRect(ctx, x, y, cell, cell, radius);
      ctx.fillStyle = T.tile;
      ctx.globalAlpha = 0.55;
      ctx.fill();
      ctx.globalAlpha = 1;
      continue;
    }

    drawPicture(ctx, images[i], x, y, cell, cell, radius, item.title);

    if (opts.counts) {
      const fs = Math.max(12, Math.min(26, Math.round(cell * 0.1)));
      const pad = Math.max(5, Math.round(cell * 0.04));

      setFont(ctx, fs, 800);

      const label = String(item.count);
      const pw = ctx.measureText(label).width + fs * 0.9;
      const ph = fs * 1.7;

      roundedRect(ctx, x + cell - pad - pw, y + cell - pad - ph, pw, ph, ph / 2);
      ctx.fillStyle = "rgba(0,0,0,0.68)";
      ctx.fill();

      drawText(ctx, label, x + cell - pad - pw / 2, y + cell - pad - ph / 2 + fs * 0.35, {
        size: fs,
        weight: 800,
        color: "#ffffff",
        align: "center"
      });
    }
  }

  // lista lateral
  if (withList) {
    const lx = gx + gridW + 60;
    const numW = listFont * 2;

    items.forEach((item, i) => {
      const col = Math.floor(i / rowsPerCol);
      const row = i % rowsPerCol;
      const x = lx + col * colW;
      const y = gy + row * rowH + listFont * 1.2;

      const label = item.subtitle ? `${item.subtitle} — ${item.title}` : item.title;
      const reserve = opts.counts ? listFont * 3 : 0;

      drawText(ctx, `${i + 1}`, x + numW, y, { size: listFont, weight: 800, color: T.muted, align: "right" });
      drawText(ctx, label, x + numW + 16, y, {
        size: listFont,
        weight: 600,
        color: T.text,
        maxWidth: colW - numW - 16 - 28 - reserve
      });

      if (opts.counts) {
        drawText(ctx, String(item.count), x + colW - 28, y, {
          size: listFont,
          weight: 700,
          color: accent,
          align: "right"
        });
      }
    });
  }

  // rodapé
  drawText(ctx, `RELATÓRIO MUSICAL  ·  @${CFG.listenBrainzUser}`, M, H - 38, {
    size: 15,
    weight: 800,
    color: T.muted,
    spacing: 2
  });

  drawText(ctx, `ListenBrainz · ${meta.complete ? "período coletado" : "DADOS INCOMPLETOS"} · duração conhecida em ${pct(meta.coverage)}`, W - M, H - 38, {
    size: 15,
    weight: 500,
    color: T.muted,
    align: "right"
  });

  drawText(ctx,"Estimativa baseada na duração das faixas; execução integral não comprovada.",M,H-16,
    {size:12,color:T.muted,maxWidth:W-2*M});
  return canvas;
}

// ============================================================
// TOPSTER — ABA
// ============================================================

let topsterToken = 0;

function renderTopster(root, data) {
  const token = ++topsterToken;

  let seq = 0;
  let currentCanvas = null;

  const box = panel(root, "Topster", "Grade com o que você mais ouviu no período, pronta para exportar");

  const controls = box.createDiv({ cls: "tp-controls" });
  const status = box.createDiv({ cls: "tp-status" });
  const preview = box.createDiv({ cls: "tp-preview" });
  const actions = box.createDiv({ cls: "tp-actions" });

  const exportButton = actions.createEl("button", {
    cls: "export-button",
    text: "🖼️ Exportar Topster (PNG)"
  });

  if (!isMobileReport()) {
    const copyButton = actions.createEl("button", {cls:"nr-export-copy", text:"Copiar imagem"});
    copyButton.onclick = async () => {
      if (!currentCanvas) { new Notice("Aguarde a prévia do Topster.", 2500); return; }
      copyButton.disabled = true;
      const old = copyButton.textContent;
      try {
        // Inicia a escrita no clique; ClipboardItem aceita a promessa do PNG.
        await copyExportImage(canvasToBlob(currentCanvas), "Clipboard de imagens indisponível.");
        copyButton.textContent = "✓ Copiado";
      } catch (error) { console.error("Topster — cópia:", error); new Notice(`Não foi possível copiar: ${error.message}`, 3500); }
      setTimeout(() => {copyButton.disabled=false;copyButton.textContent=old;},1600);
    };
  }

  const isCurrent = mySeq => token === topsterToken && mySeq === seq && root.isConnected;

  function choice(label, key, options) {
    const row = controls.createDiv({ cls: "tp-row" });

    row.createSpan({ cls: "tp-label", text: label });

    const wrap = row.createDiv({ cls: "tp-choices" });

    for (const [value, text] of options) {
      const button = wrap.createEl("button", { text });

      if (String(topsterOpts[key]) === String(value)) button.addClass("active");

      button.onclick = () => {
        topsterOpts[key] = typeof TOPSTER_DEFAULTS[key] === "number" ? Number(value) : value;
        saveTopsterOpts();

        [...wrap.children].forEach(c => c.removeClass("active"));
        button.addClass("active");

        refresh();
      };
    }
  }

  function toggles(label, defs) {
    const row = controls.createDiv({ cls: "tp-row" });

    row.createSpan({ cls: "tp-label", text: label });

    const wrap = row.createDiv({ cls: "tp-choices" });

    for (const [key, text] of defs) {
      const button = wrap.createEl("button", { text });

      if (topsterOpts[key]) button.addClass("active");

      button.onclick = () => {
        topsterOpts[key] = !topsterOpts[key];
        saveTopsterOpts();

        if (topsterOpts[key]) button.addClass("active");
        else button.removeClass("active");

        refresh();
      };
    }
  }

  choice("Fonte", "source", Object.entries(TOPSTER_SOURCES));
  choice("Tamanho", "size", [[3, "3×3"], [4, "4×4"], [5, "5×5"], [7, "7×7"], [10, "10×10"]]);
  choice("Lista", "list", [["side", "Lateral"], ["none", "Sem lista"]]);
  choice("Fundo", "theme", [["dark", "Escuro"], ["black", "Preto"], ["light", "Claro"]]);
  toggles("Opções", [["counts", "Contagens"], ["gap", "Espaçamento"], ["hq", "Capas HD"]]);

  async function refresh() {
    const mySeq = ++seq;

    currentCanvas = null;

    const opts = { ...topsterOpts };

    try {
      status.setText("Preparando...");

      if (opts.source === "artists" && !Object.keys(data.artistImages || {}).length) {
        data.artistImages = await loadArtistImages(data.artists,data.scrobbles);
        if (!isCurrent(mySeq)) return;
      }

      const items = buildTopsterItems(data, opts.source).slice(0, opts.size * opts.size);

      if (!items.length) {
        preview.empty();
        preview.createDiv({ cls: "empty", text: "Sem itens suficientes neste período." });
        status.setText("");
        return;
      }

      const images = await resolveTopsterImages(items, opts, data, (done, total) => {
        if (isCurrent(mySeq)) status.setText(`Carregando capas ${done}/${total}...`);
      });

      if (!isCurrent(mySeq)) return;

      const canvas = renderTopsterCanvas(items, images, opts, {
        complete:data.collection.complete,coverage:data.listening.coverage,
        range: rangeText(data.bounds)
      });

      currentCanvas = canvas;

      preview.empty();
      preview.appendChild(canvas);

      status.setText(
        `${items.length} de ${opts.size * opts.size} posições · ${canvas.width}×${canvas.height}px`
      );
    } catch (error) {
      console.error("Topster:", error);

      if (isCurrent(mySeq)) status.setText("Não foi possível montar o Topster. Veja o console.");
    }
  }

  exportButton.onclick = async () => {
    if (!currentCanvas) {
      new Notice("Aguarde a prévia terminar de carregar.", 3000);
      return;
    }

    const original = exportButton.textContent;

    exportButton.disabled = true;

    try {
      const blob = await canvasToBlob(currentCanvas);

      if (!blob) throw new Error("Não foi possível gerar o PNG.");

      const saved = await saveExportBlob(
        blob,
        `topster-${topsterOpts.source}-${topsterOpts.size}x${topsterOpts.size}-${fileSlug(rangeText(data.bounds))}.png`
      );


      exportButton.textContent = saved.method === "cancelled" ? "Exportação cancelada" : (saved.method === "preview" ? "✓ Prévia aberta" : "✓ Imagem exportada");
    } catch (error) {
      console.error("Topster — exportação:", error);

      exportButton.textContent = "⚠️ Erro na exportação";

      new Notice("Não foi possível exportar o Topster. Veja o console.", 4000);
    }

    setTimeout(() => {
      exportButton.textContent = original;
      exportButton.disabled = false;
    }, 1800);
  };

  refresh();
}

// ============================================================
// INTERFACE
// ============================================================

function render(root, data) {
  root.empty();

  root.addClass("music-report"); root.addClass("ntn-visual");

  addStyles(root);

  const hero = root.createDiv({ cls: "hero" });

  const heroMain = hero.createDiv({ cls: "hero-main" });

  heroMain.createEl("h1", { text: "RELATÓRIO MUSICAL" });

  heroMain.createDiv({ cls: "subtitle", text: `${periodLabel()} · ListenBrainz` });
  if(!data.collection.complete)heroMain.createDiv({cls:"section-subtitle",text:data.collection.warning || "Dados incompletos."});
  const refresh=heroMain.createEl("button",{text:"Atualizar dados"});
  refresh.onclick=()=>build(root,{force:true});

  // --------------------------------------------------------
  // BOTÃO DE EXPORTAÇÃO
  // --------------------------------------------------------

  const heroActions = hero.createDiv({cls:"hero-actions"});
  const exportButton = heroActions.createEl("button", {
    cls: "export-button",
    text: "🖼️ Exportar Wrapped"
  });

  exportButton.onclick = async () => {
    await exportWrapped(data, exportButton);
  };
  if (!isMobileReport()) {
    const copyButton = heroActions.createEl("button", {cls:"nr-export-copy",text:"Copiar imagem"});
    copyButton.onclick = async () => { await exportWrapped(data, copyButton, true); };
  }

  const cleanup = heroActions.createEl("button",{text:"Limpar temporários",cls:"nr-cleanup"});
  cleanup.onclick = async () => {
    const folder=app.vault.getAbstractFileByPath(CFG.root+"/Exportacoes/Temporarios");
    const files=(folder?.children||[]).filter(f=>/^\d{13}-.*\.png$/i.test(f.name));
    if(!files.length){new Notice("Nenhum PNG temporário encontrado.",3000);return;}
    const confirmed=window.confirm(`Excluir ${files.length} PNG(s) temporário(s) do Relatório? Esta ação não pode ser desfeita.`);
    if(!confirmed)return;
    let deleted=0;
    for(const f of files){try{await app.fileManager.trashFile(f);deleted++;}catch(e){console.warn("Limpeza de PNG",e);}}
    new Notice(`${deleted} arquivo(s) enviado(s) à lixeira.`,4000);
  };
  // --------------------------------------------------------
  // PERÍODOS
  // --------------------------------------------------------

  const periods = root.createDiv({ cls: "periods" });
  periods.setAttribute("aria-label", "Período do relatório");

  for (const [key, label] of Object.entries(PERIODS)) {
    const button = periods.createEl("button", { text: label });

    if (state.period === key) button.addClass("active");

    button.onclick = async () => {
      state.period = key;
      if (key === "custom" && (!state.customFrom || !state.customTo)) {
        const defaults = defaultCustomDateRange();
        state.customFrom = defaults.from;
        state.customTo = defaults.to;
      }
      localStorage.setItem(CFG.stateKey + ":period", key);

      await build(root);
    };
  }

  if (state.period === "custom") {
    const range = root.createDiv({cls:"nr-custom-range"});
    const desktopDatePickers = !isMobileReport();
    const createDateField = (inputLabel, pickerLabel) => {
      const field = desktopDatePickers ? range.createDiv({cls:"nr-date-field"}) : range;
      const input = field.createEl("input",{type:"date",attr:{"aria-label":inputLabel}});
      if (desktopDatePickers) {
        input.addClass("nr-custom-date-desktop");
        const picker = field.createEl("button",{
          cls:"nr-date-picker",
          text:"📅",
          attr:{type:"button","aria-label":pickerLabel}
        });
        picker.onclick = () => {
          try {
            if (typeof input.showPicker === "function") input.showPicker();
            else { input.focus(); input.click(); }
          } catch (_) {
            input.focus();
            input.click();
          }
        };
      }
      return input;
    };
    const start = createDateField("Data inicial", "Abrir calendário da data inicial");
    const end = createDateField("Data final", "Abrir calendário da data final");
    const today = new Date();
    const defaults = defaultCustomDateRange(today);
    start.value = state.customFrom || defaults.from;
    end.value = state.customTo || defaults.to;
    end.max = defaults.to; start.max = defaults.to;
    const apply = range.createEl("button",{text:"Aplicar período",cls:"nr-apply"});
    apply.onclick = async () => {
      const a=parseLocalDate(start.value),b=parseLocalDate(end.value);
      if (!a || !b || a>b || a>today) {new Notice("Confira as datas selecionadas.",3500);return;}
      state.customFrom=start.value;state.customTo=end.value;
      localStorage.setItem(CFG.stateKey+":customFrom",start.value);
      localStorage.setItem(CFG.stateKey+":customTo",end.value);
      await build(root);
    };
  }
  // --------------------------------------------------------
  // ABAS
  // --------------------------------------------------------

  const tabs = root.createDiv({ cls: "tabs" });

  const definitions = [
    ["overview", "Visão geral"],
    ["artists", "Artistas"],
    ["tracks", "Músicas"],
    ["albums", "Álbuns"],
    ["topster", "Topster"],
    ["genres", "Gêneros"]
  ];

  const content = root.createDiv();

  for (const [key, label] of definitions) {
    const button = tabs.createEl("button", { text: label });

    if (state.tab === key) button.addClass("active");

    button.onclick = () => {
      state.tab = key;

      localStorage.setItem(CFG.stateKey + ":tab", key);

      [...tabs.children].forEach(element => element.removeClass("active"));

      button.addClass("active");

      renderTab(content, data);
    };
  }

  renderTab(content, data);
}

// ============================================================
// BUILD
// ============================================================

const reportRun={};
const reportRuns=globalThis.__ntnReportRuns ||= new WeakMap();
reportRuns.set(dv.container,reportRun);
let reportBuildToken = 0;
async function build(root, {force = false} = {}) {
  const myBuildToken = ++reportBuildToken;
  root.empty();

  root.addClass("music-report"); root.addClass("ntn-visual");

  addStyles(root);

  root.createDiv({ cls: "loading", text: "⏳ Carregando relatório..." });

  try {
    // ====================================================
    // DADOS PRINCIPAIS
    // ====================================================

    const bounds = periodBounds(state.period);

    const active=()=>myBuildToken===reportBuildToken && reportRuns.get(root)===reportRun;
    const collection=await getScrobbles(bounds.from,bounds.to,{force,active});
    if(!active())return;
    const scrobbles=collection.tracks;
    const library=getLibrary();
    for(const track of scrobbles)track.image=localAlbumImage(track,library)||track.image;

    const catalog = buildCatalog(library);

    const counts = buildCounts(scrobbles);

    const sessions = groupSessions(scrobbles);

    const releases = analyzeReleases(scrobbles, sessions);

    for (const release of releases) {
      release.inCatalog = catalogHas(catalog, release.artist, release.album);
    }

    // ====================================================
    // OBJETO PRINCIPAL
    // ====================================================

    const data = {
      scrobbles,
      collection,
      bounds,
      period:state.period,
      sessions,
      library,
      releases,
      artists: counts.artists,
      tracks: counts.tracks,
      albums: counts.albums,
      artistImages: {},
      genres: [],
      genreStatus:{state:"loading"},
      evolution: evolution(scrobbles),
      listening: listeningTime(scrobbles),
      catalog: {
        total: library.length,
        heard: releases.filter(x => x.inCatalog).length,
        new: releases.filter(x => !x.inCatalog).length,
        rate: releases.length ? pct(releases.filter(x => x.inCatalog).length / releases.length) : "0%"
      }
    };

    // ====================================================
    // PRIMEIRO RENDER
    // ====================================================

    render(root, data);

    // ====================================================
    // CONTEÚDO DAS ABAS
    // ====================================================

    const content = root.querySelector(".music-report > div:last-child");

    const updateTab=()=>{
      if(!active()||!content?.isConnected)return;
      // Editing a Topster form must not be interrupted by enrichment.
      if(state.tab!=="topster")renderTab(content,data);
    };
    data.releasesReady=(async()=>{
      if(await enrichMissingAlbums(scrobbles,active)){
        if(!active())return;
        const revised=buildCounts(scrobbles);
        data.artists=revised.artists;data.albums=revised.albums;data.tracks=revised.tracks;
        data.sessions=groupSessions(scrobbles);
        data.releases=analyzeReleases(scrobbles,data.sessions);
        for(const release of data.releases)release.inCatalog=catalogHas(catalog,release.artist,release.album);
        data.catalog.heard=data.releases.filter(release=>release.inCatalog).length;
        data.catalog.new=data.releases.length-data.catalog.heard;
        data.catalog.rate=data.releases.length?pct(data.catalog.heard/data.releases.length):"0%";
        updateTab();
      }
      await enrichReleaseMetadata(data.releases,active);
      if(active())updateTab();
    })().catch(()=>{});
    data.enrichment=(async()=>{
      await data.releasesReady;
      if(!active())return;
      let lastDurationRender=0;
      await enrichDurations(scrobbles,active,()=>{
        data.listening=listeningTime(scrobbles);
        if(Date.now()-lastDurationRender>1000){lastDurationRender=Date.now();updateTab();}
      });
      if(!active())return;
      data.listening=listeningTime(scrobbles);
      updateTab();
    })().catch(()=>{});
    data.imagesReady=data.releasesReady.then(()=>active()?enrichImages(data,active,updateTab):null).catch(()=>{});
    loadArtistImages(data.artists,scrobbles,active,(key,image)=>{
      if(!active())return;
      data.artistImages[key]=image;
      if(state.tab==="artists")updateTab();
    }).then(images=>{
      if(!active())return;
      Object.assign(data.artistImages,images);
      if(state.tab==="artists")updateTab();
    }).catch(()=>{});
    data.genresReady=loadGenres(data.artists,scrobbles,active).then(genres=>{
      if(!active())return;
      data.genres=genres;
      data.genreStatus=genres.status;
      if(state.tab==="genres")updateTab();
    }).catch(()=>{});

  } catch (error) {
    if (myBuildToken !== reportBuildToken || reportRuns.get(root)!==reportRun) return;
    console.error("Relatório Musical V4: falha na geração.");

    root.empty();

    addStyles(root);

    const box = root.createDiv({ cls: "panel" });

    box.createDiv({ cls: "section-title", text: "Erro ao carregar o relatório" });

    box.createDiv({ cls: "section-subtitle", text: error?.message || String(error) });

    // Recuperação sem recarregar o Obsidian: os controles continuam acessíveis
    // mesmo quando as datas ou a consulta ao ListenBrainz são inválidas.
    const recovery = root.createDiv({ cls: "periods" });
    recovery.setAttribute("aria-label", "Escolher outro período após erro");
    for (const [key, label] of Object.entries(PERIODS)) {
      const button = recovery.createEl("button", { text: label });
      if (state.period === key) button.addClass("active");
      button.onclick = async () => {
        state.period = key;
        if (key === "custom") {
          const now = new Date();
          const from = parseLocalDate(state.customFrom);
          const to = parseLocalDate(state.customTo);
          if (!from || !to || from > to || from > now) {
            const defaults = defaultCustomDateRange(now);
            state.customFrom = defaults.from;
            state.customTo = defaults.to;
            localStorage.setItem(CFG.stateKey + ":customFrom", state.customFrom);
            localStorage.setItem(CFG.stateKey + ":customTo", state.customTo);
          }
        }
        localStorage.setItem(CFG.stateKey + ":period", key);
        await build(root);
      };
    }
    const retry = root.createDiv({ cls: "nr-custom-range" });
    retry.createEl("button", { cls: "nr-apply", text: "Tentar novamente" }).onclick = () => build(root,{force:true});
    if (state.period === "custom") {
      const hint = root.createDiv({ cls: "section-subtitle", text: "Se o intervalo personalizado estiver inválido, selecione Personalizado acima para restaurar as datas ou escolha outro período." });
    }
  }
}

// ============================================================
// EXECUÇÃO
// ============================================================

await build(dv.container);
```
