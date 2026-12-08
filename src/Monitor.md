```dataviewjs
// ============================================================
// MONITOR LISTENBRAINZ → MEDIADB
// V1.32.0 — LISTENBRAINZ COM MUSICBRAINZ COMPARTILHADO
// ============================================================
//
// Novo na V1.27:
// - Filtro "Mostrar apenas sessões de álbuns já catalogados":
//   exibe as sessões da última consulta que correspondem a notas
//   do acervo. É só visualização: não altera a fila persistente,
//   não ignora sessões e não cria notas.
// - Catálogo: qualquer nota em Musicas/ conta como álbum
//   catalogado, exceto Musicas/Central/ e arquivos com
//   "(ignore)" no nome (ex.: template(ignore).md).
// - A propriedade "scrobbles" das notas NÃO é lida nem alterada
//   pelo Monitor.
// ============================================================

const CFG = {
  version: "1.32.0",

  // ========================================================
  // ========================================================
  // MONITOR
  // ========================================================

  pollMs: 45 * 1000,

  bootstrapLookbackHours: 72,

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
const MUSICBRAINZ_REQUIRED_VERSION = "1.2.0";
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

// Optional shared enrichment: a missing/offline MusicBrainz service never blocks ListenBrainz.
try {
  const helperSource = localStorage.getItem(MUSICBRAINZ_SOURCE_KEY);
  const existing = globalThis.NoteToNoteMusicBrainz;
  const ready = existing?.version === MUSICBRAINZ_REQUIRED_VERSION &&
    typeof existing.resolveListen === "function" && typeof existing.coverArt === "function";
  if (helperSource && !ready) {
    const http = typeof requestUrl === "function" ? requestUrl :
      (typeof window !== "undefined" && typeof window.requestUrl === "function" ? window.requestUrl : null);
    new Function("requestUrl", helperSource)(http);
  }
  musicBrainzService = globalThis.NoteToNoteMusicBrainz || null;
  if (musicBrainzService?.version !== MUSICBRAINZ_REQUIRED_VERSION ||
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

// V1.27 — sessões catalogadas da ÚLTIMA consulta (só em memória)
let catalogedSessions = [];
let catalogedViewReady = false;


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


// ListenBrainz normalizes directly to the Monitor internal track shape.
function normalizeListen(raw) {
  const meta = raw?.track_metadata;
  const info = meta?.additional_info || {};
  const mapping = info.mbid_mapping || {};
  const track = safeString(meta?.track_name);
  const artist = safeString(meta?.artist_name);
  const album = safeString(meta?.release_name);
  const seconds = Number(raw?.listened_at);
  const releaseMbid = safeString(info.release_mbid || mapping.release_mbid).toLowerCase();
  const releaseGroupMbid = safeString(info.release_group_mbid || mapping.release_group_mbid).toLowerCase();
  const recordingMbid = safeString(info.recording_mbid || mapping.recording_mbid).toLowerCase();
  const coverArtReleaseMbid = safeString(info.caa_release_mbid || mapping.caa_release_mbid).toLowerCase();
  if (!track || !artist || (!album && !releaseMbid && !releaseGroupMbid && !recordingMbid) || !Number.isFinite(seconds) || seconds <= 0) return null;
  const timestamp = seconds * 1000;
  const recording = recordingMbid;
  const id = safeString(raw?.listen_id || raw?.listen_uuid || raw?.uuid) ||
    [seconds, recording, normalizeText(track), normalizeText(artist), normalizeText(album)].join("|||");
  return {track, artist, album, timestamp, imageUrl:"", artistKey:artistKey(artist), albumKey:albumKey(album), listenId:id,
    recordingMbid:recording, releaseMbid, releaseGroupMbid, coverArtReleaseMbid,
    artistMbids:Array.isArray(info.artist_mbids)?info.artist_mbids:(mapping.artist_mbids || []), coverArtUrl:""};
}

let lastListenBrainzRequestAt = 0;
async function listenBrainzRequest(url) {
  const wait = CFG.requestDelayMs - (Date.now() - lastListenBrainzRequestAt);
  if (wait > 0) await sleep(wait);
  const http = typeof requestUrl === "function" ? requestUrl : (typeof window !== "undefined" ? window.requestUrl : null);
  if (typeof http !== "function") throw new Error("requestUrl do Obsidian não está disponível; consulta ao ListenBrainz cancelada para não enviar User-Agent anônimo.");
  const headers = {"User-Agent": CFG.listenBrainzUserAgent, "Accept":"application/json"};
  if (CFG.listenBrainzToken) headers.Authorization = "Token " + CFG.listenBrainzToken;
  lastListenBrainzRequestAt = Date.now();
  let response;
  for (let attempt=0;;attempt++) {
    response = await http({url, method:"GET", headers, throw:false});
    const status = Number(response.status || 200);
    if (status !== 429 || attempt >= CFG.rateLimitRetries) break;
    const rawReset = response.headers?.["x-ratelimit-reset-in"] || response.headers?.["X-RateLimit-Reset-In"] || response.headers?.get?.("X-RateLimit-Reset-In");
    const seconds = Number(rawReset);
    await sleep(Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds * 1000) : 1000 * (attempt + 1));
    lastListenBrainzRequestAt = Date.now();
  }
  const status = Number(response.status || 200);
  if (status === 401) throw new Error("ListenBrainz recusou a consulta (HTTP 401). Verifique o usuário e, se configurado, o token.");
  if (status === 404) throw new Error("Usuário ListenBrainz não encontrado (HTTP 404).");
  if (status === 429) throw new Error("Limite de requisições do ListenBrainz excedido (HTTP 429).");
  if (status >= 500) throw new Error(`ListenBrainz indisponível (HTTP ${status}).`);
  if (status < 200 || status >= 300) throw new Error(`Erro HTTP ${status} do ListenBrainz.`);
  let data = response.json;
  if (!data) { try { data = JSON.parse(response.text); } catch (_) { throw new Error("Resposta inválida do ListenBrainz (JSON)."); } }
  if (!data || !Array.isArray(data.payload?.listens)) throw new Error("Resposta inválida do ListenBrainz: lista de listens ausente.");
  return data.payload.listens;
}

async function fetchRecentTracks(cursorTs, previouslySeen = []) {
  if (!CFG.listenBrainzUser) throw new Error(monitorConfigError || "ListenBrainz desabilitado ou usuário não configurado.");
  const nowSeconds = Math.floor(Date.now()/1000);
  const floorSeconds = cursorTs == null ? nowSeconds - CFG.bootstrapLookbackHours*3600 : Math.max(0, Math.floor(cursorTs/1000)-7200);
  let maxTs = nowSeconds;
  const seen = new Set(previouslySeen);
  const tracks = [];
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
      if (seen.has(item.listenId)) continue;
      seen.add(item.listenId);
      tracks.push(item);
      maxListenedAt = Math.max(maxListenedAt || 0, seconds);
    }
    if (batch.length < CFG.pageSize || !Number.isFinite(oldest) || oldest <= floorSeconds || oldest >= maxTs) break;
    maxTs = oldest - 1;
  }
  tracks.sort((a,b)=>a.timestamp-b.timestamp);
  return {tracks, maxListenedAt, listenIds:[...seen]};
}

async function enrichListenBrainzTracks(tracks, diagnostics = []) {
  const report = message => { if (!diagnostics.includes(message)) diagnostics.push(message); };
  if (!tracks.length) return tracks;
  if (!musicBrainzService) {
    report("MusicBrainz indisponível; usando os metadados recebidos do ListenBrainz.");
    return tracks.filter(track => track.album && track.albumKey);
  }
  const groups = new Map();
  for (const track of tracks) {
    const key = track.releaseMbid || track.releaseGroupMbid ||
      (track.albumKey ? `${track.albumKey}|||${track.artistKey}` : (track.recordingMbid || track.listenId));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(track);
  }
  for (const group of groups.values()) {
    // Prefer an item that already identifies a concrete release, including when
    // the first listen in this release group only carried a release-group MBID.
    const sample = group.find(track => track.releaseMbid) || group[0];
    let coverReleaseMbid = sample.coverArtReleaseMbid || sample.releaseMbid || "";
    try {
      if (!sample.releaseMbid || !sample.releaseGroupMbid || !sample.album) {
        const resolved = await musicBrainzService.resolveListen({recordingMbid:sample.recordingMbid,releaseMbid:sample.releaseMbid,releaseGroupMbid:sample.releaseGroupMbid,track:sample.track,artist:sample.artist,album:sample.album});
        const ids = resolved.album || {};
        if (resolved.release?.match !== "ambiguous") for (const track of group) {
          track.releaseMbid ||= ids.releaseMbid || "";
          track.releaseGroupMbid ||= ids.releaseGroupMbid || "";
          if (!track.album && ids.title) track.album = ids.title;
          track.albumKey = albumKey(track.album);
        }
        coverReleaseMbid ||= ids.coverArtReleaseMbid || "";
        if (!ids.releaseMbid && !ids.coverArtReleaseMbid && !ids.releaseGroupMbid) {
          report(resolved.release?.match === "ambiguous"
            ? "Correspondência MusicBrainz ambígua; MBID de lançamento indisponível."
            : "MBID de lançamento ausente para este álbum.");
        }
      }
    } catch (error) {
      const detail = String(error?.message || "");
      const status = detail.match(/HTTP\s+\d{3}/i)?.[0];
      report(status ? `Erro na API MusicBrainz (${status}).` : "Erro de rede na API MusicBrainz.");
    }
    coverReleaseMbid ||= group.find(track => track.coverArtReleaseMbid)?.coverArtReleaseMbid || group.find(track => track.releaseMbid)?.releaseMbid || "";
    if (!coverReleaseMbid) report("MBID de lançamento ausente; capa não consultada.");
    if (coverReleaseMbid && group.some(track => !track.imageUrl)) {
      try {
        const art = await musicBrainzService.coverArt(coverReleaseMbid);
        const thumbs = art.front?.thumbnails || {};
        const imageUrl = thumbs.large || thumbs["500"] || thumbs["250"] || thumbs.small || art.front?.image || "";
        if (!art.available || !art.front) {
          report("Lançamento encontrado, mas sem capa frontal no Cover Art Archive.");
        } else {
          let validUrl = false;
          try { const parsed = new URL(imageUrl); validUrl = parsed.protocol === "https:"; } catch (_) {}
          if (!validUrl) {
            report("URL da capa inválida; imagem não aplicada.");
          } else {
            let applied = 0;
            for (const track of group) if (!track.imageUrl) { track.imageUrl = imageUrl; applied++; }
            if (applied) report(`Capa encontrada e aplicada a ${applied} faixa(s).`);
          }
        }
      } catch (error) {
        const detail = String(error?.message || "");
        const status = detail.match(/HTTP\s+\d{3}/i)?.[0];
        report(status ? `Erro na API Cover Art Archive (${status}).` : "Erro de rede no Cover Art Archive.");
      }
    }
  }
  return tracks.filter(track => track.album && track.albumKey);
}

function handleCoverImageError(image) {
  const message = "URL da capa inválida ou inacessível no dispositivo.";
  state.diagnostics.musicBrainzMessage = message;
  const monitorRoot = image.closest?.(".music-monitor-v126");
  const status = monitorRoot?.querySelector?.(".mm-status-detail");
  if (status) status.textContent = message;
  const parent = image.parentElement;
  if (parent?.createDiv) parent.createDiv({cls:"mm-cover-empty",text:"Capa indisponível"});
  image.remove();
}

function artistVariants(value) {
  const raw = safeString(value);
  if (!raw) return [];
  // Preserva o nome completo; divide apenas separadores explícitos de colaboração.
  // Vírgulas e "&" isolados podem fazer parte do nome oficial do artista.
  const pieces = raw.split(/\s+(?:feat\.?|ft\.?|featuring|with|vs\.?|x)\s+|\s*;\s*|\s+&\s+/i);
  return [...new Set([normalizeText(raw), ...pieces.map(normalizeText)].filter(Boolean))];
}
function artistsCompatible(a, b) {
  const av = artistVariants(a);
  const bv = artistVariants(b);
  if (!av.length || !bv.length) return false;
  return av.some(part => bv.includes(part));
}

function artistsCompatibleCredits(a, b) {
  if (artistsCompatible(a, b)) return true;
  const left = safeString(a).split(/\s*,\s*/).filter(Boolean);
  const right = safeString(b).split(/\s*,\s*/).filter(Boolean);
  return left.some(x => right.some(y => artistsCompatible(x, y)));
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

  for (const track of valid) {

    let session = active
      .filter(
        candidate => {

          const gap =
            (
              track.timestamp -
              candidate.lastTimestamp
            ) / 60000;

          const sameReleaseGroup = !!track.releaseGroupMbid && track.releaseGroupMbid === candidate.releaseGroupMbid;
          const sameRelease = !!track.releaseMbid && track.releaseMbid === candidate.releaseMbid;
          const groupConflict = !!track.releaseGroupMbid && !!candidate.releaseGroupMbid && track.releaseGroupMbid !== candidate.releaseGroupMbid;
          const releaseConflict = !!track.releaseMbid && !!candidate.releaseMbid && track.releaseMbid !== candidate.releaseMbid && !sameReleaseGroup;
          const sameNamedAlbum = track.albumKey === candidate.albumKey && artistsCompatibleCredits(track.artist, candidate.artist);
          return (
            gap >= 0 &&
            gap <= CFG.maxSessionGapMinutes &&
            (sameReleaseGroup || sameRelease || (!groupConflict && !releaseConflict && sameNamedAlbum))
          );
        }
      )
      .sort(
        (a, b) => b.lastTimestamp - a.lastTimestamp
      )[0];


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

        imageUrl: track.imageUrl || ""
      };

      session.tracks.push(track);

      active.push(session);

      continue;
    }

    session.tracks.push(track);

    session.lastTimestamp = track.timestamp;
    session.releaseMbid ||= track.releaseMbid || "";
    session.releaseGroupMbid ||= track.releaseGroupMbid || "";

    if (
      !session.imageUrl &&
      track.imageUrl
    ) {

      session.imageUrl = track.imageUrl;
    }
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
  return {
    releaseMbid: catalogMbid(page, [
      "musicbrainz_release_id", "musicbrainz_release_mbid", "musicbrainz release id",
      "musicbrainz release mbid", "musicbrainz_release", "release_mbid", "releaseMbid", "mb_releaseid"
    ]),
    releaseGroupMbid: catalogMbid(page, [
      "musicbrainz_release_group_id", "musicbrainz_release_group_mbid", "musicbrainz release group id",
      "musicbrainz release group mbid", "release_group_mbid", "releaseGroupMbid", "mb_releasegroupid"
    ])
  };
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

    for (const artist of (artists.length ? artists : [""])) {

      if (!artist && !mbids.releaseMbid && !mbids.releaseGroupMbid) {
        continue;
      }

      entries.push({
        title,
        artist,

        key: releaseKey(title, artist),

        baseTitle: normalizeAlbumBase(title),

        baseKey: albumKey(title),

        artistKey: artistKey(artist),
        releaseMbid: mbids.releaseMbid,
        releaseGroupMbid: mbids.releaseGroupMbid,

        path
      });
    }
  }

  return entries;
}


// ============================================================
// VERIFICAÇÃO DO CATÁLOGO
// ============================================================

// V1.27 — mesma lógica de sempre, mas devolvendo a nota encontrada
// (ou null). isAlbumCataloged() passa a ser um atalho para ela.
function findCatalogedEntry(album, artist, catalog, ids = {}) {
  const wantedBase = albumKey(album);
  const releaseMbid = safeString(ids.releaseMbid).toLowerCase();
  const releaseGroupMbid = safeString(ids.releaseGroupMbid).toLowerCase();
  if (!wantedBase && !releaseMbid && !releaseGroupMbid) return null;
  for (const entry of catalog) {
    if (releaseMbid && entry.releaseMbid === releaseMbid) return entry;
    if (releaseGroupMbid && entry.releaseGroupMbid === releaseGroupMbid) return entry;
    if ((releaseMbid && entry.releaseMbid && entry.releaseMbid !== releaseMbid) ||
        (releaseGroupMbid && entry.releaseGroupMbid && entry.releaseGroupMbid !== releaseGroupMbid)) continue;
    if (!wantedBase) continue;
    if (entry.baseKey !== wantedBase) continue;
    if (artistsCompatibleCredits(entry.artist, artist)) return entry;
  }
  return null;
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


function sessionAlbumKey(session) {

  return releaseKey(
    session.album,
    session.artist
  );
}


// ============================================================
// FILA
// ============================================================

function queueContainsAlbum(album, artist, targetState = state, ids = {}) {

  const key = albumKey(album);
  return targetState.queue.some(item => {
    const groupConflict = ids.releaseGroupMbid && item.releaseGroupMbid && ids.releaseGroupMbid !== item.releaseGroupMbid;
    const releaseConflict = ids.releaseMbid && item.releaseMbid && ids.releaseMbid !== item.releaseMbid;
    if (groupConflict || releaseConflict) return false;
    if (ids.releaseGroupMbid && item.releaseGroupMbid) return true;
    if (ids.releaseMbid && item.releaseMbid) return true;
    return albumKey(item.album) === key && artistsCompatibleCredits(item.artist, artist);
  });
}


function addToQueue(session, targetState = state) {

  if (
    queueContainsAlbum(
      session.album,
      session.artist,
      targetState,
      {releaseMbid:session.releaseMbid,releaseGroupMbid:session.releaseGroupMbid}
    )
  ) {
    return false;
  }

  const item = {

    id: `${session.artistKey}-${session.albumKey}-${Date.now()}`,

    sessionId: makeSessionId(session),
    releaseMbid: session.releaseMbid || "",
    releaseGroupMbid: session.releaseGroupMbid || "",

    album: session.album,

    artist: session.artist,

    imageUrl: session.imageUrl || "",

    distinctTracks: new Set(
      session.tracks.map(
        t => normalizeText(t.track)
      )
    ).size,

    scrobbles: session.tracks.length,

    firstTimestamp: session.firstTimestamp,

    lastTimestamp: session.lastTimestamp,

    addedAt: Date.now()
  };

  targetState.queue.push(item);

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

  removeQueueItem(id);

  saveState();
  render();
}


// ============================================================
// RECONCILIAÇÃO COM O CATÁLOGO
// ============================================================

function reconcileCatalog(targetState = state) {

  const catalog = getCatalogEntries();

  const before = targetState.queue.length;

  targetState.queue = targetState.queue.filter(
    item =>
      !isAlbumCataloged(
        item.album,
        item.artist,
        catalog,
        {releaseMbid:item.releaseMbid,releaseGroupMbid:item.releaseGroupMbid}
      )
  );

  return before - targetState.queue.length;
}


// ============================================================
// PROCESSAMENTO DAS SESSÕES
// ============================================================

function processSessions(sessions, targetState = state) {

  const catalog = getCatalogEntries();

  let eligible = 0;
  let added = 0;

  for (const session of sessions) {

    const distinctTracks = new Set(
      session.tracks.map(
        t => normalizeText(t.track)
      )
    ).size;

    if (distinctTracks < CFG.minSessionTracks) {
      continue;
    }

    eligible++;

    const sessionId = makeSessionId(session);

    if (targetState.ignoredSessions.includes(sessionId)) {
      continue;
    }

    if (targetState.processedSessions.includes(sessionId)) {
      continue;
    }

    if (
      isAlbumCataloged(
        session.album,
        session.artist,
        catalog,
        {releaseMbid:session.releaseMbid,releaseGroupMbid:session.releaseGroupMbid}
      )
    ) {

      targetState.processedSessions.push(sessionId);

      continue;
    }

    if (
      !queueContainsAlbum(
        session.album,
        session.artist,
        targetState,
        {releaseMbid:session.releaseMbid,releaseGroupMbid:session.releaseGroupMbid}
      )
    ) {

      if (addToQueue(session, targetState)) {
        added++;
      }
    }

    targetState.processedSessions.push(sessionId);
  }

  if (targetState.processedSessions.length > 1000) {

    targetState.processedSessions = targetState.processedSessions.slice(-1000);
  }

  return {
    eligible,
    added
  };
}


// ============================================================
// SESSÕES DE ÁLBUNS CATALOGADOS (V1.27)
// ============================================================
//
// Só visualização. Usa as mesmas regras de elegibilidade
// (faixas distintas) e a mesma identificação de catálogo do
// restante do Monitor. Não consulta nem altera "scrobbles".
// Inclui a sessão mesmo que já tenha sido processada ou ignorada
// antes: aqui a pergunta é só "este álbum já tem nota?".
// ============================================================

function buildCatalogedSessionView(sessions) {

  const catalog = getCatalogEntries();

  const view = [];

  for (const session of sessions) {

    const distinctTracks = new Set(
      session.tracks.map(
        t => normalizeText(t.track)
      )
    ).size;

    if (distinctTracks < CFG.minSessionTracks) {
      continue;
    }

    const entry = findCatalogedEntry(
      session.album,
      session.artist,
      catalog,
      {releaseMbid:session.releaseMbid,releaseGroupMbid:session.releaseGroupMbid}
    );

    if (!entry) {
      continue;
    }

    view.push({
      id: makeSessionId(session),

      album: session.album,

      artist: session.artist,

      imageUrl: session.imageUrl || "",

      distinctTracks,

      scrobbles: session.tracks.length,

      firstTimestamp: session.firstTimestamp,

      lastTimestamp: session.lastTimestamp,

      notePath: entry.path
    });
  }

  return view.sort(
    (a, b) => b.lastTimestamp - a.lastTimestamp
  );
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
    const fetched = await fetchRecentTracks(state.listenBrainzCursorTs, state.listenBrainzListenIds || []);
    if (generation !== pollGeneration) return false;

    // Deep isolated transaction: no nested arrays/objects are shared with confirmed state.
    const work = structuredClone(state);
    const musicBrainzDiagnostics = [];
    const tracks = await enrichListenBrainzTracks(fetched.tracks, musicBrainzDiagnostics);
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

    const sessions = groupIntoSessions(tracks);
    work.diagnostics.lastSessionCount = sessions.length;
    const nextCatalogedSessions = buildCatalogedSessionView(sessions);
    const result = processSessions(sessions, work);
    work.diagnostics.lastEligibleSessionCount = result.eligible;
    work.diagnostics.lastNewSessionCount = result.added;
    reconcileCatalog(work);
    const processedMaxSeconds = tracks.reduce((max, track) => Math.max(max, track.timestamp / 1000), 0);
    if (processedMaxSeconds > 0) work.listenBrainzCursorTs = Math.max(work.listenBrainzCursorTs || 0, processedMaxSeconds * 1000);
    const processedListenIds = tracks.map(track => track.listenId);
    const ids = new Set([...(work.listenBrainzListenIds || []), ...processedListenIds]);
    work.listenBrainzListenIds = [...ids].slice(-5000);
    work.lastPollAt = Date.now();
    work.initialized = true;
    work.running = state.running;
    if (generation !== pollGeneration) return false;
    saveState(work); // Throws on quota/security errors; only then is the transaction committed.
    if (generation !== pollGeneration) return false;
    state = work;
    catalogedSessions = nextCatalogedSessions;
    catalogedViewReady = true;
    render();
    return true;
  } catch (error) {
    if (generation !== pollGeneration) return false;
    console.error("Monitor ListenBrainz:", error?.message || String(error));
    state.diagnostics.lastApiStatus = "ERRO";
    state.diagnostics.lastApiMessage = error?.message || String(error);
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

// V1.27 — lista de sessões de álbuns catalogados (só visualização)
function renderCatalogedSessions(section) {

  if (!catalogedViewReady) {

    const waiting = section.createDiv({ cls: "mm-empty" });

    waiting.createDiv({
      cls: "mm-empty-title",
      text: "Aguardando a primeira consulta ao ListenBrainz"
    });

    waiting.createDiv({
      cls: "mm-empty-text",
      text: "As sessões de álbuns catalogados aparecem assim que a consulta terminar."
    });

    return;
  }

  if (!catalogedSessions.length) {

    const empty = section.createDiv({ cls: "mm-empty" });

    empty.createDiv({
      cls: "mm-empty-title",
      text: "Nenhuma sessão de álbum catalogado"
    });

    empty.createDiv({
      cls: "mm-empty-text",
      text:
        `Não há sessões elegíveis de álbuns já catalogados ` +
        `nas últimas ${CFG.bootstrapLookbackHours} horas.`
    });

    return;
  }

  const list = section.createDiv({ cls: "mm-queue" });

  for (const item of catalogedSessions) {

    const card = list.createDiv({ cls: "mm-card" });

    if (item.imageUrl) {

      const img = card.createEl("img", { cls: "mm-cover" });

      img.onerror = () => handleCoverImageError(img);
      img.src = item.imageUrl;

      img.alt = item.album;

    } else {

      card.createDiv({
        cls: "mm-cover-empty",
        text: "Sem capa"
      });
    }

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

    metaRow.createDiv({
      cls: "mm-meta",
      text: `${item.distinctTracks} faixas distintas`
    });

    metaRow.createDiv({
      cls: "mm-meta",
      text: `${item.scrobbles} scrobbles na sessão`
    });

    metaRow.createDiv({
      cls: "mm-meta",
      text: `Ouvido em ${formatDateTime(item.firstTimestamp)}`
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

  queueHeading.createDiv({
    cls: "mm-section-title",
    text: showCataloged
      ? "Sessões de álbuns catalogados"
      : "Álbuns guardados"
  });

  queueHeading.createDiv({
    cls: "mm-section-count",
    text: showCataloged
      ? `${catalogedSessions.length} ${
          catalogedSessions.length === 1
            ? "sessão"
            : "sessões"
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
      text: "Sessões de álbuns já presentes no catálogo. A fila de catalogação não é alterada."
    });
  }

  if (showCataloged) {

    renderCatalogedSessions(queueSection);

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

      if (item.imageUrl) {

        const img = card.createEl("img", { cls: "mm-cover" });

        img.onerror = () => handleCoverImageError(img);
        img.src = item.imageUrl;

        img.alt = item.album;

      } else {

        card.createDiv({
          cls: "mm-cover-empty",
          text: "Sem capa"
        });
      }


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
