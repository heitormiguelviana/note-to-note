```dataviewjs
// ============================================================
// MONITOR LISTENBRAINZ → MEDIADB
// V1.4.0 — CATÁLOGO POR ÁLBUM E CAPAS INTEGRADAS
// ============================================================
// A fila e as sessões catalogadas são mantidas no dispositivo.
// O Monitor não lê nem altera "scrobbles" nas notas do catálogo.
// ============================================================

const CFG = {
  version: "1.4.0",

  // ========================================================
  // ========================================================
  // MONITOR
  // ========================================================

  pollMs: 45 * 1000,

  bootstrapLookbackHours: 72,
  maxRecentTracks: 6000,
  maxCatalogedSessions: 1000,
  coverRetryMs: 15 * 60 * 1000,

  pageSize: 1000,
  requestDelayMs: 1000,
  rateLimitRetries: 3,
  listenBrainzUserAgent: "NoteToNote/1.0 (Obsidian DataviewJS)",

  minSessionTracks: 2,

  maxSessionGapMinutes: 45,

  // ========================================================
  // OBSIDIAN
  // ========================================================

  musicRoot: "Musicas",
  centralPath: "Musicas/Central",

  stateKey: "central-scrobble-monitor-v126-stable",

  controllerKey: "__centralScrobbleMonitorV126Stable"
};


// ============================================================
// V1.28 — CARREGAMENTO DA CONFIGURAÇÃO DO INSTALADOR
// ============================================================
// Mantém stateKey e controllerKey originais para preservar
// fila, sessões processadas e demais dados já existentes.
// Não usa credenciais embutidas como fallback.

const MONITOR_CONFIG_PATH = "Musicas/Sistema/Configuracoes.json";
const MUSICBRAINZ_SOURCE_KEY = "ntn-musicbrainz-source-v1";
const MUSICBRAINZ_REQUIRED_VERSION = "1.2.1";
let monitorConfigError = "";
let musicBrainzService = null;

async function loadMusicalConfig() {
  try {
    const file = dv.app.vault.getAbstractFileByPath(MONITOR_CONFIG_PATH);

    if (!file || Array.isArray(file.children)) {
      throw new Error("Configuração não encontrada. Execute o Instalador Musical.");
    }

    const config = JSON.parse(await dv.app.vault.read(file));

    if (config?.schemaVersion !== 1) {
      throw new Error("Versão do arquivo de configuração não reconhecida.");
    }

    const enabled = config.listenbrainz?.enabled === true;
    const user = String(config.listenbrainz?.username ?? "").trim();
    const token = String(config.listenbrainz?.token ?? "").trim();
    const root = String(config.paths?.musicRoot ?? "").trim();
    const central = String(config.paths?.central ?? "").trim();

    if (!enabled) throw new Error("ListenBrainz está desabilitado nas Configurações.");
    if (!user) throw new Error("Nome de usuário ListenBrainz ausente nas Configurações.");

    const validPath = value =>
      !!value && !value.startsWith("/") &&
      !value.split("/").some(part => !part || part === "." || part === "..");

    if (!validPath(root) || !validPath(central) ||
        !central.startsWith(root + "/")) {
      throw new Error("Caminhos de músicas ou Central inválidos no instalador.");
    }

    CFG.listenBrainzUser = user;
    CFG.listenBrainzToken = token;
    CFG.musicRoot = root;
    CFG.centralPath = central;
    monitorConfigError = "";
  } catch (error) {
    CFG.listenBrainzUser = "";
    CFG.listenBrainzToken = "";
    monitorConfigError = error?.message || "Falha ao ler a configuração Musical.";
  }
}

await loadMusicalConfig();

function getObsidianRequest() {
  if (typeof requestUrl === "function") return requestUrl;
  if (typeof window !== "undefined" && typeof window.requestUrl === "function") return window.requestUrl;
  try {
    if (typeof require === "function") return require("obsidian").requestUrl;
  } catch (_) {}
  return null;
}

function supportsMusicBrainzVersion(version) {
  const [major,minor,patch] = String(version || "").split(".").map(Number);
  return major === 1 && (minor > 2 || (minor === 2 && patch >= 1));
}

// Optional shared enrichment: a missing/offline MusicBrainz service never blocks ListenBrainz.
try {
  const helperSource = localStorage.getItem(MUSICBRAINZ_SOURCE_KEY);
  // Rebind the installed source to the Obsidian transport in this Dataview view.
  const current=globalThis.NoteToNoteMusicBrainz;
  if (helperSource && (!supportsMusicBrainzVersion(current?.version) ||
      typeof current?.resolveListen!=="function" || typeof current?.coverArt!=="function")) {
    new Function("requestUrl", helperSource)(getObsidianRequest());
  }
  musicBrainzService = globalThis.NoteToNoteMusicBrainz || null;
  if (!supportsMusicBrainzVersion(musicBrainzService?.version) ||
      typeof musicBrainzService?.resolveListen !== "function" || typeof musicBrainzService?.coverArt !== "function") {
    musicBrainzService = null;
    console.warn("Note to Note: camada MusicBrainz ausente ou desatualizada; atualize os módulos pela Central de Configurações.");
  }
} catch (error) {
  console.warn("Note to Note: MusicBrainz compartilhado indisponível; Monitor seguirá com ListenBrainz.", error?.message || error);
}


// ============================================================
// ESTADO
// ============================================================

function createEmptyState() {
  return {
    version: CFG.version,

    running: false,
    initialized: false,

    queue: [],
    recentTracks: [],
    catalogedSessions: [],

    processedSessions: [],
    ignoredSessions: [],

    lastPollAt: null,
    listenBrainzCursorTs: null,
    listenBrainzListenIds: [],

    // V1.27 — preferência de visualização (não faz parte da fila)
    showCatalogedOnly: false,

    diagnostics: {
      lastFetchAt: null,
      lastFetchCount: 0,

      lastTrack: "",
      lastAlbum: "",
      lastArtist: "",
      musicBrainzMessage: "",

      lastSessionCount: 0,
      lastEligibleSessionCount: 0,
      lastNewSessionCount: 0,

      lastApiStatus: "Ainda não consultado",
      lastApiMessage: ""
    }
  };
}


function loadState() {
  try {
    const raw = localStorage.getItem(CFG.stateKey);

    if (!raw) {
      return createEmptyState();
    }

    const parsed = JSON.parse(raw);

    const base = createEmptyState();

    return {
      ...base,
      ...parsed,

      diagnostics: {
        ...base.diagnostics,
        ...(parsed.diagnostics || {})
      },

      queue: Array.isArray(parsed.queue)
        ? parsed.queue
        : [],

      recentTracks: Array.isArray(parsed.recentTracks) ? parsed.recentTracks : [],
      catalogedSessions: Array.isArray(parsed.catalogedSessions) ? parsed.catalogedSessions : [],

      processedSessions: Array.isArray(parsed.processedSessions)
        ? parsed.processedSessions
        : [],

      ignoredSessions: Array.isArray(parsed.ignoredSessions)
        ? parsed.ignoredSessions
        : [],

      listenBrainzListenIds: Array.isArray(parsed.listenBrainzListenIds)
        ? parsed.listenBrainzListenIds
        : [],

      // V1.27 — estado antigo sem o campo recebe o padrão (desligado)
      showCatalogedOnly: parsed.showCatalogedOnly === true
    };

  } catch (e) {
    return createEmptyState();
  }
}


let state = loadState();

function recentCutoff() {
  return Date.now() - CFG.bootstrapLookbackHours * 60 * 60 * 1000;
}


// ============================================================
// UTILIDADES GERAIS
// ============================================================

function now() {
  return Date.now();
}


function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}


function safeString(value) {

  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "string") {
    return value.trim();
  }

  if (typeof value === "number") {
    return String(value);
  }

  if (typeof value === "object") {

    if (typeof value["#text"] === "string") {
      return value["#text"].trim();
    }

    if (typeof value.name === "string") {
      return value.name.trim();
    }

    if (typeof value.title === "string") {
      return value.title.trim();
    }
  }

  return "";
}


function normalizeText(value) {

  return safeString(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/['"`´’]/g, "")
    .replace(/[‐-‒–—―]/g, "-")
    .replace(/[()[\]{}]/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}


// ============================================================
// NORMALIZAÇÃO DE EDIÇÕES
// ============================================================

function normalizeAlbumBase(value) {

  let s = safeString(value);

  if (!s) {
    return "";
  }

  s = s
    .replace(/\s+/g, " ")
    .trim();

  const patterns = [

    /\s*[\(\[]\s*deluxe(?:\s+edition)?\s*[\)\]]$/i,
    /\s*[\(\[]\s*expanded(?:\s+edition)?\s*[\)\]]$/i,
    /\s*[\(\[]\s*special(?:\s+edition)?\s*[\)\]]$/i,
    /\s*[\(\[]\s*limited(?:\s+edition)?\s*[\)\]]$/i,
    /\s*[\(\[]\s*anniversary(?:\s+edition)?\s*[\)\]]$/i,
    /\s*[\(\[]\s*collector(?:'s)?(?:\s+edition)?\s*[\)\]]$/i,
    /\s*[\(\[]\s*remaster(?:ed)?\s*[\)\]]$/i,
    /\s*[\(\[]\s*reissue\s*[\)\]]$/i,
    /\s*[\(\[]\s*bonus\s+tracks?\s*[\)\]]$/i,
    /\s*[\(\[]\s*extended(?:\s+edition)?\s*[\)\]]$/i,

    /\s*-\s*deluxe(?:\s+edition)?$/i,
    /\s*-\s*expanded(?:\s+edition)?$/i,
    /\s*-\s*special(?:\s+edition)?$/i,
    /\s*-\s*limited(?:\s+edition)?$/i,
    /\s*-\s*anniversary(?:\s+edition)?$/i,
    /\s*-\s*remaster(?:ed)?$/i,
    /\s*-\s*reissue$/i,
    /\s*-\s*bonus\s+tracks?$/i,
    /\s*-\s*extended(?:\s+edition)?$/i,

    /\s+deluxe(?:\s+edition)?$/i,
    /\s+expanded(?:\s+edition)?$/i,
    /\s+special(?:\s+edition)?$/i,
    /\s+limited(?:\s+edition)?$/i,
    /\s+anniversary(?:\s+edition)?$/i,
    /\s+remaster(?:ed)?$/i,
    /\s+reissue$/i,
    /\s+bonus\s+tracks?$/i,
    /\s+extended(?:\s+edition)?$/i
  ];

  // Remove sufixos encadeados (ex.: Deluxe Edition - Remastered).
  let previous;
  do {
    previous = s;
    for (const regex of patterns) s = s.replace(regex, "").trim();
  } while (s !== previous);

  return s;
}


function albumKey(album) {
  return normalizeText(
    normalizeAlbumBase(album)
  );
}


function artistKey(artist) {
  return normalizeText(artist);
}


function releaseKey(album, artist) {

  return `${artistKey(artist)}|||${albumKey(album)}`;
}


const MBID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

// Keep the existing fallback identity even when ListenBrainz adds a server mapping.
function normalizeListen(raw) {
  const meta = raw?.track_metadata;
  const info = meta?.additional_info || {};
  const legacyMapping = info.mbid_mapping || {};
  const mapping = meta?.mbid_mapping || legacyMapping;
  const track = safeString(meta?.track_name);
  const artist = safeString(meta?.artist_name);
  const submittedAlbum = safeString(meta?.release_name);
  const album = submittedAlbum || safeString(mapping.release_name);
  const seconds = Number(raw?.listened_at);
  const releaseMbid = safeString(info.release_mbid || mapping.release_mbid).toLowerCase();
  // The group and artwork in the mapping may refer to a different release.
  const submittedGroup = safeString(info.release_group_mbid).toLowerCase();
  const mappedGroup = safeString(mapping.release_group_mbid).toLowerCase();
  const mappingApplies = (submittedGroup && submittedGroup === mappedGroup) ||
    ((!info.release_mbid || !mapping.release_mbid ||
      releaseMbid === safeString(mapping.release_mbid).toLowerCase()) &&
      (!submittedGroup || !mappedGroup || submittedGroup === mappedGroup));
  const releaseGroupMbid = safeString(info.release_group_mbid || (mappingApplies && mapping.release_group_mbid)).toLowerCase();
  const legacyRecording = safeString(info.recording_mbid || legacyMapping.recording_mbid).toLowerCase();
  const recordingMbid = safeString(mapping.recording_mbid || legacyRecording).toLowerCase();
  const coverArtReleaseMbid = safeString(info.caa_release_mbid || (mappingApplies && mapping.caa_release_mbid)).toLowerCase();
  if (!track || !artist || (!album && !releaseMbid && !releaseGroupMbid && !recordingMbid) || !Number.isFinite(seconds) || seconds <= 0) return null;
  const listenId = safeString(raw?.listen_id || raw?.listen_uuid || raw?.uuid) ||
    [seconds, legacyRecording, normalizeText(track), normalizeText(artist), normalizeText(submittedAlbum)].join("|||");
  const caaId = safeString(mappingApplies && mapping.caa_id);
  const coverArtUrl = MBID_PATTERN.test(coverArtReleaseMbid) && /^\d+$/.test(caaId)
    ? `https://coverartarchive.org/release/${coverArtReleaseMbid}/${caaId}-250.jpg` : "";
  return {track, artist, album, timestamp:seconds * 1000, imageUrl:"", artistKey:artistKey(artist), albumKey:albumKey(album), listenId,
    recordingMbid, releaseMbid, releaseGroupMbid, coverArtReleaseMbid, coverArtUrl,
    artistMbids:Array.isArray(info.artist_mbids) ? info.artist_mbids : (mapping.artist_mbids || [])};
}

function listenBrainzResponseError(message, response) {
  const headers = response?.headers || {};
  const header = name => {
    if (typeof headers.get === "function") return safeString(headers.get(name));
    const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
    return safeString(entry?.[1]);
  };
  // Only keep the media type, never raw headers, URLs, tokens or response text.
  const contentType = header("content-type").split(";")[0].trim().toLowerCase();
  const mediaType = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(contentType)
    ? contentType : "não informado";
  const body = typeof response?.text === "string" ? response.text.trim() : "";
  let bodyType = "conteúdo não reconhecido";
  if (/^<!doctype\s+html|^<html(?:\s|>)/i.test(body)) bodyType = "HTML";
  else if (!body) bodyType = "vazio ou indisponível";
  else if (/^[{[]/.test(body)) bodyType = "JSON aparente";
  const status = response ? Number(response.status || 200) : null;
  const detail = response
    ? `HTTP ${status} · Content-Type: ${mediaType} · Corpo: ${bodyType}`
    : "Sem resposta HTTP acessível ao Monitor";
  const error = new Error(`${message} [${detail}]`);
  error.responseDiagnostic = detail;
  return error;
}

let lastListenBrainzRequestAt = 0;
async function listenBrainzRequest(url) {
  const wait = CFG.requestDelayMs - (Date.now() - lastListenBrainzRequestAt);
  if (wait > 0) await sleep(wait);
  const http = getObsidianRequest();
  if (typeof http !== "function") throw new Error("requestUrl do Obsidian não está disponível; consulta ao ListenBrainz cancelada para não enviar User-Agent anônimo.");
  const headers = {"User-Agent": CFG.listenBrainzUserAgent, "Accept":"application/json"};
  if (CFG.listenBrainzToken) headers.Authorization = "Token " + CFG.listenBrainzToken;
  lastListenBrainzRequestAt = Date.now();
  let response;
  for (let attempt=0;;attempt++) {
    try {
      const gate=globalThis.__ntnListenBrainzRequests ||= {pending:Promise.resolve(),at:0};
      const task=gate.pending.then(async()=>{
        const delay=gate.at+1000-Date.now();
        if(delay>0)await sleep(delay);
        gate.at=Date.now();
        return http({url,method:"GET",headers,throw:false});
      });
      gate.pending=task.catch(()=>{});
      response=await task;
    } catch (_) {
      throw listenBrainzResponseError("Falha no transporte da consulta ao ListenBrainz.", null);
    }
    const status = Number(response.status || 200);
    if (status !== 429 || attempt >= CFG.rateLimitRetries) break;
    const rawReset = response.headers?.["x-ratelimit-reset-in"] || response.headers?.["X-RateLimit-Reset-In"] || response.headers?.get?.("X-RateLimit-Reset-In");
    const seconds = Number(rawReset);
    await sleep(Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds * 1000) : 1000 * (attempt + 1));
    lastListenBrainzRequestAt = Date.now();
  }
  const status = Number(response.status || 200);
  if (status === 401) throw listenBrainzResponseError("ListenBrainz recusou a consulta. Verifique o usuário e, se configurado, o token.", response);
  if (status === 404) throw listenBrainzResponseError("Usuário ListenBrainz não encontrado.", response);
  if (status === 429) throw listenBrainzResponseError("Limite de requisições do ListenBrainz excedido.", response);
  if (status >= 500) throw listenBrainzResponseError("ListenBrainz indisponível.", response);
  if (status < 200 || status >= 300) throw listenBrainzResponseError("Erro na consulta ao ListenBrainz.", response);
  let data;
  try {
    // Obsidian exposes json as a getter, which can throw before fallback parsing.
    data = response.json;
    if (!data) data = JSON.parse(response.text);
  } catch (_) {
    throw listenBrainzResponseError("ListenBrainz enviou uma resposta inválida em vez de JSON.", response);
  }
  if (!data || !Array.isArray(data.payload?.listens)) throw listenBrainzResponseError("Resposta inválida do ListenBrainz: lista de listens ausente.", response);
  return data.payload.listens;
}

async function fetchRecentTracks(cursorTs, previouslySeen = [], recentTracks = []) {
  if (!CFG.listenBrainzUser) throw new Error(monitorConfigError || "ListenBrainz desabilitado ou usuário não configurado.");
  const nowSeconds = Math.floor(Date.now()/1000);
  const floorSeconds = cursorTs == null ? nowSeconds - CFG.bootstrapLookbackHours*3600 : Math.max(0, Math.floor(cursorTs/1000)-7200);
  let maxTs = nowSeconds;
  const seen = new Set(previouslySeen);
  const recent = new Map(recentTracks.map(track => [track.listenId, track]));
  const tracks = [];
  const updates = new Map();
  let maxListenedAt = cursorTs == null ? null : cursorTs/1000;
  while (maxTs > floorSeconds) {
    const url = new URL(`https://api.listenbrainz.org/1/user/${encodeURIComponent(CFG.listenBrainzUser)}/listens`);
    url.searchParams.set("count", String(CFG.pageSize));
    url.searchParams.set("max_ts", String(maxTs));
    const batch = await listenBrainzRequest(url.toString());
    if (!batch.length) break;
    let oldest = Infinity;
    for (const raw of batch) {
      const seconds = Number(raw?.listened_at);
      if (!Number.isFinite(seconds)) continue;
      oldest = Math.min(oldest, seconds);
      if (seconds < floorSeconds) continue;
      const item = normalizeListen(raw);
      if (!item) { state.diagnostics.lastApiMessage = "Alguns listens foram ignorados por metadados incompletos."; continue; }
      const buffered = recent.get(item.listenId);
      if (buffered) {
        // The server can map a previously unrecognized listen after its first fetch.
        const merged = {...buffered};
        mergeAlbumMetadata(merged, item);
        if (!merged.album && item.album) Object.assign(merged, {album:item.album, albumKey:item.albumKey});
        if (!merged.recordingMbid) merged.recordingMbid = item.recordingMbid;
        if (["album", "releaseMbid", "releaseGroupMbid", "coverArtReleaseMbid", "coverArtUrl", "recordingMbid"]
          .some(field => merged[field] && merged[field] !== buffered[field])) updates.set(item.listenId, merged);
      }
      if (buffered || seen.has(item.listenId)) continue;
      seen.add(item.listenId);
      tracks.push(item);
      maxListenedAt = Math.max(maxListenedAt || 0, seconds);
    }
    if (batch.length < CFG.pageSize || !Number.isFinite(oldest) || oldest <= floorSeconds || oldest >= maxTs) break;
    maxTs = oldest - 1;
  }
  tracks.sort((a,b)=>a.timestamp-b.timestamp);
  return {tracks, updates:[...updates.values()], maxListenedAt, listenIds:[...seen]};
}

function coverUrl(value) {
  try {
    const url = new URL(safeString(value));
    // CAA metadata can still reference Archive.org assets over HTTP.
    if (url.protocol === "http:" && /(^|\.)archive\.org$|^coverartarchive\.org$/i.test(url.hostname)) url.protocol = "https:";
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch (_) {}
  return "";
}

function mergeAlbumMetadata(target, source) {
  const sameRelease = !target.releaseMbid || !source.releaseMbid || target.releaseMbid === source.releaseMbid;
  const sameGroup = !target.releaseGroupMbid || !source.releaseGroupMbid || target.releaseGroupMbid === source.releaseGroupMbid;
  if (!sameGroup || !sameRelease) return;
  for (const field of ["releaseMbid", "releaseGroupMbid", "coverArtReleaseMbid", "coverArtUrl"]) {
    if (!target[field] && source[field]) target[field] = source[field];
  }
  const urls = [target.imageUrl, source.imageUrl, ...(target.coverAlternates || []), ...(source.coverAlternates || [])]
    .map(coverUrl).filter(Boolean);
  const [primary, ...alternates] = [...new Set(urls)];
  if (primary) {
    if (!target.imageUrl || (target.imageUrl === source.imageUrl && !target.coverSource)) {
      target.coverSource = source.coverSource || "";
      target.coverSourceUrl = source.coverSourceUrl || "";
    }
    target.imageUrl = primary;
    target.coverAlternates = alternates.slice(0, 4);
  }
}

// Alternative providers are consulted only when ListenBrainz/CAA has no cover URL.
let lastAlternativeCoverAt = 0;
const alternativeCoverCache = new Map();

function rememberAlternativeCover(key, result) {
  alternativeCoverCache.set(key, result);
  if (alternativeCoverCache.size > 300) alternativeCoverCache.delete(alternativeCoverCache.keys().next().value);
}

async function alternativeAlbumCover(album, artist, report) {
  const key = normalizeText(album) + "|||" + normalizeText(artist);
  if (alternativeCoverCache.has(key)) return alternativeCoverCache.get(key);
  const primaryArtist = safeString(artist).split(/\s*,\s*|\s+(?:feat\.?|ft\.?|featuring|with)\s+/i)[0];
  const exactMatch = (title, names) => normalizeText(title) === normalizeText(album) &&
    normalizeText(names[0]) === normalizeText(primaryArtist);
  const wait = 1000 - (Date.now() - lastAlternativeCoverAt);
  if (wait > 0) await sleep(wait);
  lastAlternativeCoverAt = Date.now();
  const http = getObsidianRequest();
  if (http) {
    try {
      const url = new URL("https://api.deezer.com/search/album");
      url.searchParams.set("q", `artist:"${primaryArtist.replace(/"/g, "")}" album:"${album.replace(/"/g, "")}"`);
      url.searchParams.set("limit", "5");
      const response = await http({url:url.toString(), method:"GET", throw:false});
      const status = Number(response.status || 200);
      if (status < 200 || status >= 300) throw new Error(`HTTP ${status}`);
      const data = response.json || JSON.parse(response.text);
      if (data.error) throw new Error("API " + (data.error.code || "indisponível"));
      if (!Array.isArray(data.data)) throw new Error("resposta inválida");
      const matches = data.data.filter(item => exactMatch(item.title, [item.artist?.name]));
      const imageUrl = matches.flatMap(item => [item.cover_big, item.cover_xl, item.cover_medium]).map(coverUrl).find(Boolean);
      if (imageUrl) {
        const result = {imageUrl, coverSource:"Deezer"};
        rememberAlternativeCover(key, result);
        report(`${album} — capa encontrada no Deezer.`);
        return result;
      }
      report(`${album} — Deezer sem correspondência exata de título e artista.`);
    } catch (error) {
      report(`Deezer: ${safeString(error?.message) || "falha de rede"}.`);
    }
  }
  const sdk = typeof window !== "undefined" ? window.spotifysdk : null;
  if (typeof sdk?.search !== "function") {
    report("Spotify indisponível; conecte o plugin Spotify API para buscar capas.");
    return null;
  }
  try {
    const response = await sdk.search(`album:"${album.replace(/"/g, "")}" artist:"${primaryArtist.replace(/"/g, "")}"`, ["album"], undefined, 10);
    const items = response?.albums?.items;
    if (!Array.isArray(items)) throw new Error("resposta inválida");
    const matches = items.filter(item => exactMatch(item.name, (item.artists || []).map(artist => artist.name)));
    const match = matches.find(item => item.images?.some(image => coverUrl(image.url)) &&
      /^https:\/\/open\.spotify\.com\/album\//.test(item.external_urls?.spotify || ""));
    if (!match) {
      report(`${album} — Spotify sem correspondência exata de título e artista.`);
      return null;
    }
    const result = {imageUrl:coverUrl(match.images.find(image => coverUrl(image.url)).url),
      coverSource:"Spotify", coverSourceUrl:match.external_urls.spotify};
    rememberAlternativeCover(key, result);
    report(`${album} — capa encontrada no Spotify.`);
    return result;
  } catch (error) {
    report(`Spotify: ${safeString(error?.message) || "falha na consulta"}.`);
    return null;
  }
}

async function enrichListenBrainzTracks(tracks, diagnostics = []) {
  const report = message => { if (!diagnostics.includes(message)) diagnostics.push(message); };
  if (!musicBrainzService) report("MusicBrainz indisponível; usando os metadados do ListenBrainz e do catálogo.");
  if (!tracks.length) return tracks;
  const groups = new Map();
  for (const track of tracks) {
    const key = track.releaseMbid || track.releaseGroupMbid ||
      (track.albumKey ? `${track.albumKey}|||${track.artistKey}` : (track.recordingMbid || track.listenId));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(track);
  }
  for (const group of groups.values()) {
    const sample = group.find(track => track.coverArtUrl) || group.find(track => track.imageUrl) || group[0];
    const metadata = {...sample};
    const mappedCover = coverUrl(sample.coverArtUrl);
    if (mappedCover) {
      const original = mappedCover.replace(/-250\.jpg$/, "");
      mergeAlbumMetadata(metadata, {imageUrl:mappedCover, coverAlternates:[original]});
    }
    if (musicBrainzService && (!sample.album || (!sample.releaseGroupMbid && !sample.coverArtReleaseMbid))) {
      try {
        const resolved = await musicBrainzService.resolveListen(sample);
        if (resolved.release?.match === "confirmed" && resolved.album) {
          mergeAlbumMetadata(metadata, resolved.album);
          metadata.album ||= resolved.album.title;
        } else if (resolved.release?.match === "ambiguous") {
          report("Correspondência MusicBrainz ambígua.");
        }
      } catch (error) {
        reportMusicBrainzError(error, "MusicBrainz", report);
      }
    }
    const releaseMbid = metadata.releaseMbid || metadata.coverArtReleaseMbid;
    const groupMbid = metadata.releaseGroupMbid;
    if (!releaseMbid) report(groupMbid ? "MBID de lançamento ausente; consultando a capa do grupo." : "MBID de lançamento ausente; capa não consultada.");
    if (musicBrainzService && !coverUrl(metadata.imageUrl)) {
      const lookups = [
        [metadata.releaseMbid, "release"],
        [metadata.coverArtReleaseMbid !== metadata.releaseMbid && metadata.coverArtReleaseMbid, "release"],
        [groupMbid, "release-group"]
      ].filter(([id]) => id);
      for (const [id, kind] of lookups) {
        try {
          const art = await musicBrainzService.coverArt(id, kind);
          if (!art.available || !art.front) {
            report(kind === "release" ? "Lançamento encontrado, mas sem capa frontal no Cover Art Archive." :
              "Grupo de lançamento sem capa frontal no Cover Art Archive.");
            continue;
          }
          const fronts = [art.front, ...(art.images || []).filter(image => image.front && image.approved)];
          const urls = fronts.flatMap(front => {
            const thumbs = front.thumbnails || {};
            return [thumbs["500"], thumbs["250"], thumbs.large, thumbs.small, front.image, thumbs["1200"]];
          }).map(coverUrl).filter(Boolean);
          if (!urls.length) {
            report("URL da capa inválida; imagem não aplicada.");
            continue;
          }
          mergeAlbumMetadata(metadata, {imageUrl:urls[0], coverAlternates:urls.slice(1)});
          break;
        } catch (error) {
          reportMusicBrainzError(error, "Cover Art Archive", report);
        }
      }
    }
    if (!coverUrl(metadata.imageUrl) && metadata.album && metadata.artist) {
      const fallback = await alternativeAlbumCover(metadata.album, metadata.artist, report);
      if (fallback) {
        mergeAlbumMetadata(metadata, fallback);
      }
    }
    if (metadata.imageUrl) report("Capa encontrada.");
    for (const track of group) {
      mergeAlbumMetadata(track, metadata);
      if (!track.album && metadata.album) {
        track.album = metadata.album;
        track.albumKey = albumKey(metadata.album);
      }
    }
  }
  return tracks;
}

function reportMusicBrainzError(error, service, report) {
  const detail = String(error?.message || "");
  const status = detail.match(/HTTP\s+\d{3}/i)?.[0];
  if (status) report(`Erro na API ${service} (${status}).`);
  else if (/indisponível|inválid|incomplet/i.test(detail)) report(`${service}: ${detail}`);
  else report(service === "MusicBrainz" ? "Erro de rede na API MusicBrainz." : "Erro de rede no Cover Art Archive.");
}

function renderCover(card, item) {
  const fallback = () => card.createDiv({cls:"mm-cover-empty",text:"Sem capa"});
  const noteCover = coverUrl(item.noteCover) || (/^app:\/\//.test(item.noteCover || "") ? item.noteCover : "");
  const urls = [...new Set([coverUrl(item.imageUrl), ...(item.coverAlternates || []).map(coverUrl), noteCover].filter(Boolean))];
  if (!urls.length) {
    fallback();
    return;
  }
  const img = card.createEl("img", {cls:"mm-cover"});
  img.alt = item.album;
  img.onerror = () => handleCoverImageError(img, urls, fallback);
  img.src = urls.shift();
  if (item.coverSource === "Spotify" && /^https:\/\/open\.spotify\.com\/album\//.test(item.coverSourceUrl || "")) {
    const link = card.createEl("a", {text:"Spotify"});
    link.href = item.coverSourceUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
}

function handleCoverImageError(image, remainingUrls, fallback) {
  const next = remainingUrls.shift();
  if (next) {
    image.src = next;
    return;
  }
  const message = "Capa encontrada, mas inacessível neste dispositivo.";
  state.diagnostics.musicBrainzMessage = message;
  const status = image.closest?.(".music-monitor-v126")?.querySelector?.(".mm-status-detail");
  if (status) status.textContent = message;
  image.remove();
  fallback();
}

function artistVariants(value) {
  const raw = safeString(value);
  const primary = raw.split(/\s+(?:feat\.?|ft\.?|featuring|with)\s+|\s*;\s*|\s*,\s*/i)[0];
  return [normalizeText(raw), normalizeText(primary)].filter(Boolean);
}

function artistsCompatibleCredits(a, b) {
  const left = artistVariants(a);
  const right = artistVariants(b);
  return left.some(credit => right.includes(credit));
}

function albumMatch(album, artist, ids, item, allowGroupEditions = false) {
  const sameRelease = ids.releaseMbid && ids.releaseMbid === item.releaseMbid;
  const sameGroup = ids.releaseGroupMbid && ids.releaseGroupMbid === item.releaseGroupMbid;
  if (ids.releaseGroupMbid && item.releaseGroupMbid && !sameGroup) return 0;
  if (sameRelease) return 4;
  if (ids.releaseMbid && item.releaseMbid && !(allowGroupEditions && sameGroup)) return 0;
  if (sameGroup) return 3;
  const base = albumKey(album);
  if (!base || base !== (item.baseKey || albumKey(item.album)) || !artistsCompatibleCredits(artist, item.artist)) return 0;
  if (normalizeText(album) === normalizeText(item.title || item.album)) return 2;
  return allowGroupEditions ? 1 : 0;
}

function groupIntoSessions(tracks) {

  const valid = tracks
    .filter(
      t =>
        t.artistKey &&
        t.albumKey &&
        t.timestamp
    )
    .sort(
      (a, b) => a.timestamp - b.timestamp
    );

  const active = [];

  const finished = [];
  const maxGap = CFG.maxSessionGapMinutes * 60000;

  for (const track of valid) {
    for (let i = active.length - 1; i >= 0; i--) {
      if (track.timestamp - active[i].lastTimestamp <= maxGap) continue;
      finished.push(...active.splice(i, 1));
    }

    let session = null;
    let bestScore = 0;
    for (const candidate of active) {
      const score = albumMatch(track.album, track.artist, track, candidate);
      if (score > bestScore || (score > 0 && score === bestScore && candidate.lastTimestamp > session.lastTimestamp)) {
        session = candidate;
        bestScore = score;
      }
    }


    if (!session) {

      session = {
        artist: track.artist,

        album: track.album,

        artistKey: track.artistKey,

        albumKey: track.albumKey,
        releaseMbid: track.releaseMbid || "",
        releaseGroupMbid: track.releaseGroupMbid || "",

        tracks: [],

        firstTimestamp: track.timestamp,

        lastTimestamp: track.timestamp,

        imageUrl: track.imageUrl || "",
        coverArtReleaseMbid: track.coverArtReleaseMbid || "",
        coverArtUrl: track.coverArtUrl || "",
        coverSource:track.coverSource || "",
        coverSourceUrl:track.coverSourceUrl || "",
        coverAlternates: track.coverAlternates || []
      };

      session.tracks.push(track);

      active.push(session);

      continue;
    }

    session.tracks.push(track);

    session.lastTimestamp = track.timestamp;
    mergeAlbumMetadata(session, track);
  }

  finished.push(...active);

  return finished.sort(
    (a, b) => a.firstTimestamp - b.firstTimestamp
  );
}


// ============================================================
// CATÁLOGO MEDIADB
// ============================================================

function getCatalogTitle(page) {

  if (!page) {
    return "";
  }

  const candidates = [
    page.title,
    page.Title,
    page.album,
    page.Album,
    page["Album Name"],
    page["album name"],
    page.releaseTitle,
    page["Release Title"]
  ];

  for (const value of candidates) {

    const result = safeString(value);

    if (result) {
      return result;
    }
  }

  return "";
}


function getCatalogArtists(page) {

  if (!page) {
    return [];
  }

  const candidates = [
    page.artists,
    page.artist,
    page.Artists,
    page.Artist,
    page["Album Artist"],
    page["Álbum Artist"]
  ];

  for (const value of candidates) {

    if (Array.isArray(value)) {

      const result = value
        .map(safeString)
        .filter(Boolean);

      if (result.length) {
        return result;
      }
    }

    const result = safeString(value);

    if (result) {
      return [result];
    }
  }

  return [];
}

function catalogMbid(page, aliases) {
  const wanted = new Set(aliases.map(value => String(value).toLowerCase().replace(/[^a-z0-9]/g, "")));
  const sources = [page, page?.file?.frontmatter].filter(value => value && typeof value === "object");
  for (const source of sources) {
    for (const [key, value] of Object.entries(source)) {
      if (!wanted.has(key.toLowerCase().replace(/[^a-z0-9]/g, ""))) continue;
      const result = Array.isArray(value) ? value.map(safeString).find(Boolean) : safeString(value);
      if (result) return result.replace(/^\[\[|\]\]$/g, "").trim().toLowerCase();
    }
  }
  return "";
}

function getCatalogMusicBrainzIds(page) {
  const ids = {
    releaseMbid: catalogMbid(page, [
      "musicbrainz_release_id", "musicbrainz_release_mbid", "musicbrainz release id",
      "musicbrainz release mbid", "musicbrainz_release", "release_mbid", "releaseMbid", "mb_releaseid"
    ]),
    releaseGroupMbid: catalogMbid(page, [
      "musicbrainz_release_group_id", "musicbrainz_release_group_mbid", "musicbrainz release group id",
      "musicbrainz release group mbid", "release_group_mbid", "releaseGroupMbid", "mb_releasegroupid"
    ])
  };
  // MediaDB's MusicBrainz API stores the release-group UUID in 'id'.
  const source = normalizeText(page.dataSource);
  const id = safeString(page.id).toLowerCase();
  const link = safeString(page.url).match(/^https?:\/\/(?:www\.)?musicbrainz\.org\/(release-group|release)\/([\da-f-]+)\/?(?:[?#].*)?$/i);
  if (link && MBID_PATTERN.test(link[2])) {
    const field = link[1].toLowerCase() === "release" ? "releaseMbid" : "releaseGroupMbid";
    ids[field] ||= link[2].toLowerCase();
  } else if (source === "musicbrainz api" && MBID_PATTERN.test(id)) {
    ids.releaseGroupMbid ||= id;
  }
  return ids;
}


function getCatalogImage(page, path) {
  const image = page.image;
  const remote = coverUrl(image);
  if (remote) return remote;
  const raw = safeString(image);
  const link = image?.path || raw.replace(/^!?\[\[|\]\]$/g, "").split("|")[0].trim();
  if (!link || /^(?:\w+:|\/)/.test(link)) return "";
  // MediaDB can also download images and write a vault link in the image field.
  const app = dv.app;
  const file = app?.metadataCache?.getFirstLinkpathDest(link, path);
  return file ? app.vault.getResourcePath(file) : "";
}

// V1.27 — arquivos internos que nunca contam como álbum catalogado:
// qualquer nota com "(ignore)" no nome (ex.: template(ignore).md)
function isIgnoredCatalogFile(fileName, path) {

  const name = (
    fileName ||
    String(path || "")
      .split("/")
      .pop()
      .replace(/\.md$/i, "")
  ).toLowerCase();

  return name.includes("(ignore)");
}


function getCatalogEntries() {

  const entries = [];

  const pages = dv.pages(`"${CFG.musicRoot}"`);

  for (const page of pages) {

    const path = safeString(page.file?.path);

    if (!path) {
      continue;
    }

    if (
      path === CFG.centralPath ||
      path.startsWith(CFG.centralPath + "/")
    ) {
      continue;
    }

    // V1.27 — ignora arquivos marcados com (ignore) no nome
    if (
      isIgnoredCatalogFile(
        safeString(page.file?.name),
        path
      )
    ) {
      continue;
    }

    let title = getCatalogTitle(page);

    let artists = getCatalogArtists(page);

    // Dataview's page.title is often just the filename. When it uses the
    // MediaDB "Album - Artist" convention, split it even though page.title
    // is populated; otherwise the full filename never matches the album.
    const fileName = safeString(page.file?.name);
    const fileTitle = fileName.replace(/\.md$/i, "");
    const separator = fileTitle.lastIndexOf(" - ");
    if (separator > 0 && normalizeText(title) === normalizeText(fileTitle)) {
      title = fileTitle.slice(0, separator).trim();
    }

    if (
      !title ||
      !artists.length
    ) {

      const fallbackSeparator = fileTitle.lastIndexOf(" - ");

      if (fallbackSeparator > 0) {

        const parsedTitle = fileTitle
          .slice(0, fallbackSeparator)
          .trim();

        const parsedArtist = fileTitle
          .slice(fallbackSeparator + 3)
          .trim();

        if (!title) {
          title = parsedTitle;
        }

        if (!artists.length) {
          artists = [parsedArtist];
        }
      }
    }

    const mbids = getCatalogMusicBrainzIds(page);
    if ((!title || !artists.length) && !mbids.releaseMbid && !mbids.releaseGroupMbid) {
      continue;
    }

    const artist = artists.join(", ");
    entries.push({
      title,
      artist,
      key: releaseKey(title, artist),
      baseTitle: normalizeAlbumBase(title),
      baseKey: albumKey(title),
      artistKey: artistKey(artist),
      ...mbids,
      imageUrl: getCatalogImage(page, path),
      path
    });
  }

  return entries;
}


// ============================================================
// VERIFICAÇÃO DO CATÁLOGO
// ============================================================

// V1.27 — mesma lógica de sempre, mas devolvendo a nota encontrada
// (ou null). isAlbumCataloged() passa a ser um atalho para ela.
function findCatalogedEntry(album, artist, catalog, ids = {}) {
  let best = null;
  let bestScore = 0;
  let ambiguous = false;
  for (const entry of catalog) {
    const score = albumMatch(album, artist, ids, entry, true);
    if (score > bestScore) {
      best = entry;
      bestScore = score;
      ambiguous = false;
    } else if (score > 0 && score === bestScore && score <= 2 && best.path !== entry.path) {
      ambiguous = true;
    }
  }
  return ambiguous ? null : best;
}

function isAlbumCataloged(album, artist, catalog, ids = {}) {

  return findCatalogedEntry(album, artist, catalog, ids) !== null;
}


// ============================================================
// IDENTIFICAÇÃO DE SESSÃO
// ============================================================

function makeSessionId(session) {

  return [
    session.artistKey,
    session.albumKey,
    session.firstTimestamp,
    session.lastTimestamp
  ].join("|||");
}


// ============================================================
// FILA
// ============================================================

function findQueueItem(session, queue) {
  // Prefer exact IDs over title matching when an older queue item lacks MBIDs.
  let best = null;
  let bestScore = 0;
  for (const item of queue) {
    const score = albumMatch(session.album, session.artist, session, item);
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}

function summarizeSession(session) {
  return {
    sessionId: makeSessionId(session),
    firstListenId: session.tracks[0]?.listenId || "",
    album: session.album,
    artist: session.artist,
    releaseMbid: session.releaseMbid || "",
    releaseGroupMbid: session.releaseGroupMbid || "",
    coverArtReleaseMbid: session.coverArtReleaseMbid || "",
    coverArtUrl: session.coverArtUrl || "",
    coverSource:session.coverSource || "",
    coverSourceUrl:session.coverSourceUrl || "",
    imageUrl: session.imageUrl || "",
    coverAlternates: session.coverAlternates || [],
    trackKeys: [...new Set(session.tracks.map(track => normalizeText(track.track)))],
    distinctTracks: new Set(session.tracks.map(track => normalizeText(track.track))).size,
    scrobbles: session.tracks.length,
    firstTimestamp: session.firstTimestamp,
    lastTimestamp: session.lastTimestamp
  };
}

function sameListeningSession(item, session, summary) {
  if (item.sessionId && item.sessionId === summary.sessionId) return true;
  if (item.firstListenId) return session.tracks.some(track => track.listenId === item.firstListenId);
  return item.firstTimestamp === summary.firstTimestamp &&
    albumMatch(session.album, session.artist, session, item) > 0;
}

function addToQueue(session, summary, targetState, existing = findQueueItem(summary, targetState.queue)) {
  if (existing) {
    mergeAlbumMetadata(existing, summary);
    if (sameListeningSession(existing, session, summary) &&
        (summary.scrobbles || 0) >= (existing.scrobbles || 0)) {
      for (const field of ["sessionId", "firstListenId", "trackKeys", "distinctTracks", "scrobbles", "firstTimestamp", "lastTimestamp"]) {
        existing[field] = summary[field];
      }
    }
    return false;
  }

  targetState.queue.push({
    ...summary,
    id: summary.firstListenId || summary.sessionId,
    addedAt: Date.now()
  });
  return true;
}

function removeQueueItem(id) {

  state.queue = state.queue.filter(
    item => item.id !== id
  );
}


function ignoreQueueItem(id) {

  const item = state.queue.find(
    x => x.id === id
  );

  if (!item) {
    return;
  }

  if (
    item.sessionId &&
    !state.ignoredSessions.includes(item.sessionId)
  ) {

    state.ignoredSessions.push(item.sessionId);
  }

  if (item.firstListenId) state.ignoredSessions.push("listen:" + item.firstListenId);

  removeQueueItem(id);

  saveState();
  render();
}


// ============================================================
// RECONCILIAÇÃO COM O CATÁLOGO
// ============================================================

function attachCatalogEntry(item, entry) {
  const record = {...item, notePath:entry.path, noteCover:entry.imageUrl || "",
    catalogTitle:entry.title, catalogArtist:entry.artist};
  mergeAlbumMetadata(record, {...entry, imageUrl:""});
  // A downloaded image can have a device-specific app URL. Resolve it on
  // each reconciliation rather than treating it as MusicBrainz artwork.
  return record;
}

function reconcileCatalog(targetState, catalog) {
  const remaining = [];
  for (const item of targetState.queue) {
    const entry = findCatalogedEntry(item.album, item.artist, catalog, item);
    if (!entry) {
      remaining.push(item);
      continue;
    }
    const record = attachCatalogEntry(item, entry);
    // Legacy queue entries have no buffered tracks. Keep their original
    // stats and give an old session a full retention window after transfer.
    record.transferredAt = Date.now();
    targetState.catalogedSessions.push(record);
  }
  targetState.queue = remaining;
}

function processSessions(sessions, targetState, catalog) {
  const processed = new Set(targetState.processedSessions);
  const ignored = new Set(targetState.ignoredSessions);
  let eligible = 0;
  let added = 0;
  for (const session of sessions) {
    const summary = summarizeSession(session);
    if (summary.distinctTracks < CFG.minSessionTracks) continue;
    eligible++;
    const entry = findCatalogedEntry(summary.album, summary.artist, catalog, summary);
    const queueItem = findQueueItem(summary, targetState.queue);
    if (queueItem) mergeAlbumMetadata(queueItem, summary);
    if (!entry && !ignored.has(summary.sessionId) &&
        !session.tracks.some(track => ignored.has("listen:" + track.listenId)) &&
        !targetState.catalogedSessions.some(item => sameListeningSession(item, session, summary))) {
      if (queueItem || !processed.has(summary.sessionId)) {
        if (addToQueue(session, summary, targetState, queueItem)) added++;
      }
    } else if (entry && queueItem) {
      addToQueue(session, summary, targetState, queueItem);
    }
    processed.add(summary.sessionId);
  }
  targetState.processedSessions = [...processed].slice(-1000);
  return {eligible, added};
}

function buildCatalogedSessionView(sessions, previous, catalog) {
  const view = [];
  const replaced = new Set();
  for (const session of sessions) {
    const summary = summarizeSession(session);
    if (summary.distinctTracks < CFG.minSessionTracks) continue;
    const entry = findCatalogedEntry(summary.album, summary.artist, catalog, summary);
    if (!entry) continue;

    // Rebuild the summarized session from the buffered listens. A later
    // listen can extend it, or an out-of-order listen can move its start.
    for (const old of previous) {
      if (!sameListeningSession(old, session, summary)) continue;
      replaced.add(old);
      mergeAlbumMetadata(summary, old);
      summary.coverAttemptAt = Math.max(summary.coverAttemptAt || 0, old.coverAttemptAt || 0);
    }
    view.push(attachCatalogEntry({...summary, id:summary.firstListenId || summary.sessionId}, entry));
  }
  for (const old of previous) {
    if (replaced.has(old) || !old.transferredAt) continue;
    const entry = findCatalogedEntry(old.album, old.artist, catalog, old);
    if (entry) view.push(attachCatalogEntry(old, entry));
  }
  return view
    .filter(item => Math.max(item.lastTimestamp || 0, item.transferredAt || 0) >= recentCutoff())
    .sort((a, b) => (b.lastTimestamp || 0) - (a.lastTimestamp || 0))
    .slice(0, CFG.maxCatalogedSessions);
}

// Presentation groups sessions by the actual matched note. Persisted sessions
// retain their release IDs, timestamps and counts independently.
function groupCatalogedAlbums(sessions) {
  const albums = new Map();
  const seen = new Set();
  for (const session of sessions) {
    if (Math.max(session.lastTimestamp || 0, session.transferredAt || 0) < recentCutoff()) continue;
    const key = session.notePath || session.id || session.sessionId;
    const identity = key + "|||" + (session.sessionId || session.id);
    if (seen.has(identity)) continue;
    seen.add(identity);
    let album = albums.get(key);
    if (!album) {
      album = {...session, album:session.catalogTitle || session.album,
        artist:session.catalogArtist || session.artist, sessionCount:0,
        scrobbles:0, distinctTracks:null, tracksKnown:true, trackKeys:new Set()};
      albums.set(key, album);
    }
    album.sessionCount++;
    album.scrobbles += Number(session.scrobbles) || 0;
    album.firstTimestamp = Math.min(album.firstTimestamp, session.firstTimestamp);
    album.lastTimestamp = Math.max(album.lastTimestamp, session.lastTimestamp);
    if (!album.imageUrl && session.imageUrl) {
      album.imageUrl = session.imageUrl;
      album.coverSource = session.coverSource || "";
      album.coverSourceUrl = session.coverSourceUrl || "";
      album.coverAlternates = session.coverAlternates || [];
    }
    album.noteCover ||= session.noteCover;
    if (!Array.isArray(session.trackKeys)) album.tracksKnown = false;
    else for (const track of session.trackKeys) album.trackKeys.add(track);
    if (album.sessionCount === 1) album.distinctTracks = session.distinctTracks;
    if (album.tracksKnown) album.distinctTracks = album.trackKeys.size;
    else if (album.sessionCount > 1) album.distinctTracks = null;
  }
  return [...albums.values()].sort((a, b) => b.lastTimestamp - a.lastTimestamp);
}

function bufferRecentTracks(previous, tracks) {
  const byId = new Map(previous.map(track => [track.listenId, track]));
  for (const track of tracks) byId.set(track.listenId, track);
  return [...byId.values()]
    .filter(track => track.timestamp >= recentCutoff())
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(-CFG.maxRecentTracks);
}

async function recoverCoverMapping(item, diagnostics) {
  if (!item.firstTimestamp || !item.lastTimestamp) return;
  const url = new URL(`https://api.listenbrainz.org/1/user/${encodeURIComponent(CFG.listenBrainzUser)}/listens`);
  url.searchParams.set("max_ts", String(Math.floor(item.lastTimestamp / 1000) + 1));
  url.searchParams.set("count", "30");
  try {
    const listens = await listenBrainzRequest(url.toString());
    const ranked = listens.map(normalizeListen).filter(track =>
      track && track.timestamp >= item.firstTimestamp && track.timestamp <= item.lastTimestamp &&
      (track.coverArtUrl || track.coverArtReleaseMbid || track.releaseGroupMbid) &&
      albumMatch(item.album, item.artist, item, track) >= 2
    );
    const match = findQueueItem(item, ranked.filter(track => track.coverArtUrl)) || findQueueItem(item, ranked);
    if (match) mergeAlbumMetadata(item, match);
  } catch (error) {
    const status = String(error?.message || "").match(/HTTP \d{3}/i)?.[0];
    const message = error.responseDiagnostic
      ? `Consulta histórica de capas no ListenBrainz: ${error.responseDiagnostic}.`
      : status ? `Consulta histórica de capas no ListenBrainz (${status}).`
        : "Falha ao consultar o histórico de capas no ListenBrainz.";
    if (!diagnostics.includes(message)) diagnostics.push(message);
  }
}

async function retryMissingCovers(snapshot, catalog, diagnostics) {
  const cutoff = Date.now() - CFG.coverRetryMs;
  const missing = [...snapshot.queue, ...snapshot.catalogedSessions].filter(item => !coverUrl(item.imageUrl));
  const candidates = missing.filter(item => (item.coverAttemptAt || 0) <= cutoff)
    .sort((a, b) => (a.coverAttemptAt || 0) - (b.coverAttemptAt || 0));
  const attempts = [];
  for (const item of candidates) {
    if (findQueueItem(item, attempts)) continue;
    const entry = findCatalogedEntry(item.album, item.artist, catalog, item);
    const candidate = {...item, albumKey:albumKey(item.album), artistKey:artistKey(item.artist), coverAttemptAt:Date.now()};
    if (entry) mergeAlbumMetadata(candidate, {...entry, imageUrl:""});
    if (!candidate.coverArtUrl && !candidate.coverArtReleaseMbid) {
      await recoverCoverMapping(candidate, diagnostics);
    }
    attempts.push(candidate);

  }
  if (!attempts.length && missing.length) {
    diagnostics.push(`${missing.length} item(ns) sem capa aguardando o intervalo de 15 minutos para nova tentativa.`);
  }
  await enrichListenBrainzTracks(attempts, diagnostics);
  for (const item of attempts) {
    diagnostics.push(`${item.album} — ${item.imageUrl ? "URL de capa encontrada" : "nenhuma capa encontrada nesta tentativa"}.`);
  }
  return attempts;
}

function applyCoverRetries(targetState, attempts) {
  for (const item of [...targetState.queue, ...targetState.catalogedSessions]) {
    const compatible = attempts.filter(update => albumMatch(item.album, item.artist, item, update) > 0);
    const update = findQueueItem(item, compatible.filter(candidate => candidate.imageUrl)) || findQueueItem(item, compatible);
    if (!update) continue;
    if (update.coverAttemptAt) item.coverAttemptAt = update.coverAttemptAt;
    mergeAlbumMetadata(item, update);
  }
}

// ============================================================
// POLL
// ============================================================

let pollInProgress = false;
let pollGeneration = 0;

async function poll() {
  if (pollInProgress) return false;
  pollInProgress = true;
  const generation = pollGeneration;
  try {
    state.diagnostics.lastApiStatus = "Consultando ListenBrainz...";
    state.diagnostics.lastApiMessage = "";
    render();
    const fetched = await fetchRecentTracks(state.listenBrainzCursorTs, state.listenBrainzListenIds, state.recentTracks);
    if (generation !== pollGeneration) return false;

    const musicBrainzDiagnostics = [];
    await enrichListenBrainzTracks([...fetched.tracks, ...fetched.updates], musicBrainzDiagnostics);
    if (generation !== pollGeneration) return false;
    // An attempt by an older version must not postpone the updated recovery.
    const retryState = state.version === CFG.version ? state : {
      queue:state.queue.map(item => ({...item, coverAttemptAt:0})),
      catalogedSessions:state.catalogedSessions.map(item => ({...item, coverAttemptAt:0}))
    };
    const retried = await retryMissingCovers(retryState, getCatalogEntries(), musicBrainzDiagnostics);
    if (generation !== pollGeneration) return false;

    // Snapshot after the network work so interaction during requests is kept.
    const work = structuredClone(state);
    const tracks = fetched.tracks;
    if (work.version !== CFG.version) {
      for (const item of [...work.queue, ...work.catalogedSessions]) delete item.coverAttemptAt;
      work.version = CFG.version;
    }
    work.recentTracks = bufferRecentTracks(work.recentTracks, [...tracks, ...fetched.updates]);
    applyCoverRetries(work, retried);
    applyCoverRetries(work, [...tracks, ...fetched.updates].filter(track => track.imageUrl || track.releaseMbid || track.releaseGroupMbid));
    work.diagnostics.lastFetchAt = Date.now();
    work.diagnostics.lastFetchCount = tracks.length;
    if (tracks.length) {
      const last = tracks[tracks.length - 1];
      work.diagnostics.lastTrack = last.track;
      work.diagnostics.lastAlbum = last.album;
      work.diagnostics.lastArtist = last.artist;
    } else {
      work.diagnostics.lastTrack = "";
      work.diagnostics.lastAlbum = "";
      work.diagnostics.lastArtist = "";
    }
    work.diagnostics.lastApiStatus = "OK";
    work.diagnostics.musicBrainzMessage = musicBrainzDiagnostics.join(" · ");
    work.diagnostics.lastApiMessage = `${tracks.length} listens encontrados${musicBrainzDiagnostics.length ? ` · ${musicBrainzDiagnostics.join(" · ")}` : ""}`;

    const sessions = groupIntoSessions(work.recentTracks);
    const catalog = getCatalogEntries();
    work.diagnostics.lastSessionCount = sessions.length;
    const result = processSessions(sessions, work, catalog);
    work.diagnostics.lastEligibleSessionCount = result.eligible;
    work.diagnostics.lastNewSessionCount = result.added;
    reconcileCatalog(work, catalog);
    work.catalogedSessions = buildCatalogedSessionView(sessions, work.catalogedSessions, catalog);
    if (tracks.length && fetched.maxListenedAt) work.listenBrainzCursorTs = fetched.maxListenedAt * 1000;
    if (tracks.length) work.listenBrainzListenIds = fetched.listenIds.slice(-5000);
    work.lastPollAt = Date.now();
    work.initialized = true;
    work.running = state.running;
    if (generation !== pollGeneration) return false;
    saveState(work); // Throws on quota/security errors; only then is the transaction committed.
    if (generation !== pollGeneration) return false;
    state = work;
    render();
    return true;
  } catch (error) {
    if (generation !== pollGeneration) return false;
    console.error("Monitor ListenBrainz:", error?.message || String(error));
    state.diagnostics.lastApiStatus = "ERRO";
    state.diagnostics.lastApiMessage = error?.message || String(error);
    if (error.responseDiagnostic) {
      state.diagnostics.lastListenBrainzFailure = {
        at:Date.now(), detail:error.responseDiagnostic
      };
    }
    render();
    return false;
  } finally {
    pollInProgress = false;
  }
}

// ============================================================
// MEDIADB
// ============================================================

function findMediaDBMusicReleaseCommand() {

  try {

    if (
      !app.commands ||
      typeof app.commands.listCommands !== "function"
    ) {
      return null;
    }

    const commands = app.commands.listCommands();

    const exact = Object.entries(commands).find(
      ([id, command]) =>
        command &&
        command.name === "Media DB: Create Media DB entry (Music Release)"
    );

    if (exact) {

      return {
        id: exact[0],
        ...exact[1]
      };
    }

    const flexible = Object.entries(commands).find(
      ([id, command]) => {

        if (!command?.name) {
          return false;
        }

        const name = command.name.toLowerCase();

        return (
          name.includes("media db") &&
          name.includes("music release")
        );
      }
    );

    if (flexible) {

      return {
        id: flexible[0],
        ...flexible[1]
      };
    }

  } catch (e) {

    console.error("Erro procurando comando MediaDB:", e);
  }

  return null;
}


function findVisibleModal() {

  const modals = Array.from(
    document.querySelectorAll(".modal-container, .modal")
  );

  return modals
    .filter(
      el => el.offsetParent !== null
    )
    .at(-1);
}


function findTitleInput(modal) {

  if (!modal) {
    return null;
  }

  const inputs = Array.from(
    modal.querySelectorAll("input, textarea")
  );

  const keywords = [
    "title",
    "titulo",
    "título",
    "album",
    "álbum",
    "name",
    "nome"
  ];

  for (const input of inputs) {

    const text = [
      input.placeholder,
      input.name,
      input.id,
      input.getAttribute("aria-label")
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    if (
      keywords.some(
        key => text.includes(key)
      )
    ) {
      return input;
    }
  }

  return null;
}


async function createMediaDBEntry(album, artist) {

  const command = findMediaDBMusicReleaseCommand();

  if (!command) {

    new Notice("Comando de Music Release do MediaDB não encontrado.");

    return;
  }

  try {

    await app.commands.executeCommandById(command.id);

    // O MediaDB pode levar mais tempo para abrir, especialmente no celular.
    let modal = null;
    for (let attempt = 0; attempt < 25; attempt++) {
      modal = findVisibleModal();
      if (modal && findTitleInput(modal)) break;
      await sleep(100);
    }

    if (!modal) {

      new Notice("MediaDB abriu, mas a janela não foi encontrada.");

      return;
    }

    const input = findTitleInput(modal);

    const desired = `${album} - ${artist}`;

    if (!input) {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(desired);
          new Notice(`Campo não localizado. Pesquisa copiada: ${desired}`);
        } else {
          new Notice(`Digite no MediaDB: ${desired}`);
        }
      } catch (error) {
        new Notice(`Digite no MediaDB: ${desired}`);
      }
      return;
    }

    const prototype = Object.getPrototypeOf(input);

    const descriptor = Object.getOwnPropertyDescriptor(
      prototype,
      "value"
    );

    if (
      descriptor &&
      descriptor.set
    ) {

      descriptor.set.call(input, desired);

    } else {

      input.value = desired;
    }

    input.dispatchEvent(
      new Event("input", { bubbles: true })
    );

    input.dispatchEvent(
      new Event("change", { bubbles: true })
    );

    new Notice("Pesquisa preenchida. Confirme a catalogação no MediaDB.");

  } catch (error) {

    console.error("Erro MediaDB:", error);

    new Notice("Erro ao abrir/preencher o MediaDB.");
  }
}


// ============================================================
// FORMATAÇÃO
// ============================================================

function formatTime(timestamp) {

  if (!timestamp) {
    return "—";
  }

  return new Date(timestamp).toLocaleTimeString(
    "pt-BR",
    {
      hour: "2-digit",
      minute: "2-digit"
    }
  );
}


function formatDateTime(timestamp) {

  if (!timestamp) {
    return "—";
  }

  return new Date(timestamp).toLocaleString(
    "pt-BR",
    {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    }
  );
}


// ============================================================
// RENDER
// ============================================================

const container = dv.container;

container.innerHTML = "";


function saveState(nextState = state) {
  localStorage.setItem(CFG.stateKey, JSON.stringify(nextState));
  return true;
}

function renderCatalogedSessions(section, catalogedSessions) {

  if (!catalogedSessions.length) {

    const empty = section.createDiv({ cls: "mm-empty" });

    empty.createDiv({
      cls: "mm-empty-title",
      text: "Nenhum álbum catalogado no período"
    });

    empty.createDiv({
      cls: "mm-empty-text",
      text:
        "As sessões recentes e os álbuns recém-transferidos da fila aparecem aqui."
    });

    return;
  }

  const list = section.createDiv({ cls: "mm-queue" });

  for (const item of catalogedSessions) {

    const card = list.createDiv({ cls: "mm-card" });

    renderCover(card, item);

    const info = card.createDiv({ cls: "mm-info" });

    info.createDiv({
      cls: "mm-album",
      text: item.album
    });

    info.createDiv({
      cls: "mm-artist",
      text: item.artist
    });

    const metaRow = info.createDiv({ cls: "mm-meta-row" });

    metaRow.createDiv({
      cls: "mm-meta",
      text: "Já catalogado"
    });

    if (item.distinctTracks != null) {
      metaRow.createDiv({cls:"mm-meta", text:`${item.distinctTracks} faixas distintas`});
    }
    metaRow.createDiv({cls:"mm-meta", text:`${item.sessionCount || 1} ${item.sessionCount > 1 ? "sessões" : "sessão"}`});

    metaRow.createDiv({
      cls: "mm-meta",
      text: `${item.scrobbles} scrobbles no período`
    });

    metaRow.createDiv({
      cls: "mm-meta",
      text: `Última audição em ${formatDateTime(item.lastTimestamp)}`
    });

    const actions = info.createDiv({ cls: "mm-actions" });

    const noteButton = actions.createEl("button", { text: "Abrir nota" });

    noteButton.dataset.action = "open-note";

    noteButton.dataset.id = item.id;

    noteButton.dataset.path = item.notePath;
  }
}


function render() {

  container.innerHTML = "";

  const root = container.createEl(
    "div",
    { cls: "music-monitor-v126 ntn-visual-beta" }
  );

  // ========================================================
  // ESTILO
  // ========================================================

  const style = document.createElement("style");

  style.textContent = `
/* NOTE TO NOTE — IDENTIDADE VISUAL DA CENTRAL V1.7 */
.music-monitor-v126 {
  --nt-bg:#191d23; --nt-surface:#22272e; --nt-surface-2:#292f38;
  --nt-line:#383f48; --nt-ink:#e9edf0; --nt-muted:#a0aab5;
  --nt-accent:#8ca9c7; --nt-accent-bg:#2a3949;
  --mm-bg:var(--nt-bg); --mm-panel:var(--nt-surface); --mm-panel-alt:var(--nt-surface-2);
  --mm-line:var(--nt-line); --mm-ink:var(--nt-ink); --mm-muted:var(--nt-muted);
  --mm-accent:var(--nt-accent); --mm-accent-soft:var(--nt-accent-bg);
  display:flex;flex-direction:column;gap:18px;width:100%;max-width:990px;min-width:0;
  margin:0 auto;padding:24px 26px 34px;background:var(--nt-bg);color:var(--nt-ink);
  border:1px solid var(--nt-line);border-radius:10px;
  font-family:var(--font-interface),system-ui,sans-serif;font-size:14px;line-height:1.5;
}
.music-monitor-v126,.music-monitor-v126 * {box-sizing:border-box}
.music-monitor-v126 > * {min-width:0;max-width:100%}
.music-monitor-v126 button {font:inherit;box-shadow:none!important;height:auto;cursor:pointer}
.music-monitor-v126 button:focus-visible {outline:2px solid var(--nt-accent);outline-offset:2px}
.music-monitor-v126 button:disabled {opacity:.5;cursor:default}
.music-monitor-v126 .mm-hero {padding:8px 2px 14px;border-bottom:1px solid var(--nt-line);background:transparent;border-radius:0;margin:0}
.music-monitor-v126 .mm-eyebrow {font-size:10px;letter-spacing:.19em;font-weight:750;color:var(--nt-accent);text-transform:uppercase}
.music-monitor-v126 .mm-title-row {display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.music-monitor-v126 .mm-title {font-size:clamp(25px,4vw,35px);font-weight:750;letter-spacing:-.045em;line-height:1.16;margin:9px 0 7px;color:var(--nt-ink)}
.music-monitor-v126 .mm-version {font-size:10px;font-weight:650;border:1px solid var(--nt-line);border-radius:3px;padding:3px 7px;color:var(--nt-muted)}
.music-monitor-v126 .mm-subtitle {font-size:12px;color:var(--nt-muted);line-height:1.65;max-width:670px}
.music-monitor-v126 .mm-overview {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0}
.music-monitor-v126 .mm-overview-item {padding:20px;border:1px solid var(--nt-line);border-radius:7px;background:var(--nt-surface);min-width:0}
.music-monitor-v126 .mm-overview-value {font-size:25px;font-weight:750;letter-spacing:-.04em;line-height:1.2;color:var(--nt-ink)}
.music-monitor-v126 .mm-overview-label {margin-top:8px;font-size:11px;color:var(--nt-muted)}
.music-monitor-v126 .mm-control-panel {display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:0 0 13px;border-bottom:1px solid var(--nt-line);background:transparent;margin:0}
.music-monitor-v126 .mm-controls {display:flex;gap:8px;flex-wrap:wrap}
.music-monitor-v126 .mm-controls button,.music-monitor-v126 .mm-actions button {
  border-radius:5px!important;padding:8px 13px!important;min-height:35px;
  line-height:1.3;font-size:12px!important;font-weight:650;white-space:normal;
  max-width:100%;background:transparent!important;color:var(--nt-muted)!important;
  border:1px solid var(--nt-line)!important;
}
.music-monitor-v126 .mm-controls button:hover,.music-monitor-v126 .mm-actions button:hover {color:var(--nt-ink)!important;border-color:#70859a!important}
.music-monitor-v126 .mm-controls button:first-child,.music-monitor-v126 .mm-actions button:first-child {background:var(--nt-accent)!important;color:#101b25!important;border-color:var(--nt-accent)!important}
.music-monitor-v126 .mm-controls button:first-child:hover,.music-monitor-v126 .mm-actions button:first-child:hover {filter:brightness(1.08)}
.music-monitor-v126 .mm-control-info {font-size:11px;color:var(--nt-muted)}
.music-monitor-v126 .mm-status {display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:13px 15px;border:1px solid var(--nt-line);border-radius:7px;background:var(--nt-surface);margin:0}
.music-monitor-v126 .mm-status-line {display:flex;align-items:center;gap:9px;font-size:12px;font-weight:700}
.music-monitor-v126 .mm-status-detail {font-size:11px;color:var(--nt-muted)}
.music-monitor-v126 .mm-dot {display:inline-block;width:8px;height:8px;border-radius:50%;background:#768395}
.music-monitor-v126 .mm-dot.running {background:#81c4a3;box-shadow:0 0 0 3px rgba(129,196,163,.12)}
.music-monitor-v126 .mm-dot.error {background:#e08f8f}
.music-monitor-v126 .mm-section {margin:0}
.music-monitor-v126 .mm-section-heading {display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap;border-bottom:1px solid var(--nt-line);padding:0 2px 8px;margin-bottom:10px}
.music-monitor-v126 .mm-section-title {font-size:16px;font-weight:750;letter-spacing:-.02em;color:var(--nt-ink)}
.music-monitor-v126 .mm-section-count {font-size:11px;color:var(--nt-muted)}
.music-monitor-v126 .mm-diagnostic-details {border:1px solid var(--nt-line);border-radius:7px;background:var(--nt-surface);overflow:hidden;margin:0}
.music-monitor-v126 .mm-diagnostic-details > summary {cursor:pointer;list-style:none;padding:13px 15px;font-weight:700;font-size:12px;color:var(--nt-muted);display:flex;justify-content:space-between;align-items:center}
.music-monitor-v126 .mm-diagnostic-details > summary::-webkit-details-marker {display:none}
.music-monitor-v126 .mm-diagnostic-details > summary::after {content:'▾';color:var(--nt-accent)}
.music-monitor-v126 .mm-diagnostic-details[open] > summary::after {content:'▴'}
.music-monitor-v126 .mm-diagnostics {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding:0 12px 12px}
.music-monitor-v126 .mm-stat {padding:13px;border:1px solid var(--nt-line);border-radius:6px;background:var(--nt-bg);min-width:0}
.music-monitor-v126 .mm-stat-label {color:var(--nt-muted);font-size:10px;margin-bottom:5px}
.music-monitor-v126 .mm-stat-value {font-size:13px;font-weight:750;overflow-wrap:anywhere}
.music-monitor-v126 .mm-debug {color:var(--nt-muted);font-size:11px;padding:10px 12px;border-left:2px solid var(--nt-accent);background:var(--nt-surface);border-radius:4px;overflow-wrap:anywhere;margin:0}
.music-monitor-v126 .mm-error {border:1px solid rgba(224,143,143,.45);background:rgba(224,143,143,.07);padding:12px;border-radius:7px;margin:0}
.music-monitor-v126 .mm-error-title {font-size:12px;color:#f0aaaa;font-weight:750;margin-bottom:4px}
.music-monitor-v126 .mm-error-message {font-size:11px;color:#e6b6b6}
.music-monitor-v126 .mm-tabs {display:flex;gap:6px;flex-wrap:wrap;padding:0 0 12px;border-bottom:1px solid var(--nt-line);background:transparent;border-radius:0;margin:0;width:100%}
.music-monitor-v126 .mm-tabs button {background:transparent!important;color:var(--nt-muted)!important;border:1px solid transparent!important;border-radius:5px!important;padding:9px 15px!important;min-height:38px;font-weight:600;font-size:12px!important;white-space:normal}
.music-monitor-v126 .mm-tabs button:hover {background:var(--nt-surface)!important;color:var(--nt-ink)!important}
.music-monitor-v126 .mm-tabs button.is-active {background:var(--nt-accent-bg)!important;color:#c4d8eb!important;border-color:#4b647d!important}
.music-monitor-v126 .mm-filter-hint {color:var(--nt-muted);font-size:11px;margin:0 0 10px;line-height:1.5}
.music-monitor-v126 .mm-queue {display:flex;flex-direction:column;gap:9px}
.music-monitor-v126 .mm-card {display:flex;align-items:flex-start;gap:16px;padding:15px;border:1px solid var(--nt-line);border-radius:6px;background:var(--nt-surface);min-width:0;overflow:hidden;transition:border-color .16s}
.music-monitor-v126 .mm-card:hover {border-color:#586676}
.music-monitor-v126 .mm-cover,.music-monitor-v126 .mm-cover-empty {width:88px;height:88px;flex:0 0 88px;border-radius:4px}
.music-monitor-v126 .mm-cover {display:block;object-fit:cover;background:var(--nt-surface-2)}
.music-monitor-v126 .mm-cover-empty {display:flex;align-items:center;justify-content:center;text-align:center;background:var(--nt-surface-2);color:var(--nt-muted);font-size:10px}
.music-monitor-v126 .mm-info {min-width:0;flex:1}
.music-monitor-v126 .mm-album {font-size:16px;font-weight:750;letter-spacing:-.025em;color:var(--nt-ink);line-height:1.25;overflow-wrap:anywhere}
.music-monitor-v126 .mm-artist {font-size:12px;color:var(--nt-accent);margin-top:5px;overflow-wrap:anywhere}
.music-monitor-v126 .mm-meta-row {display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}
.music-monitor-v126 .mm-meta {font-size:10px;color:var(--nt-muted);border:1px solid var(--nt-line);padding:2px 7px;border-radius:3px;background:var(--nt-bg)}
.music-monitor-v126 .mm-actions {display:flex;gap:7px;flex-wrap:wrap;margin-top:12px}
.music-monitor-v126 .mm-actions button {font-size:11px!important;padding:6px 10px!important;min-height:31px}
.music-monitor-v126 .mm-empty {border:1px solid var(--nt-line);border-radius:7px;padding:28px 18px;text-align:center;background:var(--nt-surface)}
.music-monitor-v126 .mm-empty-title {font-size:13px;font-weight:700;margin-bottom:5px}
.music-monitor-v126 .mm-empty-text {font-size:11px;color:var(--nt-muted);line-height:1.5}
@media(max-width:650px) {
  .music-monitor-v126 {padding:18px 14px 26px;gap:14px}
  .music-monitor-v126 .mm-overview {gap:7px}
  .music-monitor-v126 .mm-overview-item {padding:12px 9px}
  .music-monitor-v126 .mm-overview-value {font-size:20px}
  .music-monitor-v126 .mm-overview-label {font-size:10px}
  .music-monitor-v126 .mm-diagnostics {grid-template-columns:repeat(2,minmax(0,1fr))}
  .music-monitor-v126 .mm-card {padding:11px;gap:11px}
  .music-monitor-v126 .mm-cover,.music-monitor-v126 .mm-cover-empty {width:68px;height:68px;flex-basis:68px}
  .music-monitor-v126 .mm-album {font-size:14px}
  .music-monitor-v126 .mm-tabs button {flex:1}
}

/* NTN VISUAL — START */
.music-monitor-v126.ntn-visual-beta {
 --ntn-ui-bg:#191d23; --ntn-ui-surface:#22272e; --ntn-ui-raised:#292f38;
 --ntn-ui-border:#3b4652; --ntn-ui-text:#e9edf0; --ntn-ui-muted:#a6b2bf;
 --ntn-ui-accent:#9bb6ce; --ntn-ui-selected:#2c3b4a;
 --ntn-ui-success:#8fc5ad; --ntn-ui-warning:#d9bb82; --ntn-ui-error:#e3a0a0;
 --ntn-ui-radius:8px; --ntn-ui-control:38px;
 --ntn-ui-space-1:4px; --ntn-ui-space-2:8px; --ntn-ui-space-3:12px; --ntn-ui-space-4:16px; --ntn-ui-space-5:24px;
 --nt-bg:var(--ntn-ui-bg); --nt-surface:var(--ntn-ui-surface); --nt-surface-2:var(--ntn-ui-raised);
 --nt-line:var(--ntn-ui-border); --nt-ink:var(--ntn-ui-text); --nt-muted:var(--ntn-ui-muted);
 --nt-accent:var(--ntn-ui-accent); --nt-accent-bg:var(--ntn-ui-selected);
 --ntn-bg:var(--ntn-ui-bg); --ntn-panel:var(--ntn-ui-surface); --ntn-raised:var(--ntn-ui-raised);
 --ntn-border:var(--ntn-ui-border); --ntn-accent:var(--ntn-ui-accent); --ntn-ink:var(--ntn-ui-text); --ntn-muted:var(--ntn-ui-muted);
 --nr-bg:var(--ntn-ui-bg); --nr-panel:var(--ntn-ui-surface); --nr-border:var(--ntn-ui-border); --nr-accent:var(--ntn-ui-accent); --nr-muted:var(--ntn-ui-muted);
 width:100%; max-width:1100px!important; min-width:0; margin:0 auto;
 color:var(--ntn-ui-text); font-family:var(--font-interface),system-ui,sans-serif;
 font-size:14px; line-height:1.55; color-scheme:dark;
}
.music-monitor-v126.ntn-visual-beta, .music-monitor-v126.ntn-visual-beta * {box-sizing:border-box;}
.music-monitor-v126.ntn-visual-beta > * {min-width:0;}
.music-monitor-v126.ntn-visual-beta button {min-height:var(--ntn-ui-control)!important; max-width:100%; height:auto; white-space:normal!important; overflow-wrap:anywhere;
 font-family:inherit; font-size:12px!important; font-weight:600; line-height:1.35; padding:8px 12px!important;
 border-radius:6px!important; border:1px solid var(--ntn-ui-border)!important;
 background:var(--ntn-ui-surface)!important; color:var(--ntn-ui-text)!important; box-shadow:none!important;
 touch-action:manipulation;}
.music-monitor-v126.ntn-visual-beta button:hover:not(:disabled) {border-color:var(--ntn-ui-accent)!important;}
.music-monitor-v126.ntn-visual-beta .mm-start, .music-monitor-v126.ntn-visual-beta button.active, .music-monitor-v126.ntn-visual-beta button.is-active {background:var(--ntn-ui-selected)!important; border-color:var(--ntn-ui-accent)!important; color:var(--ntn-ui-text)!important;}
.music-monitor-v126.ntn-visual-beta button:disabled {opacity:.5; cursor:default;}
.music-monitor-v126.ntn-visual-beta :is(button,input,select,textarea,a,summary):focus-visible {outline:2px solid var(--ntn-ui-accent); outline-offset:3px;}
.music-monitor-v126.ntn-visual-beta :is(input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea) {
 min-height:var(--ntn-ui-control); min-width:0; max-width:100%; padding:8px 10px; border-radius:6px!important;
 background:var(--ntn-ui-bg)!important; color:var(--ntn-ui-text)!important; border:1px solid var(--ntn-ui-border)!important; font-family:inherit; font-size:12px;}
.music-monitor-v126.ntn-visual-beta :is(input[type=checkbox],input[type=radio],input[type=range]) {accent-color:var(--ntn-ui-accent);}
.music-monitor-v126.ntn-visual-beta .mm-card,.music-monitor-v126.ntn-visual-beta .mm-status,.music-monitor-v126.ntn-visual-beta .mm-diagnostic-details {border-radius:var(--ntn-ui-radius)!important; border-color:var(--ntn-ui-border)!important;}
.music-monitor-v126.ntn-visual-beta .mm-title {font-size:clamp(25px,3.5vw,34px); line-height:1.18; letter-spacing:-.035em; font-weight:750; overflow-wrap:anywhere;}
.music-monitor-v126.ntn-visual-beta :is(h2,h3) {line-height:1.3; overflow-wrap:anywhere;}
.music-monitor-v126.ntn-visual-beta :is(summary,label) {overflow-wrap:anywhere;}
.music-monitor-v126.ntn-visual-beta summary {min-height:32px; cursor:pointer;}
.music-monitor-v126.ntn-visual-beta :is(table,pre) {max-width:100%;}
.music-monitor-v126.ntn-visual-beta pre {white-space:pre-wrap; overflow-wrap:anywhere;}
.music-monitor-v126.ntn-visual-beta :is(.stat-value,.mm-stat-value,.music-diary-stat-value) {font-variant-numeric:tabular-nums;}
@media (max-width:650px) {
 .music-monitor-v126.ntn-visual-beta {padding:16px 12px 24px!important;}
 .music-monitor-v126.ntn-visual-beta button {min-height:44px!important;}
 .music-monitor-v126.ntn-visual-beta :is(input:not([type=checkbox]):not([type=radio]):not([type=range]),select) {min-height:42px;}
}
@media (prefers-reduced-motion:reduce) {
 .music-monitor-v126.ntn-visual-beta *, .music-monitor-v126.ntn-visual-beta *::before, .music-monitor-v126.ntn-visual-beta *::after {animation-duration:.01ms!important; animation-iteration-count:1!important; transition-duration:.01ms!important; scroll-behavior:auto!important;}
}
.music-monitor-v126.ntn-visual-beta .mm-diagnostics {gap:8px}.music-monitor-v126.ntn-visual-beta .mm-section-heading {padding-bottom:12px}.music-monitor-v126.ntn-visual-beta .mm-section-title {font-size:17px}.music-monitor-v126.ntn-visual-beta .mm-meta {font-size:11px}.music-monitor-v126.ntn-visual-beta .mm-error {border-color:var(--ntn-ui-error)}.music-monitor-v126.ntn-visual-beta .mm-dot.error {background:var(--ntn-ui-error)}
@media(max-width:650px) { .music-monitor-v126.ntn-visual-beta :is(.mc-grid,.mm-diagnostics) {grid-template-columns:repeat(2,minmax(0,1fr));} .music-monitor-v126.ntn-visual-beta .mc-shell {padding:16px 12px;} }
@media(max-width:420px) { .music-monitor-v126.ntn-visual-beta :is(.mc-grid,.mm-diagnostics) {grid-template-columns:1fr;} }
/* NTN VISUAL — END */
`;

  root.appendChild(style);


  // ========================================================
  // HERO
  // ========================================================

  const hero = root.createDiv({ cls: "mm-hero" });

  const heroContent = hero.createDiv({ cls: "mm-hero-content" });

  heroContent.createDiv({
    cls: "mm-eyebrow",
    text: "NOTE TO NOTE  /  ACOMPANHAMENTO"
  });

  const titleRow = heroContent.createDiv({ cls: "mm-title-row" });

  titleRow.createDiv({
    cls: "mm-title",
    text: "Monitor"
  });

  titleRow.createDiv({
    cls: "mm-version",
    text: `V${CFG.version}`
  });

  heroContent.createDiv({
    cls: "mm-subtitle",
    text:
      "Sessões de audição e catalogação, em um só lugar."
  });


  // Resumo da última consulta e da fila, sem modificar o estado.
  const overview = root.createDiv({ cls: "mm-overview" });
  for (const [label, value] of [
    ["Álbuns na fila", state.queue.length],
    ["Sessões elegíveis", state.diagnostics.lastEligibleSessionCount],
    ["Scrobbles recentes", state.diagnostics.lastFetchCount]
  ]) {
    const tile = overview.createDiv({ cls: "mm-overview-item" });
    tile.createDiv({ cls: "mm-overview-value", text: String(value ?? 0) });
    tile.createDiv({ cls: "mm-overview-label", text: label });
  }

  // ========================================================
  // CONTROLES
  // ========================================================

  const controlPanel = root.createDiv({ cls: "mm-control-panel" });

  const controls = controlPanel.createDiv({ cls: "mm-controls" });

  const startButton = controls.createEl("button", { text: "Iniciar" });

  const stopButton = controls.createEl("button", { text: "Parar" });

  const updateButton = controls.createEl("button", { text: "Atualizar agora" });

  const resetButton = controls.createEl("button", { text: "Resetar" });

  const controlInfo = controlPanel.createDiv({ cls: "mm-control-info" });

  controlInfo.createSpan({
    text: `Consulta automática a cada ${CFG.pollMs / 1000}s`
  });


  // ========================================================
  // STATUS
  // ========================================================

  const status = root.createDiv({ cls: "mm-status" });

  const statusLine = status.createDiv({ cls: "mm-status-line" });

  const dot = statusLine.createSpan({
    cls:
      "mm-dot" +
      (
        state.diagnostics.lastApiStatus === "ERRO"
          ? " error"
          : state.running
            ? " running"
            : ""
      )
  });

  statusLine.createSpan({
    text: state.running
      ? "Monitor ativo"
      : "Monitor parado"
  });

  status.createDiv({
    cls: "mm-status-detail",
    text:
      state.diagnostics.lastApiStatus === "OK"
        ? state.diagnostics.lastApiMessage ||
          "ListenBrainz conectado"
        : state.diagnostics.lastApiStatus
  });


  // ========================================================
  // DIAGNÓSTICO
  // ========================================================

  const diagnosticSection = root.createEl("details", { cls: "mm-diagnostic-details" });
  diagnosticSection.createEl("summary", { text: "Detalhes da última consulta" });
  const diagnostics = diagnosticSection.createDiv({ cls: "mm-diagnostics" });

  function addStat(label, value) {

    const box = diagnostics.createDiv({ cls: "mm-stat" });

    box.createDiv({
      cls: "mm-stat-label",
      text: label
    });

    box.createDiv({
      cls: "mm-stat-value",
      text:
        value === undefined ||
        value === null ||
        value === ""
          ? "—"
          : String(value)
    });
  }


  addStat("ListenBrainz", state.diagnostics.lastApiStatus);

  addStat("MusicBrainz / capas", state.diagnostics.musicBrainzMessage);

  addStat("Scrobbles lidos", state.diagnostics.lastFetchCount);

  addStat("Sessões encontradas", state.diagnostics.lastSessionCount);

  addStat("Sessões elegíveis", state.diagnostics.lastEligibleSessionCount);

  addStat("Novas nesta atualização", state.diagnostics.lastNewSessionCount);

  if (state.diagnostics.lastListenBrainzFailure) {
    const failure = state.diagnostics.lastListenBrainzFailure;
    addStat("Última falha ListenBrainz", `${formatDateTime(failure.at)} · ${failure.detail}`);
  }

  addStat("Itens na fila", state.queue.length);

  addStat("Última consulta", formatDateTime(state.diagnostics.lastFetchAt));

  addStat("Última atualização", formatDateTime(state.lastPollAt));


  // ========================================================
  // ÚLTIMO SCROBBLE
  // ========================================================

  if (
    state.diagnostics.lastTrack ||
    state.diagnostics.lastAlbum ||
    state.diagnostics.lastArtist
  ) {

    const debug = root.createDiv({ cls: "mm-debug" });

    debug.createDiv({
      text:
        `Último scrobble: ` +
        `${state.diagnostics.lastTrack || "?"} — ` +
        `${state.diagnostics.lastAlbum || "?"} — ` +
        `${state.diagnostics.lastArtist || "?"}`
    });
  }


  // ========================================================
  // ERRO
  // ========================================================

  if (state.diagnostics.lastApiStatus === "ERRO") {

    const error = root.createDiv({ cls: "mm-error" });

    error.createDiv({
      cls: "mm-error-title",
      text: "ListenBrainz retornou um erro"
    });

    error.createDiv({
      cls: "mm-error-message",
      text: state.diagnostics.lastApiMessage || "Erro desconhecido"
    });
  }


  // ========================================================
  // FILA
  // ========================================================

  const queueSection = root.createDiv({ cls: "mm-section" });

  const queueHeading = queueSection.createDiv({
    cls: "mm-section-heading"
  });

  // V1.27 — com o filtro ligado a seção mostra as sessões catalogadas
  const showCataloged = state.showCatalogedOnly === true;
  const catalogedSessions = groupCatalogedAlbums(state.catalogedSessions);

  queueHeading.createDiv({
    cls: "mm-section-title",
    text: showCataloged
      ? "Álbuns catalogados"
      : "Álbuns guardados"
  });

  queueHeading.createDiv({
    cls: "mm-section-count",
    text: showCataloged
      ? `${catalogedSessions.length} ${
          catalogedSessions.length === 1
            ? "álbum"
            : "álbuns"
        }`
      : `${state.queue.length} ${
          state.queue.length === 1
            ? "álbum"
            : "álbuns"
        }`
  });


  // Abas apenas de visualização: a fila persistente permanece intacta.
  const tabs = queueSection.createDiv({ cls: "mm-tabs" });
  const queueTab = tabs.createEl("button", {
    text: `Para catalogar (${state.queue.length})`,
    cls: showCataloged ? "" : "is-active"
  });
  const catalogTab = tabs.createEl("button", {
    text: `Já catalogados (${catalogedSessions.length})`,
    cls: showCataloged ? "is-active" : ""
  });
  queueTab.setAttribute("aria-pressed", String(!showCataloged));
  catalogTab.setAttribute("aria-pressed", String(showCataloged));
  queueTab.addEventListener("click", () => {
    state.showCatalogedOnly = false;
    saveState();
    render();
  });
  catalogTab.addEventListener("click", () => {
    state.showCatalogedOnly = true;
    saveState();
    render();
  });
  if (showCataloged) {
    queueSection.createDiv({
      cls: "mm-filter-hint",
      text: "Um cartão por nota do catálogo, com as audições do período agrupadas."
    });
  }

  if (showCataloged) {

    renderCatalogedSessions(queueSection, catalogedSessions);

  } else if (!state.queue.length) {

    const empty = queueSection.createDiv({ cls: "mm-empty" });

    empty.createDiv({
      cls: "mm-empty-title",
      text: "Nenhum álbum aguardando catalogação"
    });

    empty.createDiv({
      cls: "mm-empty-text",
      text: "Quando o monitor identificar uma sessão elegível, ela aparecerá aqui."
    });

  } else {

    const queue = queueSection.createDiv({ cls: "mm-queue" });

    for (const item of state.queue) {

      const card = queue.createDiv({ cls: "mm-card" });

      renderCover(card, item);

      const info = card.createDiv({ cls: "mm-info" });

      info.createDiv({
        cls: "mm-album",
        text: item.album
      });

      info.createDiv({
        cls: "mm-artist",
        text: item.artist
      });


      const metaRow = info.createDiv({ cls: "mm-meta-row" });


      const totalText = item.totalTracks
        ? ` / ${item.totalTracks}`
        : "";

      metaRow.createDiv({
        cls: "mm-meta",
        text:
          `${item.distinctTracks || 0}` +
          `${totalText} faixas distintas`
      });

      metaRow.createDiv({
        cls: "mm-meta",
        text: `${item.scrobbles || 0} scrobbles`
      });

      metaRow.createDiv({
        cls: "mm-meta",
        text: `Detectado às ${formatTime(item.addedAt)}`
      });


      const actions = info.createDiv({ cls: "mm-actions" });


      const mediaButton = actions.createEl(
        "button",
        { text: "Adicionar ao MediaDB" }
      );

      mediaButton.dataset.action = "mediadb";

      mediaButton.dataset.id = item.id;


      const ignoreButton = actions.createEl(
        "button",
        { text: "Ignorar" }
      );

      ignoreButton.dataset.action = "ignore";

      ignoreButton.dataset.id = item.id;
    }
  }


  // ========================================================
  // EVENTOS
  // ========================================================

  startButton.onclick = async () => {

    await controller.start();
  };


  stopButton.onclick = () => {

    controller.stop();
  };


  updateButton.onclick = async () => {

    updateButton.disabled = true;

    try {

      await controller.update();

    } finally {

      updateButton.disabled = false;
    }
  };


  resetButton.onclick = () => {

    controller.reset();
  };


  root.addEventListener(
    "click",
    async event => {

      const target = event.target.closest("button");

      if (!target) {
        return;
      }

      const action = target.dataset.action;

      const id = target.dataset.id;

      if (!action || !id) {
        return;
      }

      if (action === "ignore") {

        ignoreQueueItem(id);

        return;
      }

      // V1.27 — abrir a nota de uma sessão catalogada
      if (action === "open-note") {

        const path = target.dataset.path;

        if (path) {
          app.workspace.openLinkText(path, "", false);
        }

        return;
      }

      if (action === "mediadb") {

        const item = state.queue.find(
          x => x.id === id
        );

        if (!item) {
          return;
        }

        await createMediaDBEntry(
          item.album,
          item.artist
        );
      }
    }
  );
}


// ============================================================
// CONTROLLER
// ============================================================

function createController() {

  let intervalId = null;
  let destroyed = false;


  async function start() {

    if (destroyed) {
      return;
    }

    if (
      state.running &&
      intervalId
    ) {
      return;
    }

    state.running = true;

    saveState();
    render();

    await poll();

    if (
      destroyed ||
      !state.running
    ) {
      return;
    }

    if (!intervalId) {

      intervalId = setInterval(
        async () => {

          if (
            destroyed ||
            !state.running
          ) {
            return;
          }

          await poll();

        },
        CFG.pollMs
      );
    }
  }


  function stop() {

    state.running = false;

    if (intervalId) {

      clearInterval(intervalId);

      intervalId = null;
    }

    saveState();
    render();
  }


  async function update() {

    if (destroyed) {
      return;
    }

    await poll();
  }


  function reset() {

    if (intervalId) {

      clearInterval(intervalId);

      intervalId = null;
    }

    pollGeneration++; // Invalida o resultado de consultas iniciadas antes do reset.
    const fresh = createEmptyState();

    state.running = false;

    state.initialized = false;

    state.queue = fresh.queue;
    state.recentTracks = fresh.recentTracks;
    state.catalogedSessions = fresh.catalogedSessions;

    state.processedSessions = fresh.processedSessions;

    state.ignoredSessions = fresh.ignoredSessions;

    state.lastPollAt = null;
    state.listenBrainzCursorTs = null;
    state.listenBrainzListenIds = [];

    state.diagnostics = fresh.diagnostics;

    saveState();
    render();

    new Notice("Monitor resetado.");
  }


  function destroy() {

    destroyed = true;
    pollGeneration++; // Impede que controladores antigos alterem o estado.

    if (intervalId) {

      clearInterval(intervalId);

      intervalId = null;
    }
  }


  return {
    start,
    stop,
    update,
    reset,
    destroy
  };
}


// ============================================================
// CONTROLLER GLOBAL
// ============================================================

let controller = createController();


try {

  const old = window[CFG.controllerKey];

  if (
    old &&
    typeof old.destroy === "function"
  ) {

    old.destroy();
  }

} catch (e) {

  console.error(e);
}


window[CFG.controllerKey] = controller;


// ============================================================
// RENDER INICIAL
// ============================================================

render();


// ============================================================
// AUTO START
// ============================================================

if (CFG.listenBrainzUser) {

  await controller.start();

} else {

  state.diagnostics.lastApiStatus = "ListenBrainz não configurado";

  state.diagnostics.lastApiMessage = monitorConfigError || "Habilite ListenBrainz e configure o usuário nas Configurações.";

  saveState();
  render();
}
```
