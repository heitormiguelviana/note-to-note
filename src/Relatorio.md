```dataviewjs
// NTN APARÊNCIA — INÍCIO DO BLOCO COMPARTILHADO
const ntnAppearance = (() => {
  const path = "Musicas/Sistema/Configuracoes.json";
  const roles = ["bg", "surface", "raised", "border", "text", "muted", "accent", "selected"];
  const palettes = {
    default: ["var(--background-primary)", "var(--background-secondary)",
      "var(--background-modifier-hover)", "var(--background-modifier-border)",
      "var(--text-normal)", "var(--text-muted)", "var(--text-accent, var(--interactive-accent))",
      "var(--background-modifier-active-hover, var(--background-modifier-hover))"],
    blue: ["#191d23", "#22272e", "#292f38", "#3b4652", "#e9edf0", "#a6b2bf", "#9bb6ce", "#2c3b4a"],
    orange: ["#211c18", "#2b251f", "#373029", "#51453a", "#f3ece3", "#c2b5a8", "#efb76d", "#833e30"],
    green: ["#181e1b", "#222b26", "#2b3630", "#35463c", "#e5ede7", "#a4b5a9", "#91b89e", "#304638"],
    mono: ["#151515", "#222222", "#2c2c2c", "#363636", "#eeeeee", "#a3a3a3", "#dedede", "#393939"],
    purple: ["#1d1924", "#292331", "#342c40", "#41364e", "#eee8f5", "#b2a5c2", "#b49bd8", "#443453"]
  };
  const specials = {
    orange: { wash:"#2b241e", action:"#964936", "action-border":"#b66b52", "action-text":"#fff4e9" }
  };
  const fixedStatus = { success:"#8fc5ad", warning:"#d9bb82", error:"#e3a0a0" };
  const nativeStatus = {
    success:"var(--text-success, var(--color-green))",
    warning:"var(--text-warning, var(--color-yellow))",
    error:"var(--text-error, var(--color-red))"
  };
  const normalize = value => typeof value === "string" && Object.hasOwn(palettes, value) ? value : "blue";
  function paint(node, theme) {
    node.setAttribute("data-ntn-theme", theme);
    roles.forEach((role, i) => node.style.setProperty("--ntn-ui-" + role, palettes[theme][i]));
    for (const [role, value] of Object.entries(theme === "default" ? nativeStatus : fixedStatus)) {
      node.style.setProperty("--ntn-ui-" + role, value);
    }
    for (const role of Object.keys(specials.orange)) {
      const value = specials[theme]?.[role];
      if (value) node.style.setProperty("--ntn-ui-" + role, value);
      else node.style.removeProperty("--ntn-ui-" + role);
    }
    if (theme === "default") node.style.removeProperty("color-scheme");
    else node.style.setProperty("color-scheme", "dark");
  }
  const key = Symbol.for("note-to-note.appearance.experimental");
  const shared = globalThis[key] ||= {vaults: new WeakMap(), next: 0};
  const vault = dv.app.vault;
  let api = shared.vaults.get(vault);
  if (api) return api;

  const scope = String(++shared.next);
  const documents = new Set();
  const registered = new WeakSet();
  let current = "blue";
  let generation = 0;
  let scheduled = false;
  function publish(value) {
    generation++;
    current = normalize(value);
    for (const ref of documents) {
      const doc = ref.deref();
      if (!doc || doc.defaultView?.closed) { documents.delete(ref); continue; }
      for (const node of doc.querySelectorAll('[data-ntn-appearance="' + scope + '"]')) {
        paint(node, current);
        node.querySelectorAll(".ntn-theme-choice").forEach(button => {
          button.setAttribute("aria-pressed", String(button.dataset.themeChoice === current));
        });
      }
    }
  }
  async function refresh() {
    const revision = ++generation;
    try {
      const file = vault.getAbstractFileByPath(path);
      const value = file ? JSON.parse(await vault.read(file)).appearance?.theme : undefined;
      if (revision === generation) publish(value);
    } catch (_) { /* Preserve the last valid appearance during a failed or partial sync. */ }
  }
  function changed(file, oldPath) {
    if ((file?.path !== path && oldPath !== path) || scheduled) return;
    scheduled = true;
    queueMicrotask(() => { scheduled = false; void refresh(); });
  }
  api = {
    mount(node) {
      const doc = node.ownerDocument;
      if (!registered.has(doc)) {
        registered.add(doc);
        documents.add(new WeakRef(doc));
      }
      node.setAttribute("data-ntn-appearance", scope);
      paint(node, current);
    },
    preview(node, value) { paint(node, normalize(value)); },
    publish,
    current: () => current
  };
  shared.vaults.set(vault, api);
  if (typeof vault.on === "function") {
    for (const event of ["create", "modify", "delete", "rename"]) vault.on(event, changed);
  }
  api.ready = refresh();
  return api;
})();
// NTN APARÊNCIA — FIM DO BLOCO COMPARTILHADO

const reportModuleStarted=reportNow();
let firstReportBuild=true;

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

  stateKey: "relatorio-musical-v30",

  minSessionTracks: 2,
  maxSessionGapMinutes: 45,

  artistCacheKey: "relatorio-musical-artists-v40",
  coverCacheKey: "relatorio-musical-covers-v40",

  artistImageLimit: 30,
  deezerConcurrency: 3,
  deezerDelay: 150,

  // Limites de rasterização do Topster.
  exportMaxPixels: 16000000,
  mobileExportMaxPixels: 3500000,
  mobileExportMaxSide: 4096,
  exportFolder: "Exportacoes",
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

if(!["overview","artists","tracks","albums","topster"].includes(state.tab)){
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
CFG.coverCacheKey+=metadataPartition;
const artistCache = loadCache(CFG.artistCacheKey);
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

const DURATION_CANCELLED = Symbol.for("note-to-note.report.duration.cancelled");
let musicBrainzService = null;
let musicBrainzMode = "unavailable";
try {
  if (!globalThis.NoteToNoteMusicBrainz) {
    const saved=localStorage.getItem("ntn-musicbrainz-source-v1");
    if (saved) {
      new Function("requestUrl",saved)(reportHttp());
      if (globalThis.NoteToNoteMusicBrainz) globalThis[Symbol.for("note-to-note.musicbrainz.activeSource")]=saved;
    }
  }
  const service=globalThis.NoteToNoteMusicBrainz;
  if (typeof service?.resolveListen==="function") {
    musicBrainzService=service;
    const native=/^1\.\d+\.\d+$/.test(service.version || "") &&
      ["searchRecordingDurations","getCachedRecordingDurations","lookupRecording","getRequestMetrics"]
        .every(method=>typeof service[method]==="function");
    musicBrainzMode=native ? "native" : "legacy";
  }
} catch (_) { /* Enrichment is optional. */ }

const pendingMetadata = new Map();
function onceMetadata(key, worker, perf, active) {
  if (pendingMetadata.has(key)) {
    const task=pendingMetadata.get(key);
    if (!perf) return task;
    perf.deduplicated++;
    perf.providers.musicbrainz.sharedJoins++;
    return timedReportWait(perf,"musicbrainz","sharedMs",task,active);
  }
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

// R09 — uma tentativa inicial e até três novas tentativas, na fila do Monitor.
function listenBrainzHeader(response, name) {
  const headers = response?.headers;
  return (typeof headers?.get === "function" ? headers.get(name) :
    Object.entries(headers || {}).find(([key]) => key.toLowerCase() === name)?.[1]) ?? "";
}

function listenBrainzRetryDelay(response) {
  const raw = String(listenBrainzHeader(response, "retry-after")).trim();
  const seconds = /^\d+(?:\.\d+)?$/.test(raw) ? Number(raw) * 1000 : 0;
  const date = raw && !seconds && !/^\d+$/.test(raw) ? Date.parse(raw) : NaN;
  const reset = Number(listenBrainzHeader(response, "x-ratelimit-reset-in"));
  return Math.max(0, seconds, Number.isFinite(date) ? date - Date.now() : 0,
    Number.isFinite(reset) ? reset * 1000 : 0);
}

async function listenBrainzPage(url, {active = () => true, recovering = () => {}, perf} = {}) {
  const http = reportHttp();
  const gate = globalThis.__ntnListenBrainzRequests ||= {pending:Promise.resolve(), at:0};
  for (let attempt = 1; attempt <= 4; attempt++) {
    if (!active()) throw new Error("Consulta substituída.");
    const queued = reportNow();
    const task = gate.pending.then(async () => {
      if (perf) perf.providers.listenbrainz.queueMs += reportNow()-queued;
      if (!active()) throw new Error("Consulta substituída.");
      const delay = Math.max(0, gate.at + 1000 - Date.now());
      if (delay > 30000) throw Object.assign(new Error("ListenBrainz solicitou uma espera maior."), { wait: delay });
      if (delay && await timedReportWait(perf,"listenbrainz","limiterMs",sleep(delay),active) === DURATION_CANCELLED) {
        throw new Error("Consulta substituída.");
      }
      if (!active()) throw new Error("Consulta substituída.");
      gate.at = Date.now();
      const response = await measureProvider(perf,"listenbrainz",()=>measureReportHttp(perf,"listenbrainz",()=>http({url, method:"GET", throw:false, headers:{
        "User-Agent":"NoteToNote/4.0 (Obsidian; https://github.com/heitormiguelviana/note-to-note)",
        Accept:"application/json"
      }})));
      const status = Number(response?.status ?? 0);
      const limited = String(listenBrainzHeader(response, "x-ratelimit-remaining")).trim() === "0";
      const retryAfter = String(listenBrainzHeader(response, "retry-after")).trim();
      if (status === 429 || limited || ((status === 408 || status >= 500) && retryAfter)) {
        const delay = listenBrainzRetryDelay(response);
        if (perf) perf.providers.listenbrainz.retryAfterMsMax=Math.max(perf.providers.listenbrainz.retryAfterMsMax,delay);
        if (delay) gate.at = Math.max(gate.at, Date.now() + delay - 1000);
      }
      return response;
    });
    gate.pending = task.catch(() => {});
    let response, transport;
    try { response = await waitReportOperation(task,active); } catch (error) { transport = error; }
    if (!active()) throw new Error("Consulta substituída.");
    const status = Number(response?.status ?? 0);
    let message = "Falha temporária de conexão.";
    let detail = transport?.wait ? "Espera do servidor: " + Math.ceil(transport.wait / 1000) + " s." : "Sem resposta HTTP.";
    let retryable = !transport?.wait;
    if (response) {
      const raw = typeof response.text === "string" ? response.text.trimStart() : "";
      const type = String(listenBrainzHeader(response, "content-type")).split(";")[0].trim().toLowerCase();
      const html = /^(?:<!doctype\s+html|<html\b|<head\b|<body\b)/i.test(raw) || /^text\/html\b/.test(type);
      detail = "HTTP " + status + (html ? " · conteúdo HTML." : " · sem lista de escutas válida.");
      if (status >= 200 && status < 300) {
        let data;
        if (!html) {
          try { data = response.json; } catch (_) {}
          if (!Array.isArray(data?.payload?.listens) && raw) {
            try { data = JSON.parse(raw); } catch (_) {}
          }
        }
        if (Array.isArray(data?.payload?.listens)) return data.payload.listens;
        message = html ? "ListenBrainz devolveu HTML em vez de dados." : "ListenBrainz enviou dados inválidos.";
      } else {
        detail = "HTTP " + status + ".";
        retryable = status === 0 || status === 408 || status === 429 || status >= 500;
        message = status === 401 || status === 403 ? "ListenBrainz recusou a consulta. Confira a configuração."
          : status === 404 ? "Usuário ListenBrainz não encontrado."
          : status === 429 ? "Limite de consultas do ListenBrainz atingido."
          : "ListenBrainz não respondeu corretamente.";
      }
    }
    if (perf && response) perf.providers.listenbrainz.failures++;
    const diagnostic = "Tentativa " + attempt + "/4 · " + detail;
    const gateDelay = Math.max(0, gate.at + 1000 - Date.now());
    if (!retryable || attempt === 4 || gateDelay > 30000) {
      throw Object.assign(new Error(message), {diagnostic: diagnostic + (gateDelay > 30000 ? " Tente após " + Math.ceil(gateDelay / 1000) + " s." : "")});
    }
    recovering({attempt:attempt + 1, diagnostic});
    await timedReportWait(perf,"listenbrainz","retryMs",sleep(Math.max(gateDelay,1000 * 2 ** (attempt - 1))),active);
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

async function getScrobbles(from, to, {force = false, active = () => true, recovering = () => {}, period, perf} = {}) {
  const snapshots = force ? [] : await readHistorySnapshots();
  const snapshot = snapshots.filter(item => item && item.version === 4 && item.user === CFG.listenBrainzUser &&
    item.from === from && item.to <= to && Date.now()-item.at >= 0 && Date.now()-item.at < 300000 &&
    Array.isArray(item.tracks) && item.tracks.every(track => track && typeof track.artist==="string" &&
      typeof track.name==="string" && track.source === "listenbrainz" && track.listenId && track.uts >= from && track.uts <= item.to))
    .sort((a,b) => b.to-a.to)[0];
  if (snapshot?.to === to) return {tracks:structuredClone(snapshot.tracks), complete:true, warning:"",at:snapshot.at};
  const floor = snapshot ? Math.max(from, snapshot.to-7200) : from;
  // Re-fetch the overlap to reflect deletions and metadata corrections.
  const found = new Map((snapshot?.tracks || []).filter(track => track.uts < floor).map(track => [track.listenId, track]));
  let cursor = to + 1, complete = false, warning = "";
  for (let page = 0; page < CFG.maxPages; page++) {
    if (!active()) return {tracks:[], complete:false, warning:"Consulta substituída."};
    const batch = await listenBrainzPage("https://api.listenbrainz.org/1/user/" + encodeURIComponent(CFG.listenBrainzUser) +
      "/listens?count=" + CFG.pageSize + "&max_ts=" + cursor,{active,recovering,perf});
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
    version:4,user:CFG.listenBrainzUser,from,to,period,at:Date.now(),tracks});
  return {tracks, complete:complete && !warning, warning};
}

// ============================================================
// DEEZER
// ============================================================

let secondaryQueue=Promise.resolve();
let nextSecondaryAt=0;
let secondaryBlockedUntil=0;
function secondaryJson(url,active=()=>true,perf) {
  if (perf && secondaryBlockedUntil>Date.now()) return Promise.reject(Object.assign(new Error("Deezer em pausa."),{deferred:true}));
  const queued=reportNow();
  const task=secondaryQueue.then(async()=>{
    if (perf) perf.providers.deezer.queueMs+=reportNow()-queued;
    if (!active()) return DURATION_CANCELLED;
    const cooldown=secondaryBlockedUntil-Date.now();
    if (cooldown>0 && (perf || cooldown>30000)) throw Object.assign(new Error("Serviço complementar em pausa."),{deferred:true});
    const wait=Math.max(0,nextSecondaryAt-Date.now(),cooldown);
    if (perf && !durationAdmitted(active,perf,"deezer",wait)) throw {durationBudget:true};
    if (wait>0 && await timedReportWait(perf,"deezer","limiterMs",sleep(wait),active)===DURATION_CANCELLED) return DURATION_CANCELLED;
    if (!active()) return DURATION_CANCELLED;
    nextSecondaryAt=Date.now()+1000;
    return measureProvider(perf,"deezer",async()=>{
      const http=reportHttp();
      const response=await measureReportHttp(perf,"deezer",()=>http({url,method:"GET",throw:false}));
      const status=Number(response.status);
      if (status===429 || status>=500) {
        const delay=listenBrainzRetryDelay(response);
        if (perf) perf.providers.deezer.retryAfterMsMax=Math.max(perf.providers.deezer.retryAfterMsMax,delay);
        secondaryBlockedUntil=Date.now()+Math.max(3000,delay);
      }
      try {
        const data=jsonResponse(response,"Serviço complementar");
        if (perf && (!Array.isArray(data?.data) || data.error)) throw new Error("Busca de faixas inválida.");
        return data;
      } catch (error) { error.status=status; error.response=response; throw error; }
    });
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
function localAlbumCoverIndex(library) {
  const byRelease=new Map(), byTitle=new Map();
  const titleKey=(album,credit)=>JSON.stringify([norm(album),credit]);
  function add(index,key,item) {
    if (!index.has(key)) index.set(key,[]);
    index.get(key).push(item);
  }
  for (const item of library) {
    if (item.releaseMbid) add(byRelease,item.releaseMbid,item);
    const credit=artistKey(item.artists[0]);
    if (credit) add(byTitle,titleKey(item.album,credit),item);
  }
  return track=>{
    const credit=artistKey(primaryCredit(track.artist));
    const byName=credit ? byTitle.get(titleKey(track.album,credit)) || [] : [];
    const candidates=track.releaseMbid ?
      [...(byRelease.get(track.releaseMbid) || []),...byName.filter(item=>!item.releaseMbid)] : byName;
    const matches=candidates.filter(item=>!track.releaseGroupMbid || !item.releaseGroupMbid ||
      track.releaseGroupMbid===item.releaseGroupMbid);
    return matches.length===1 ? matches[0].image : "";
  };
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
    release.listens.push(track);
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
const DURATION_KEY = "relatorio-duration-v4";
const DURATION_CACHE_LIMIT = 5000;
const DURATION_LOOKUP_LIMIT = 120;
const DURATION_BATCH_SIZE = 10;
const DURATION_BATCH_RECORDINGS = DURATION_LOOKUP_LIMIT;
const DURATION_WORKERS = 3;
const DURATION_MISS_KEY = "relatorio-duration-misses-v4";
const DURATION_MISS_LIMIT = 1200;
const DURATION_MISS_TTL = 6 * 60 * 60 * 1000;

function readDurationCache(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved?.version === 4 && saved.value && typeof saved.value === "object" && !Array.isArray(saved.value)) {
      return saved.value;
    }
  } catch (_) {}
  return {};
}

const durationCacheStarted = reportNow();
const durationCache = Object.create(null);
for (const [key,info] of Object.entries(readDurationCache(DURATION_KEY)).slice(-DURATION_CACHE_LIMIT)) {
  const durationMs = validDuration(info?.durationMs);
  if (durationMs) durationCache[key] = {durationMs,source:info.source || "metadata"};
}
const durationDirty = new Map();
const durationTouched = new Set();
const durationMisses = new Map(Object.entries(readDurationCache(DURATION_MISS_KEY))
  .filter(([,until])=>Number.isFinite(until) && until>Date.now() && until<=Date.now()+DURATION_MISS_TTL)
  .slice(-DURATION_MISS_LIMIT));
const durationMissDirty = new Map();
const durationFailures = new Map();
const durationCacheReadMs = reportNow() - durationCacheStarted;

function rememberDuration(key,info) {
  const durationMs = validDuration(info?.durationMs);
  if (!key || !durationMs) return;
  const source = info.source || "metadata";
  const previous = durationCache[key];
  if (previous?.source==="listenbrainz" && source!=="listenbrainz") return;
  if (previous?.durationMs !== durationMs || previous.source !== source) {
    const entry = {durationMs,source};
    durationCache[key] = entry;
    durationDirty.set(key,entry);
  }
  durationTouched.add(key);
}

function writeDurationCache(key,recent,changes,limit,valid) {
  const saved = new Map(Object.entries(readDurationCache(key)).filter(([,value])=>valid(value)));
  for (const item of recent) {
    const value = changes.get(item) ?? saved.get(item);
    saved.delete(item);
    if (value != null && valid(value)) saved.set(item,value);
  }
  const entries = [...saved.entries()].slice(-limit);
  try {
    localStorage.setItem(key,JSON.stringify({version:4,at:Date.now(),value:Object.fromEntries(entries)}));
    changes.clear();
  } catch (_) { /* Keep the in-memory results if storage is unavailable. */ }
  return changes.size ? null : entries;
}

function saveDurationCache(perf) {
  if (!durationDirty.size && !durationMissDirty.size) return;
  const start = reportNow();
  if (durationDirty.size) {
    const entries = writeDurationCache(DURATION_KEY,durationTouched,durationDirty,DURATION_CACHE_LIMIT,
      info=>Boolean(validDuration(info?.durationMs)));
    // Prune only when persistence succeeded. Results already copied to listens stay available.
    if (entries) {
      const kept=new Set(entries.map(([key])=>key));
      for (const key of Object.keys(durationCache)) if (!kept.has(key)) delete durationCache[key];
      for (const [key,info] of entries) durationCache[key] ||= info;
      durationTouched.clear();
    }
  }
  if (durationMissDirty.size) {
    const entries = writeDurationCache(DURATION_MISS_KEY,durationMissDirty.keys(),durationMissDirty,
      DURATION_MISS_LIMIT,until=>Number.isFinite(until) && until>Date.now());
    if (entries) {
      durationMisses.clear();
      for (const [key,until] of entries) durationMisses.set(key,until);
    }
  }
  if (perf) perf.cacheWriteMs += reportNow() - start;
}

function durationGroups(tracks) {
  const groups = new Map();
  for (const track of tracks) {
    const key = recordingIdentity(track);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(track);
  }
  return [...groups.entries()];
}
function fillDurations(plays,info) {
  let filled=0;
  for (const track of plays) if (!validDuration(track.durationMs)) {
    track.durationMs=info.durationMs;
    track.durationSource=info.source;
    filled++;
  }
  return filled;
}
function applyKnownDurations(groups,perf) {
  const start = reportNow();
  for (const [key,plays] of groups) {
    const known = plays.find(track=>validDuration(track.durationMs));
    const info = known ? {durationMs:known.durationMs,source:known.durationSource} : durationCache[key];
    if (!validDuration(info?.durationMs)) continue;
    if (perf && !known) {
      perf.cacheHits++;
      perf.cacheListens += plays.length;
    }
    rememberDuration(key,info);
    fillDurations(plays,info);
  }
  if (perf) perf.cacheLookupMs += reportNow() - start;
}
function syncRankDurations(data) {
  const known = new Map();
  for (const play of data.scrobbles) if (validDuration(play.durationMs)) known.set(recordingIdentity(play),play);
  for (const track of data.tracks) {
    const play=known.get(recordingIdentity(track));
    if (play && !validDuration(track.durationMs)) {
      track.durationMs=play.durationMs; track.durationSource=play.durationSource;
    }
  }
}
const releaseMetaCacheKey = "relatorio-release-tracklists-v4";
const releaseMetaCache = loadCache(releaseMetaCacheKey);

function spotifySdk(includePaused=false) {
  if (!includePaused && durationSpotifyGate.blockedUntil>Date.now()) return null;
  return CFG.spotifyEnabled && typeof window !== "undefined" ? window.spotifysdk : null;
}
function exactCredit(artist, credits) {
  const wanted = artistKey(primaryCredit(artist));
  return Boolean(wanted) && artistKey(credits[0]) === wanted;
}
async function resolveReportRelease(release,perf,active) {
  if (!musicBrainzService) return null;
  return onceMetadata("release:" + release.key, async () => {
    const result = await measureReportMusicBrainz(perf,()=>musicBrainzService.resolveListen({
      artist:release.artist, album:release.album, releaseMbid:release.releaseMbid, releaseGroupMbid:release.releaseGroupMbid
    }));
    if (!active()) throw DURATION_CANCELLED;
    if (result.release?.match !== "confirmed") return null;
    let entity = result.release.entity;
    const id = result.album?.releaseMbid;
    if (id && !(entity?.id===id && hasCompleteTracklist(entity))) {
      entity = await measureReportMusicBrainz(perf,()=>musicBrainzService.lookupRelease(id));
    }
    // A group does not select an edition's tracklist.
    return {entity, releaseMbid:id || "", releaseGroupMbid:result.album?.releaseGroupMbid || ""};
  },perf,active);
}
function hasCompleteTracklist(entity) {
  const media = arr(entity?.media);
  return media.length>0 && media.every(disc=>Array.isArray(disc.tracks) &&
    disc.tracks.length===Number(disc["track-count"] || disc.tracks.length));
}
function metadataFromRelease(entity, release) {
  if (!hasCompleteTracklist(entity) || !release.releaseMbid || norm(entity.title)!==norm(release.album)) return null;
  const media = arr(entity.media);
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
function applyReleaseCoverage(release, meta, {durations = true, perf} = {}) {
  if (!meta || meta.releaseMbid !== release.releaseMbid || !Array.isArray(meta.tracks)) return;
  release.type = meta.type || "unknown";
  release.releaseDate = meta.date || "";
  release.officialTrackCount = meta.tracks.length;
  const byId = new Map(), byName = new Map(), byNameWithoutId = new Map(), byPosition = new Map();
  function add(index,key,entry) {
    index.set(key,index.has(key) ? null : entry);
  }
  for (const item of meta.tracks) {
    add(byName,item.name,item);
    if (item.recordingMbid) add(byId,item.recordingMbid,item);
    else add(byNameWithoutId,item.name,item);
    if (!byPosition.has(item.position)) byPosition.set(item.position,item);
  }
  const positionOf = track => {
    const name = norm(track.name);
    if (!track.recordingMbid) return byName.get(name)?.position;
    // As before, ambiguous IDs or titles across discs do not identify a position.
    if (byId.has(track.recordingMbid) && byNameWithoutId.has(name)) return null;
    return (byId.has(track.recordingMbid) ? byId.get(track.recordingMbid) : byNameWithoutId.get(name))?.position;
  };
  const ratio = tracks => new Set(tracks.map(positionOf).filter(Boolean)).size / meta.tracks.length;
  release.coverage = ratio(release.listens);
  release.completeSessions = release.sessions.filter(session => ratio(session.tracks) >= .9).length;
  if (durations) for (const play of release.listens) {
    if (validDuration(play.durationMs)) continue;
    const duration = validDuration(byPosition.get(positionOf(play))?.durationMs);
    if (duration) {
      play.durationMs=duration;
      play.durationSource="musicbrainz";
      if (perf) perf.listResolved++;
    }
  }
  if (release.completeSessions) release.interaction = "complete";
  for (const item of meta.tracks) if (item.durationMs && item.recordingMbid) {
    if (!durationCache[item.recordingMbid]) rememberDuration(item.recordingMbid,{durationMs:item.durationMs,source:"musicbrainz"});
  }
}

function missingAlbumGroups(tracks) {
  const groups=new Map();
  for (const track of tracks) {
    if (track.album || !track.recordingMbid) continue;
    if (!groups.has(track.recordingMbid)) groups.set(track.recordingMbid,[]);
    groups.get(track.recordingMbid).push(track);
  }
  return [...groups.values()].slice(0,24);
}

async function enrichMissingAlbums(groups,active,perf) {
  if (!musicBrainzService) return false;
  let changed=false,dirty=false;
  for (const plays of groups) {
    if (!active() || perf?.musicBrainzDeferred) break;
    const first=plays[0];
    const key="missing-album:"+first.recordingMbid;
    if (durationMissed(key)) { if (perf) perf.cooldownSkipped++; continue; }
    try {
      const resolved=await waitReportOperation(measureReportMusicBrainz(perf,()=>musicBrainzService.resolveListen({
        recordingMbid:first.recordingMbid,track:first.name,artist:first.artist,album:""
      })),active);
      if (!active()) break;
      if (resolved?.release?.match!=="confirmed" || !resolved.album?.title) {
        if (resolved && (resolved.recording || resolved.release?.match)) knownEmptyDuration(key);
        continue;
      }
      const id=resolved.album.releaseMbid;
      const entity=resolved.release.entity;
      if (id && entity?.id===id && !releaseMetaCache["release:"+id]) {
        const meta=metadataFromRelease(entity,{album:resolved.album.title,releaseMbid:id});
        if (meta) { releaseMetaCache["release:"+id]=meta; dirty=true; }
      }
      for (const track of plays) {
        track.album=resolved.album.title;
        track.releaseMbid ||= resolved.album.releaseMbid;
        track.releaseGroupMbid ||= resolved.album.releaseGroupMbid;
        track.coverArtReleaseMbid ||= resolved.album.coverArtReleaseMbid;
        changed=true;
      }
    } catch (error) { deferReportMusicBrainz(perf,error); }
  }
  if (dirty) saveCache(releaseMetaCacheKey,releaseMetaCache);
  return changed;
}

function releaseCandidates(releases) {
  return [...releases].sort((a,b)=>b.scrobbles-a.scrobbles).slice(0,24);
}
function applyCachedRelease(release,options) {
  const saved = releaseMetaCache[release.key];
  if (saved) {
    release.releaseMbid ||= saved.releaseMbid;
    if (saved.releaseMbid===release.releaseMbid && Array.isArray(saved.tracks) && saved.tracks.length) {
      applyReleaseCoverage(release,saved,options);
      return true;
    }
  }
  return false;
}
async function enrichReleaseMetadata(releases, active, options, attempted) {
  if (!musicBrainzService) return;
  let dirty=false;
  for (const release of releases) {
    if (!active()) break;
    if (applyCachedRelease(release,options) || attempted.has(release.key) || options.perf?.musicBrainzDeferred) continue;
    attempted.add(release.key);
    const missKey="tracklist:"+release.key;
    if (durationMissed(missKey)) { if (options.perf) options.perf.cooldownSkipped++; continue; }
    try {
      const resolved = await waitReportOperation(resolveReportRelease(release,options.perf,active),active);
      if (!active()) continue;
      if (!resolved?.entity) {
        if (resolved===null) knownEmptyDuration(missKey);
        continue;
      }
      release.releaseMbid ||= resolved.releaseMbid;
      release.releaseGroupMbid ||= resolved.releaseGroupMbid;
      const group=resolved.entity["release-group"] || resolved.entity;
      release.type=String(group["primary-type"] || "unknown").toLowerCase();
      release.releaseDate=resolved.entity.date || group["first-release-date"] || "";
      const meta = metadataFromRelease(resolved.entity,release);
      if (meta) {
        releaseMetaCache[release.key] = meta;
        applyReleaseCoverage(release,meta,options);
        dirty=true;
      } else if (!resolved.releaseMbid) knownEmptyDuration(missKey);
    } catch (error) { deferReportMusicBrainz(options.perf,error); }
  }
  if (dirty) saveCache(releaseMetaCacheKey,releaseMetaCache);
}

function reportNow() {
  return globalThis.performance?.now() ?? Date.now();
}

function waitReportOperation(promise,active) {
  const signal=active?.signal;
  if (!signal) return promise;
  return new Promise((resolve,reject)=>{
    const cancel=()=>resolve(DURATION_CANCELLED);
    if (signal.aborted) cancel();
    else signal.addEventListener("abort",cancel,{once:true});
    promise.then(resolve,reject).finally(()=>signal.removeEventListener("abort",cancel));
  });
}

async function timedReportWait(perf,provider,key,promise,active) {
  const start=reportNow();
  try { return await waitReportOperation(promise,active); }
  finally { if (perf) perf.providers[provider][key]+=reportNow()-start; }
}

async function measureReportHttp(perf,provider,operation) {
  if (!perf) return operation();
  const metric=perf.providers[provider], start=reportNow();
  metric.httpCalls++;
  try {
    const response=await operation();
    const status=Number(response?.status || 0);
    metric.httpStatuses[status]=(metric.httpStatuses[status] || 0)+1;
    return response;
  } finally { metric.httpMs+=reportNow()-start; }
}

const DURATION_REMOTE_MS = 30000;
const DURATION_BATCH_RETRIES = 2;
const DURATION_BATCH_FAILURE_LIMIT = 4;
const DURATION_REQUEST_ESTIMATES = {musicbrainz:1200, spotify:500, deezer:1000};

function durationWindow(parent,ms) {
  const controller=new AbortController(), deadline=reportNow()+ms;
  const close=()=>controller.abort();
  parent.signal?.addEventListener("abort",close,{once:true});
  const timer=setTimeout(close,ms);
  const active=()=>!controller.signal.aborted && reportNow()<deadline && parent();
  active.signal=controller.signal;
  active.remaining=()=>Math.max(0,deadline-reportNow());
  active.dispose=()=>{
    clearTimeout(timer);
    parent.signal?.removeEventListener("abort",close);
    close();
  };
  return active;
}

function countMetric(object,key) {
  object[key]=(object[key] || 0)+1;
}

function durationAdmitted(active,perf,provider,extra=0) {
  if (!active()) return false;
  const metric=perf.providers[provider];
  const estimate=metric.estimatedRequestMs || DURATION_REQUEST_ESTIMATES[provider];
  if ((active.remaining?.() ?? Infinity)>=estimate+extra) return true;
  metric.budgetSkipped++;
  perf.budgetSkipped++;
  return false;
}

function updateRequestEstimate(metric,ms) {
  const previous=metric.estimatedRequestMs || ms;
  metric.estimatedRequestMs=Math.min(5000,Math.max(350,0.65*previous+0.35*ms));
}

function suspendDurationProvider(perf,provider,reason) {
  const metric=perf.providers[provider];
  metric.suspensionReason ||= reason;
  if (provider==="musicbrainz") perf.musicBrainzDeferred=true;
}

function durationFailure(metric,kind) {
  countMetric(metric.outcomes,kind);
  metric.consecutiveFailures++;
  metric.maxConsecutiveFailures=Math.max(metric.maxConsecutiveFailures,metric.consecutiveFailures);
}

function durationSuccess(metric,kind) {
  countMetric(metric.outcomes,kind);
  metric.consecutiveFailures=0;
}

function spotifyFailure(error) {
  const response=error?.response;
  const message=String(error?.message || "");
  const body=response?.data ?? error?.body ?? response?.body ?? error;
  const embedded=typeof body==="string" ? body : message.split("Body: ").at(-1);
  const reason=body?.error?.reason ?? body?.reason ?? error?.reason ??
    embedded.match(/"reason"\s*:\s*"([A-Z_]+)"/)?.[1];
  const responseStatus=Number(response?.status) || 0;
  const structured=Number(error?.status ?? error?.statusCode ?? body?.error?.status ?? error?.error?.status) || 0;
  const inferred=Number(message.match(/(?:HTTP|response code:|status(?: code)?:?)\s*(\d{3})/i)?.[1]) ||
    (/exceeded its rate limits|too many requests/i.test(message) ? 429 :
      /bad or expired token|not authenticated|no access token/i.test(message) ? 401 :
      /bad oauth request/i.test(message) ? 403 : 0);
  const status=responseStatus || structured || inferred;
  const kind=reason==="QUOTA_EXCEEDED" ? "quota_exceeded" :
    /\bquota (?:has been )?exceeded\b/i.test(message) ? "quota_suspected" :
    status===429 ? (durationRetryWait(error)>0 || /^RATE_LIMIT/.test(reason || "") ? "rate_limit" : "rate_limit_or_quota") :
    status===401 ? "authentication" :
    status===403 ? "forbidden" : status===404 ? "not_found" :
    status===408 || status>=500 || /failed to fetch|networkerror|network request failed/i.test(message)
      ? "temporary_unavailable" : error?.durationKind==="incompatible" || status===400 ? "incompatible" : "unknown";
  return {kind,status,responseStatus,source:responseStatus ? "response" : structured ? "structured" : "sdk_message"};
}

function durationPerformance() {
  const first=firstReportBuild;
  firstReportBuild=false;
  const providers=Object.fromEntries(["listenbrainz","musicbrainz","spotify","deezer"].map(provider=>[provider,{
    calls:0,failures:0,ms:0,httpCalls:0,httpMs:0,httpStatuses:{},queueMs:0,limiterMs:0,retryMs:0,
    sharedMs:0,sharedJoins:0,cooldownSkipped:0,serviceCacheHits:0,retryAfterMsMax:0,
    opaqueCalls:0,opaqueMs:0,pending:0,outcomes:{},consecutiveFailures:0,maxConsecutiveFailures:0,
    suspensionReason:null,unavailableSkipped:0,budgetSkipped:0,estimatedRequestMs:0,benefitedListens:0,
    timedOutWaitMs:0
  }]));
  return {started:first ? reportModuleStarted : reportNow(), listens:0, recordings:0, directListens:0, directRecordings:0,
    cacheReadMs:first ? durationCacheReadMs : 0, cacheLookupMs:0, cacheWriteMs:0, cacheHits:0, cacheListens:0,
    scrobbleMs:0, localMs:0, releaseMs:0, lookupMs:0, consolidationMs:0, totalMs:0,
    listResolved:0, serviceLocalResolved:0, serviceLocalBenefitedListens:0,
    lookupResolved:0, cooldownSkipped:0, deduplicated:0, initialCoverage:0,
    individualSelected:0,individualQueries:0,individualReused:0,individualResolvedBy:{musicbrainz:0,spotify:0,deezer:0},
    batchMs:0,batchEligible:0,withoutMbid:0,batches:0,batchSubmitted:0,batchResolved:0,batchIncomplete:0,
    batchFailures:0,batchFailureKinds:{},batchRetries:0,batchHttpCalls:0,
    batchUnexpected:0,batchInvalidDuration:0,batchDuplicates:0,batchAttempts:0,batchInterrupted:0,batchResumed:0,
    batchTransport:{httpCalls:0,httpMs:0,httpStatuses:{},sharedJoins:0,sharedMs:0,queueMs:0,limiterMs:0,
      retryMs:0,serviceCacheHits:0,cooldownSkipped:0,retryAfterMsMax:0},
    batchReportSharedJoins:0,batchLocalReuse:0,batchHttpSubmitted:0,batchBenefitedListens:0,
    batchBudgetMs:0,batchEndReason:null,
    enrichmentBudgetMs:DURATION_REMOTE_MS,enrichmentUsedMs:0,enrichmentEndReason:null,
    budgetSkipped:0,unavailableSkipped:0,individualCompleted:0,individualUnprocessed:0,
    individualCacheReused:0,individualCacheBenefitedListens:0,coverageAfterBatch:null,
    spotifyStatusHints:{},spotifyHttpResponsesObserved:0,spotifySdkCalls:0,
    spotifySdkAvailable:Boolean(spotifySdk(true)),spotifySdkByMethod:{lookup:0,search:0},
    musicBrainzMode,musicBrainzVersion:musicBrainzService?.version ?? null,
    musicBrainzDeferred:false,state:"running",phase:"scrobbles",providers};
}

async function measureProvider(perf,provider,operation) {
  if (!perf) return operation();
  const metric=perf.providers[provider], start=reportNow();
  metric.calls++;
  metric.pending++;
  try { return await operation(); }
  catch (error) {
    if (provider!=="spotify" && error!==DURATION_CANCELLED && error?.name!=="AbortError" && !error?.deferred) metric.failures++;
    throw error;
  }
  finally { metric.pending--; metric.ms += reportNow() - start; }
}

async function measureReportMusicBrainz(perf,operation) {
  if (!perf) return operation();
  const metric=perf.providers.musicbrainz, start=reportNow();
  metric.opaqueCalls++;
  try { return await measureProvider(perf,"musicbrainz",operation); }
  finally { metric.opaqueMs+=reportNow()-start; }
}

function deferReportMusicBrainz(perf,error) {
  if (!perf || (error===DURATION_CANCELLED || error?.name==="AbortError")) return;
  const status=providerStatus(error);
  if (error?.deferred || !status || status===408 || status===429 || status>=500) {
    suspendDurationProvider(perf,"musicbrainz","temporarily_unavailable");
  }
}

function durationProviderOptions(track) {
  const options = [];
  const context = JSON.stringify([track.artist,track.name,track.album]);
  if (typeof musicBrainzService?.lookupRecording === "function" && track.recordingMbid) {
    options.push(["musicbrainz",track.recordingMbid,async(active,perf)=>{
      const id=track.recordingMbid;
      const recording = musicBrainzMode==="native"
        ? await musicBrainzService.lookupRecording(id,{signal:active.signal,metrics:perf.providers.musicbrainz,retry:false,maxCooldownMs:0})
        : await musicBrainzService.lookupRecording(id);
      if (mbid(recording?.id)!==id) {
        throw new Error("Resposta de gravação inválida.");
      }
      if (recording.length!=null && (!Number.isInteger(recording.length) || !validDuration(recording.length))) {
        throw new Error("Duração de gravação inválida.");
      }
      return validDuration(recording.length);
    }]);
  }
  const sdk = spotifySdk(true);
  const directSpotify = track.spotifyId && typeof sdk?.tracks?.get === "function";
  if (directSpotify || typeof sdk?.search === "function") {
    options.push(["spotify",directSpotify ? track.spotifyId : context,async(active,perf)=>{
      const metric=perf.providers.spotify;
      let candidate;
      if (directSpotify) {
        perf.spotifySdkByMethod.lookup++;
        candidate=await sdk.tracks.get(track.spotifyId);
        if (candidate?.error || providerStatus(candidate)>=400) throw candidate;
        if (!candidate || typeof candidate!=="object" || candidate.id!==track.spotifyId) {
          throw Object.assign(new Error("Resposta de faixa inválida."),{durationKind:"incompatible"});
        }
      } else {
        perf.spotifySdkByMethod.search++;
        const response=await sdk.search('track:"' + track.name.replace(/"/g,"") + '" artist:"' +
          track.artist.replace(/"/g,"") + '"',["track"],undefined,5);
        if (response?.error || providerStatus(response)>=400) throw response;
        const items=response?.tracks?.items;
        if (!Array.isArray(items)) {
          throw Object.assign(new Error("Busca de faixas inválida."),{durationKind:"incompatible"});
        }
        candidate=items.find(item => item && norm(item.name) === norm(track.name) &&
          exactCredit(track.artist,arr(item.artists).map(artist=>artist?.name)) &&
          (!track.album || norm(item.album?.name) === norm(track.album)));
        if (!candidate) {
          durationSuccess(metric,items.length ? "incompatible" : "not_found");
          return null;
        }
      }
      const duration=validDuration(candidate.duration_ms);
      if (!duration) throw Object.assign(new Error("Duração Spotify inválida."),{durationKind:"incompatible"});
      durationSuccess(metric,"resolved");
      return duration;
    }]);
  }
  options.push(["deezer",context,async (active,perf)=>{
    const query = 'track:"' + track.name.replace(/"/g,"") + '" artist:"' + track.artist.replace(/"/g,"") + '"';
    const response = await secondaryJson(CFG.deezerURL + "/search?q=" + encodeURIComponent(query) + "&limit=5",active,perf);
    if (response === DURATION_CANCELLED) return response;
    if (!Array.isArray(response?.data) || response.error) throw new Error("Busca de faixas inválida.");
    const candidate = response.data.find(item => norm(item.title) === norm(track.name) &&
      exactCredit(track.artist,[item.artist?.name]) && (!track.album || norm(item.album?.title) === norm(track.album)));
    return validDuration(Number(candidate?.duration)*1000);
  }]);
  return options;
}

const durationRequestPools = globalThis.__ntnReportDurationRequests ||= new WeakMap();
let durationRequests = durationRequestPools.get(dv.app.vault);
if (!durationRequests) durationRequestPools.set(dv.app.vault,durationRequests = new Map());
const durationSpotifyGate = globalThis[Symbol.for("note-to-note.report.spotify.duration")] ||=
  {pending:Promise.resolve(),nextAt:0,blockedUntil:0,reason:null};
function providerStatus(error) {
  return Number(error?.status ?? error?.statusCode ?? error?.response?.status ?? error?.error?.status) ||
    Number(String(error?.message || "").match(/\bHTTP\s+(\d{3})\b/)?.[1]) || 0;
}
function durationRetryWait(error) {
  const seconds=Number(error?.retryAfter);
  return Math.max(Number(error?.retryAfterMs) || 0,Number.isFinite(seconds) ? seconds*1000 : 0,
    listenBrainzRetryDelay(error?.response || error));
}
function durationSpotifyRequest(operation,active,perf) {
  const queued=reportNow(), metric=perf.providers.spotify;
  const task=durationSpotifyGate.pending.then(async()=>{
    metric.queueMs+=reportNow()-queued;
    if (!active()) return DURATION_CANCELLED;
    if (metric.suspensionReason || durationSpotifyGate.blockedUntil>Date.now()) {
      throw Object.assign(new Error("Spotify em pausa."),{deferred:true});
    }
    const wait=Math.max(0,durationSpotifyGate.nextAt-Date.now());
    if (!durationAdmitted(active,perf,"spotify",wait)) throw {durationBudget:true};
    if (wait && await timedReportWait(perf,"spotify","limiterMs",sleep(wait),active)===DURATION_CANCELLED) return DURATION_CANCELLED;
    if (!active()) return DURATION_CANCELLED;
    durationSpotifyGate.nextAt=Date.now()+150;
    perf.spotifySdkCalls++;
    const started=reportNow();
    try { return await operation(); }
    catch (error) {
      const {kind,status,responseStatus,source}=spotifyFailure(error);
      if (status) countMetric(perf.spotifyStatusHints,source+":"+status);
      if (responseStatus) {
        perf.spotifyHttpResponsesObserved++;
        countMetric(metric.httpStatuses,responseStatus);
      }
      if (kind==="not_found") {
        durationSuccess(metric,kind);
        return null;
      }
      metric.failures++;
      durationFailure(metric,kind);
      const delay=durationRetryWait(error);
      metric.retryAfterMsMax=Math.max(metric.retryAfterMsMax,delay);
      const rateLimited=kind==="rate_limit" || kind==="rate_limit_or_quota";
      const hardStop=rateLimited || ["quota_exceeded","quota_suspected","authentication","forbidden"].includes(kind);
      if (hardStop || metric.consecutiveFailures>=3) {
        suspendDurationProvider(perf,"spotify",kind);
        const pause=rateLimited ? 3000 : hardStop ? 60000 : 5000;
        durationSpotifyGate.blockedUntil=Math.max(durationSpotifyGate.blockedUntil,Date.now()+Math.max(pause,delay));
        durationSpotifyGate.reason=kind;
      } else if (delay>0) {
        suspendDurationProvider(perf,"spotify",kind);
        durationSpotifyGate.blockedUntil=Math.max(durationSpotifyGate.blockedUntil,Date.now()+delay);
        durationSpotifyGate.reason=kind;
      }
      throw error;
    } finally { updateRequestEstimate(metric,reportNow()-started); }
  });
  durationSpotifyGate.pending=task.catch(()=>{});
  return task;
}

function durationMissed(key) {
  const until = durationMisses.get(key);
  if (until > Date.now()) return true;
  if (until) durationMisses.delete(key);
  return false;
}
function knownEmptyDuration(key) {
  const until=Date.now()+DURATION_MISS_TTL;
  durationMisses.set(key,until);
  durationMissDirty.set(key,until);
}

function durationCoolingDown(provider,key,perf) {
  return durationMissed(key) || durationFailures.get(key)>Date.now() || durationUnavailable(provider,perf);
}

function durationUnavailable(provider,perf) {
  return perf.providers[provider].suspensionReason ||
    (provider==="spotify" && durationSpotifyGate.blockedUntil>Date.now() && durationSpotifyGate.reason) ||
    (provider==="deezer" && secondaryBlockedUntil>Date.now() && "cooldown");
}

function countDurationCooldown(perf,provider) {
  perf.cooldownSkipped++;
  const metric=perf.providers[provider];
  metric.cooldownSkipped++;
  const reason=durationUnavailable(provider,perf);
  if (reason) {
    metric.lastPauseReason=reason;
    metric.unavailableSkipped++;
    perf.unavailableSkipped++;
  }
}

async function queryDuration(option,recordingKey,active,perf) {
  const provider=option[0], metric=perf.providers[provider];
  const started=reportNow();
  const limit=Math.max(4500,metric.estimatedRequestMs+1000);
  const window=durationWindow(active,Math.min(limit,active.remaining?.() ?? limit));
  try {
    return await queryDurationInWindow(option,recordingKey,window,perf);
  } finally {
    if (!window.remaining() && active()) {
      metric.timedOutWaitMs+=reportNow()-started;
      durationFailure(metric,"operation_timeout");
      // The SDK/Obsidian transport may still own this provider's serial queue.
      suspendDurationProvider(perf,provider,"operation_timeout");
    }
    window.dispose();
  }
}

async function queryDurationInWindow(option,recordingKey,active,perf) {
  const [provider,identity,operation] = option;
  const key = provider + ":" + identity;
  if (durationCoolingDown(provider,key,perf)) {
    countDurationCooldown(perf,provider);
    return null;
  }
  while (active()) {
    let task = durationRequests.get(key);
    const shared=Boolean(task);
    if (shared) {
      perf.deduplicated++;
      perf.providers[provider].sharedJoins++;
    } else {
      if (!durationAdmitted(active,perf,provider)) return null;
      const value = ()=>{
        if (provider==="deezer") return operation(active,perf);
        if (provider==="musicbrainz" && musicBrainzMode==="legacy") {
          return measureReportMusicBrainz(perf,()=>operation(active,perf));
        }
        return measureProvider(perf,provider,()=>operation(active,perf));
      };
      task = Promise.resolve().then(async()=>{
        if (!active()) return DURATION_CANCELLED;
        if (durationCoolingDown(provider,key,perf)) return {deferred:true};
        perf.individualQueries++;
        const metric=perf.providers[provider], started=reportNow();
        try {
          const ms = provider==="spotify" ? await durationSpotifyRequest(value,active,perf) : await value();
          if (ms!==DURATION_CANCELLED) {
            if (provider!=="spotify") durationSuccess(metric,ms ? "resolved" : "not_found");
            if (validDuration(ms)) {
              rememberDuration(recordingKey,{durationMs:ms,source:provider});
              if (!active()) saveDurationCache(perf);
            }
          }
          return ms === DURATION_CANCELLED ? ms : {durationMs:ms};
        } catch (error) {
          if (error===DURATION_CANCELLED || error?.name==="AbortError") return DURATION_CANCELLED;
          if (error?.durationBudget) return {budget:true};
          if (error?.deferred) return {deferred:true};
          const status=providerStatus(error);
          if (provider!=="spotify") {
            if (status===404) durationSuccess(metric,"not_found");
            else {
              const kind=status===429 ? "rate_limit" : status===401 || status===403 ? "access_denied" :
                status>=500 || status===408 || error?.network ? "temporary_unavailable" : "unknown";
              durationFailure(metric,kind);
              if ([401,403,429].includes(status) || metric.consecutiveFailures>=2) {
                suspendDurationProvider(perf,provider,kind);
              }
            }
          }
          return status===404 ? {durationMs:null} : {temporary:true,wait:Math.max(30000,durationRetryWait(error))};
        } finally {
          if (provider!=="spotify") updateRequestEstimate(metric,reportNow()-started);
        }
      }).finally(()=>durationRequests.delete(key));
      durationRequests.set(key,task);
    }
    const result = shared ? await timedReportWait(perf,provider,"sharedMs",task,active) :
      await waitReportOperation(task,active);
    if (result === DURATION_CANCELLED) continue;
    if (result.budget) return null;
    if (result.deferred) {
      if (provider==="musicbrainz") suspendDurationProvider(perf,provider,"cooldown");
      countDurationCooldown(perf,provider);
      return null;
    }
    if (result.temporary) {
      durationFailures.delete(key);
      durationFailures.set(key,Date.now()+result.wait);
      if (durationFailures.size>2*DURATION_MISS_LIMIT) durationFailures.delete(durationFailures.keys().next().value);
      return null;
    }
    if (!result.durationMs) {
      knownEmptyDuration(key);
      return null;
    }
    return {durationMs:result.durationMs,source:provider};
  }
  return null;
}

function pendingDurationGroups(groups) {
  return groups.filter(([,plays])=>plays.some(play=>!validDuration(play.durationMs)))
    .sort((a,b)=>b[1].length-a[1].length);
}

function applyCachedRecordings(groups,perf) {
  if (typeof musicBrainzService?.getCachedRecordingDurations!=="function") return;
  const unresolved=groups.filter(([key,plays])=>mbid(plays[0].recordingMbid)===key &&
    plays.some(play=>!validDuration(play.durationMs)));
  if (!unresolved.length) return;
  const started=reportNow();
  const cached=musicBrainzService.getCachedRecordingDurations(unresolved.map(([id])=>id));
  for (const [id,plays] of unresolved) {
    const durationMs=validDuration(cached.get(id));
    if (!durationMs) continue;
    const info={durationMs,source:"musicbrainz"};
    rememberDuration(id,info);
    perf.serviceLocalBenefitedListens+=fillDurations(plays,info);
    perf.serviceLocalResolved++;
  }
  perf.cacheLookupMs+=reportNow()-started;
}

async function enrichDurationBatches(groups,parent,perf,progress) {
  const started=reportNow();
  const pending=pendingDurationGroups(groups);
  const eligible=pending.filter(([key,plays])=>mbid(plays[0].recordingMbid)===key);
  perf.batchEligible=eligible.length;
  perf.withoutMbid=pending.length-eligible.length;
  if (musicBrainzMode!=="native" || !eligible.length) {
    perf.batchEndReason=eligible.length ? "service_unavailable" : "no_eligible_recordings";
    return;
  }
  const selected=eligible.slice(0,DURATION_BATCH_RECORDINGS);
  const eligibleListens=eligible.reduce((sum,[,plays])=>sum+plays.length,0);
  const pendingListens=pending.reduce((sum,[,plays])=>sum+plays.length,0);
  // Leave time for individual sources, especially when most affected listens lack a usable MBID.
  const slice=eligibleListens*2>=pendingListens ? 20000 : 16000;
  perf.batchBudgetMs=Math.min(slice,parent.remaining?.() ?? slice);
  const active=durationWindow(parent,perf.batchBudgetMs);
  const metric=perf.providers.musicbrainz, transport=perf.batchTransport;
  let transientFailures=0;
  const saveMatches=(plays,info)=>{
    if (!info || !active()) return;
    const count=fillDurations(plays,info);
    if (count) {
      perf.batchResolved++;
      perf.batchBenefitedListens+=count;
      metric.benefitedListens+=count;
    }
  };
  async function getBatch(ids) {
    for (let attempt=0; durationAdmitted(active,perf,"musicbrainz"); attempt++) {
      let failure, result;
      const mark=Object.fromEntries(Object.entries(transport).filter(([,value])=>typeof value==="number"));
      const statuses={...transport.httpStatuses};
      const requestStarted=reportNow();
      perf.batchAttempts++;
      try {
        result=await measureProvider(perf,"musicbrainz",()=>musicBrainzService.searchRecordingDurations(
          ids,{signal:active.signal,metrics:transport,retry:false,maxCooldownMs:0}
        ));
      } catch (error) { failure=error; }
      finally {
        const calls=transport.httpCalls-mark.httpCalls;
        perf.batchHttpSubmitted+=calls*ids.length;
        if (calls) updateRequestEstimate(metric,reportNow()-requestStarted);
        for (const [key,previous] of Object.entries(mark)) {
          if (key==="retryAfterMsMax") metric[key]=Math.max(metric[key],transport[key]);
          else metric[key]+=transport[key]-previous;
        }
        for (const [status,count] of Object.entries(transport.httpStatuses)) {
          metric.httpStatuses[status]=(metric.httpStatuses[status] || 0)+count-(statuses[status] || 0);
        }
      }
      if (result) {
        durationSuccess(metric,result.durations.size===ids.length ? "resolved" : "partial");
        return result;
      }
      if (!active() || failure?.name==="AbortError") return null;
      const status=providerStatus(failure);
      const kind=status ? "http"+status : failure?.network ? "network" :
        failure?.deferred ? "cooldown" : "invalid_response";
      durationFailure(metric,kind);
      perf.batchInterrupted++;
      if (failure?.deferred) countDurationCooldown(perf,"musicbrainz");
      else {
        perf.batchFailures++;
        countMetric(perf.batchFailureKinds,kind);
      }
      const transient=failure?.deferred || failure?.network || !status || status===408 || status===429 || status>=500;
      const wait=Math.max(1000,durationRetryWait(failure))+50;
      if (!transient || metric.consecutiveFailures>=2 || ++transientFailures>=DURATION_BATCH_FAILURE_LIMIT || wait>4050) {
        suspendDurationProvider(perf,"musicbrainz",!transient ? kind : wait>4050 ? "retry_after" : "persistent_failure");
        return null;
      }
      if (!durationAdmitted(active,perf,"musicbrainz",wait)) {
        perf.batchEndReason="batch_budget";
        suspendDurationProvider(perf,"musicbrainz","cooldown_exceeds_batch_budget");
        return null;
      }
      if (await timedReportWait(perf,"musicbrainz","retryMs",sleep(wait),active)===DURATION_CANCELLED || !active()) {
        perf.batchEndReason="batch_budget";
        suspendDurationProvider(perf,"musicbrainz","cooldown_exceeds_batch_budget");
        return null;
      }
      perf.batchResumed++;
      if (attempt || perf.batchRetries>=DURATION_BATCH_RETRIES) return null;
      perf.batchRetries++;
    }
    if (active()) perf.batchEndReason="batch_budget";
    return null;
  }
  try {
    for (let offset=0; active() && !perf.musicBrainzDeferred && !perf.batchEndReason && offset<selected.length; offset+=DURATION_BATCH_SIZE) {
      progress("Identificando durações em lotes · " + Math.min(offset+DURATION_BATCH_SIZE,selected.length) + " de " + selected.length);
      const wanted=new Map(), observed=new Map();
      const chunk=selected.slice(offset,offset+DURATION_BATCH_SIZE).map(([id,plays])=>({
        id,plays,individual:durationRequests.get("musicbrainz:"+id),batch:durationRequests.get("batch:"+id)
      }));
      for (const {id,plays,individual,batch} of chunk) {
        const shared=individual || batch;
        if (shared) {
          if (!observed.has(shared)) {
            perf.deduplicated++;
            metric.sharedJoins++;
            perf.batchReportSharedJoins++;
            observed.set(shared,await timedReportWait(perf,"musicbrainz","sharedMs",shared,active));
          }
          if (!active()) return;
          const previous=observed.get(shared);
          if (individual && previous?.durationMs) {
            const info={durationMs:previous.durationMs,source:"musicbrainz"};
            rememberDuration(id,info);
            metric.benefitedListens+=fillDurations(plays,info);
            perf.individualReused++;
            continue;
          }
          const info=batch && previous?.get?.(id);
          if (info) { rememberDuration(id,info); saveMatches(plays,info); continue; }
        }
        if (durationCache[id]) {
          fillDurations(plays,durationCache[id]);
          perf.batchLocalReuse++;
          continue;
        }
        wanted.set(id,plays);
      }
      if (!wanted.size || !active()) continue;
      const ids=[...wanted.keys()];
      const task=(async()=>{
        if (!durationAdmitted(active,perf,"musicbrainz")) {
          perf.batchEndReason="batch_budget";
          return new Map();
        }
        perf.batches++;
        perf.batchSubmitted+=ids.length;
        const result=await getBatch(ids);
        if (!result) return new Map();
        const durations=new Map([...result.durations].map(([id,durationMs])=>[id,{durationMs,source:"musicbrainz"}]));
        perf.batchUnexpected+=result.unexpected;
        perf.batchDuplicates+=result.duplicates;
        perf.batchInvalidDuration+=result.invalidDurations;
        if (durations.size!==ids.length) perf.batchIncomplete++;
        for (const [id,info] of durations) rememberDuration(id,info);
        saveDurationCache(perf);
        return durations;
      })().finally(()=>{
        for (const id of ids) durationRequests.delete("batch:"+id);
      });
      for (const id of ids) durationRequests.set("batch:"+id,task);
      const durations=await waitReportOperation(task,active);
      if (!active()) return;
      for (const [id,plays] of wanted) saveMatches(plays,durations.get(id));
    }
  } finally {
    perf.batchEndReason ||= !parent() ? (parent.remaining?.()===0 ? "remote_budget" : "cancelled") : !active() ? "batch_budget" :
      perf.musicBrainzDeferred ? "provider_suspended" : "candidates_processed";
    if (perf.batchEndReason==="batch_budget" && metric.pending) {
      suspendDurationProvider(perf,"musicbrainz","batch_operation_pending");
    }
    active.dispose();
    saveDurationCache(perf);
    perf.batchMs+=reportNow()-started;
    perf.batchHttpCalls=transport.httpCalls;
  }
}

async function enrichDurations(groups,active,perf,progress) {
  const started=reportNow();
  const selected=[];
  for (const [key,plays] of pendingDurationGroups(groups)) {
    const options=durationProviderOptions(plays[0]).filter(([provider,identity])=>{
      if (!durationCoolingDown(provider,provider+":"+identity,perf)) return true;
      countDurationCooldown(perf,provider);
      return false;
    });
    if (!options.length) continue;
    selected.push([key,plays,options]);
    if (selected.length === DURATION_LOOKUP_LIMIT) break;
  }
  perf.individualSelected=selected.length;
  let next=0,done=0,deezer=Promise.resolve();
  progress("Identificando durações · 0 de " + selected.length);
  function finishOne() {
    done++;
    if (active()) progress("Identificando durações · " + done + " de " + selected.length);
    if (durationDirty.size + durationMissDirty.size >= 32) saveDurationCache(perf);
  }
  async function resolve(option,key,plays) {
    if (!active()) return false;
    const cached=durationCache[key];
    if (cached) {
      const filled=fillDurations(plays,cached);
      perf.individualCacheReused++;
      perf.individualCacheBenefitedListens+=filled;
      return true;
    }
    const info=await queryDuration(option,key,active,perf);
    if (!info || !active()) return false;
    const filled=fillDurations(plays,info);
    if (filled) {
      rememberDuration(key,info);
      perf.lookupResolved++;
      perf.individualResolvedBy[info.source]++;
      perf.providers[info.source].benefitedListens+=filled;
    }
    return Boolean(filled);
  }
  async function worker() {
    while (active() && next < selected.length) {
      const [key,plays,options] = selected[next++];
      let resolved=false, fallback;
      for (const option of options) {
        if (option[0]==="deezer") { fallback=option; continue; }
        if (await resolve(option,key,plays)) { resolved=true; break; }
      }
      if (!resolved && fallback) {
        const option=fallback;
        // Keep the paced fallback from occupying all workers when Spotify can still resolve tracks.
        deezer=deezer.then(async()=>{
          if (!active()) return;
          await resolve(option,key,plays);
          if (active()) finishOne();
        });
      } else if (active()) {
        finishOne();
      }
    }
  }
  try {
    await Promise.all(Array.from({length:Math.min(DURATION_WORKERS-1,selected.length)},worker));
    await waitReportOperation(deezer,active);
  } finally {
    perf.individualCompleted=done;
    perf.individualUnprocessed=selected.length-done;
    perf.lookupMs+=reportNow()-started;
  }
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
  if(spotifyArtistCache[key]){
    const {id,name,images,url}=spotifyArtistCache[key];
    return {id,name,images,url};
  }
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
      const detail={id:entity.id,name:entity.name,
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

// EVOLUÇÃO
// ============================================================

function evolution(scrobbles,period=state.period) {
  const map=new Map();
  const formatter=new Intl.DateTimeFormat("pt-BR",period==="year" ?
    {month:"short"} : {day:"2-digit",month:"2-digit"});
  for (const track of scrobbles) {
    const key=formatter.format(track.uts * 1000);
    map.set(key,(map.get(key) || 0)+1);
  }
  return [...map.entries()];
}

// ============================================================
// TEMPO
// ============================================================

function listeningTime(scrobbles) {
  let knownSeconds=0, known=0;
  for (const track of scrobbles) {
    const duration=validDuration(track.durationMs);
    if (duration) { knownSeconds += duration/1000; known++; }
  }
  const unknown=scrobbles.length-known;
  const coverage=scrobbles.length ? known/scrobbles.length : 0;
  const adaptive=known>0 && coverage>=0.5;
  const estimateSeconds=adaptive ? knownSeconds/known : ESTIMATED_SECONDS_PER_SCROBBLE;
  return {estimated:knownSeconds+unknown*estimateSeconds, known, unknown, coverage,
    estimateSeconds, estimateMethod:unknown ? (adaptive ? "adaptive" : "fixed") : "none"};
}

function durationEstimateLabel(listening) {
  const minutes=(listening.estimateSeconds/60).toLocaleString("pt-BR",{maximumFractionDigits:2});
  return minutes+" min";
}
function durationEstimateSummary(listening) {
  if (!listening.unknown) return "Nenhuma escuta com duração estimada.";
  return reportNumber(listening.unknown)+" escutas com duração estimada em "+durationEstimateLabel(listening)+
    " cada · "+(listening.estimateMethod==="adaptive" ? "média das reproduções identificadas no período" : "valor fixo (cobertura inferior a 50%)");
}

// CSS
// ============================================================

const CSS = `
/* NTN VISUAL — START */
/* Tokens e aliases locais */
.ntn-experiment-report.ntn-visual {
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
}

/* Estrutura geral e tipografia */
.ntn-experiment-report.ntn-visual *,
.ntn-experiment-report.ntn-visual *::before,
.ntn-experiment-report.ntn-visual *::after { box-sizing:border-box; }
.ntn-experiment-report.ntn-visual > * { min-width:0; }
.ntn-experiment-report.ntn-visual .hero { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin-bottom:12px; padding-bottom:17px; border-bottom:1px solid var(--ntn-ui-border); }
.ntn-experiment-report.ntn-visual .hero-main { min-width:0; }
.ntn-experiment-report.ntn-visual .hero-main::before { content:"NOTE TO NOTE / RELATÓRIO"; display:block; margin-bottom:8px; color:var(--ntn-ui-accent); font-size:10px; font-weight:800; letter-spacing:2px; }
.ntn-experiment-report.ntn-visual h1 { margin:0; font-size:clamp(25px,3.5vw,34px); font-weight:750; line-height:1.18; letter-spacing:-.035em; overflow-wrap:anywhere; }
.ntn-experiment-report.ntn-visual :is(h2,h3) { line-height:1.3; overflow-wrap:anywhere; }
.ntn-experiment-report.ntn-visual :is(summary,label) { overflow-wrap:anywhere; }
.ntn-experiment-report.ntn-visual summary { min-height:32px; cursor:pointer; }
.ntn-experiment-report.ntn-visual .subtitle,
.ntn-experiment-report.ntn-visual .section-subtitle,
.ntn-experiment-report.ntn-visual .stat-label,
.ntn-experiment-report.ntn-visual .tp-label,
.ntn-experiment-report.ntn-visual .tp-status { color:var(--ntn-ui-muted)!important; }
.ntn-experiment-report.ntn-visual .subtitle { margin-top:4px; font-size:.9em; }
.ntn-experiment-report.ntn-visual .section-title { margin-bottom:3px; font-size:17px; font-weight:800; }
.ntn-experiment-report.ntn-visual .section-subtitle { margin-bottom:13px; font-size:.78em; }

/* Painéis, métricas, listas e gráficos */
.ntn-experiment-report.ntn-visual .panel,
.ntn-experiment-report.ntn-visual .stat,
.ntn-experiment-report.ntn-visual .card { border:1px solid var(--ntn-ui-border)!important; border-radius:var(--ntn-ui-radius)!important; background:var(--ntn-ui-surface)!important; }
.ntn-experiment-report.ntn-visual .panel { margin-bottom:12px; padding:20px!important; }
.ntn-experiment-report.ntn-visual .stats { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; margin-bottom:12px; }
.ntn-experiment-report.ntn-visual .stat { padding:14px; }
.ntn-experiment-report.ntn-visual .stat-value { color:var(--ntn-ui-accent); font-size:1.35em; font-weight:800; font-variant-numeric:tabular-nums; }
.ntn-experiment-report.ntn-visual .stat-label { margin-top:3px; font-size:.73em; }
.ntn-experiment-report.ntn-visual .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(180px,1fr)); gap:10px; }
.ntn-experiment-report.ntn-visual .card { overflow:hidden; transition:transform .12s ease,border-color .12s ease; }
.ntn-experiment-report.ntn-visual .card:hover { border-color:var(--ntn-ui-accent)!important; transform:translateY(-1px); }
.ntn-experiment-report.ntn-visual .cover { display:block; width:100%; aspect-ratio:1; object-fit:cover; }
.ntn-experiment-report.ntn-visual .card-body { padding:10px; }
.ntn-experiment-report.ntn-visual .card-title { font-weight:750; line-height:1.2; }
.ntn-experiment-report.ntn-visual .card-subtitle { margin-top:3px; color:var(--ntn-ui-muted); font-size:.78em; }
.ntn-experiment-report.ntn-visual .card-meta { display:flex; flex-wrap:wrap; gap:5px; margin-top:8px; }
.ntn-experiment-report.ntn-visual .badge { padding:3px 6px; border-radius:5px; background:var(--ntn-ui-bg); color:var(--ntn-ui-muted); font-size:.68em; }
.ntn-experiment-report.ntn-visual .artist-list,
.ntn-experiment-report.ntn-visual .track-list { display:flex; flex-direction:column; gap:7px; }
.ntn-experiment-report.ntn-visual .row { display:flex; align-items:center; gap:11px; padding:8px; border:1px solid var(--ntn-ui-border); border-radius:10px; background:var(--ntn-ui-bg); }
.ntn-experiment-report.ntn-visual .row-cover { display:block; width:68px; height:68px; flex:0 0 68px; border-radius:9px; object-fit:cover; }
.ntn-experiment-report.ntn-visual .artist-cover { display:block; width:68px; height:68px; flex:0 0 68px; border-radius:50%; background:var(--ntn-ui-bg); object-fit:cover; }
.ntn-experiment-report.ntn-visual .row-info { min-width:0; flex:1; }
.ntn-experiment-report.ntn-visual .row-title { overflow:hidden; font-weight:750; text-overflow:ellipsis; white-space:nowrap; }
.ntn-experiment-report.ntn-visual .row-subtitle { margin-top:2px; color:var(--ntn-ui-muted); font-size:.77em; }
.ntn-experiment-report.ntn-visual .row-count { color:var(--ntn-ui-accent); font-size:.85em; font-weight:800; }
.ntn-experiment-report.ntn-visual .bars { display:flex; flex-direction:column; gap:9px; }
.ntn-experiment-report.ntn-visual .bar-row { display:grid; grid-template-columns:minmax(95px,145px) minmax(0,1fr) 52px; align-items:center; gap:8px; }
.ntn-experiment-report.ntn-visual .bar-name { font-size:.78em; }
.ntn-experiment-report.ntn-visual .bar-bg { height:8px; overflow:hidden; border-radius:5px; background:var(--ntn-ui-bg); }
.ntn-experiment-report.ntn-visual .bar-fill { height:100%; border-radius:5px; background:var(--ntn-ui-accent); }
.ntn-experiment-report.ntn-visual .bar-value { color:var(--ntn-ui-muted); font-size:.72em; text-align:right; }
.ntn-experiment-report.ntn-visual .loading { padding:30px; color:var(--ntn-ui-muted); text-align:center; }
.ntn-experiment-report.ntn-visual .empty { padding:25px; color:var(--ntn-ui-muted); text-align:center; }

/* Controles e estados */
.ntn-experiment-report.ntn-visual .periods,
.ntn-experiment-report.ntn-visual .tabs { display:flex; min-width:0; flex-wrap:wrap; gap:8px; }
.ntn-experiment-report.ntn-visual .periods { margin:12px 0 7px; }
.ntn-experiment-report.ntn-visual .tabs { margin:8px 0 15px; }
.ntn-experiment-report.ntn-visual .export-button { flex:0 0 auto; font-weight:750; }
.ntn-experiment-report.ntn-visual .hero-actions,
.ntn-experiment-report.ntn-visual .tp-actions { display:flex; align-items:center; flex-wrap:wrap; gap:7px; }
.ntn-experiment-report.ntn-visual .hero-actions { justify-content:flex-end; gap:6px; }
.ntn-experiment-report.ntn-visual button {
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
.ntn-experiment-report.ntn-visual button:hover:not(:disabled) { border-color:var(--ntn-ui-accent)!important; }
.ntn-experiment-report.ntn-visual :is(.hero-actions,.periods,.tp-choices,.tp-actions) button:hover:not(:disabled):not(.active):not(.is-active):not(.export-button):not(.nr-apply) { background:var(--ntn-ui-raised)!important; color:var(--ntn-ui-text)!important; }
.ntn-experiment-report.ntn-visual :is(.export-button,.nr-apply,button.active,button.is-active) { border-color:var(--ntn-ui-accent)!important; background:var(--ntn-ui-selected)!important; color:var(--ntn-ui-text)!important; }
.ntn-experiment-report.ntn-visual button:disabled { opacity:.5; cursor:default; }
.ntn-experiment-report.ntn-visual :is(button,input,select,textarea,a,summary):focus-visible { outline:2px solid var(--ntn-ui-accent); outline-offset:3px; }
.ntn-experiment-report.ntn-visual :is(input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea) {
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
.ntn-experiment-report.ntn-visual :is(input[type=checkbox],input[type=radio],input[type=range]) { accent-color:var(--ntn-ui-accent); }
.ntn-experiment-report.ntn-visual .nr-custom-range { display:flex; align-items:center; flex-wrap:wrap; gap:7px; margin:7px 0 11px; }
.ntn-experiment-report.ntn-visual .nr-custom-range input[type="date"] { flex:1 1 130px; }
.ntn-experiment-report.ntn-visual .nr-date-field { display:flex; min-width:0; flex:1 1 250px; align-items:center; gap:6px; }
.ntn-experiment-report.ntn-visual .nr-date-field input[type="date"] { min-width:0; flex:1 1 130px; }
.ntn-experiment-report.ntn-visual .nr-custom-range input[type="date"].nr-custom-date-desktop {
  max-width:100%;
  padding:8px 10px;
  direction:ltr;
  text-align:left;
}
.ntn-experiment-report.ntn-visual .nr-custom-range input[type="date"].nr-custom-date-desktop::-webkit-calendar-picker-indicator {
  opacity:0;
}
.ntn-experiment-report.ntn-visual .nr-date-picker {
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
.ntn-experiment-report.ntn-visual .nr-album-details,
.ntn-experiment-report.ntn-visual .nr-missing { margin-top:9px; color:var(--ntn-ui-muted); font-size:11px; line-height:1.7; }
.ntn-experiment-report.ntn-visual .nr-album-details summary,
.ntn-experiment-report.ntn-visual .nr-missing summary { color:var(--ntn-ui-accent); cursor:pointer; }
.ntn-experiment-report.ntn-visual :is(table,pre) { max-width:100%; }
.ntn-experiment-report.ntn-visual pre { overflow-wrap:anywhere; white-space:pre-wrap; }

/* Topster */
.ntn-experiment-report.ntn-visual .tp-controls { display:flex; flex-direction:column; gap:9px; margin-bottom:12px; }
.ntn-experiment-report.ntn-visual .tp-row { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
.ntn-experiment-report.ntn-visual .tp-label { flex:0 0 74px; font-size:.76em; font-weight:700; }
.ntn-experiment-report.ntn-visual .tp-choices { display:flex; min-width:0; flex-wrap:wrap; gap:6px; }
.ntn-experiment-report.ntn-visual .tp-status { min-height:1.4em; margin-bottom:8px; font-size:.78em; }
.ntn-experiment-report.ntn-visual .tp-preview { max-width:100%; min-height:80px; margin-bottom:12px; overflow:auto; }
.ntn-experiment-report.ntn-visual .tp-preview canvas { display:block; width:100%; height:auto; border:1px solid var(--ntn-ui-border); border-radius:6px; }

/* Janela de exportação, anexada ao body pelo próprio módulo */
.ntn-exp-export-overlay { position:fixed; inset:0; z-index:99999; display:flex; align-items:center; justify-content:center; overflow-y:auto; padding:18px; background:rgba(7,10,14,.84); backdrop-filter:blur(6px); }
:where(.ntn-exp-export-overlay) .ntn-exp-export-dialog { width:min(100%,460px); padding:23px; border:1px solid var(--ntn-ui-border); border-radius:12px; background:var(--ntn-ui-surface); color:var(--ntn-ui-text); box-shadow:0 18px 65px rgba(0,0,0,.42); font-family:var(--font-interface); }
:where(.ntn-exp-export-overlay) .ntn-exp-export-eyebrow { margin-bottom:12px; color:var(--ntn-ui-accent); font-size:10px; font-weight:800; letter-spacing:1.7px; }
:where(.ntn-exp-export-overlay) .ntn-exp-export-dialog h2 { margin:0; font-size:21px; font-weight:800; letter-spacing:-.025em; }
:where(.ntn-exp-export-overlay) .ntn-exp-export-dialog p { margin:9px 0 20px; color:var(--ntn-ui-muted); font-size:13px; line-height:1.5; }
:where(.ntn-exp-export-overlay) .ntn-exp-export-actions { display:grid; grid-template-columns:1fr 1fr; gap:9px; }
:where(.ntn-exp-export-overlay) .ntn-exp-export-actions button { min-width:0; min-height:44px; padding:10px; border-radius:7px; font-size:12px; font-weight:750; white-space:normal; }
:where(.ntn-exp-export-overlay) .ntn-exp-export-primary { border:1px solid var(--ntn-ui-accent)!important; background:var(--ntn-ui-selected)!important; color:var(--ntn-ui-text)!important; }
:where(.ntn-exp-export-overlay) .ntn-exp-export-secondary { border:1px solid var(--ntn-ui-border)!important; background:var(--ntn-ui-bg)!important; color:var(--ntn-ui-text)!important; }
:where(.ntn-exp-export-overlay) .ntn-exp-export-actions button:disabled { opacity:.55; }
:where(.ntn-exp-export-overlay) .ntn-exp-export-status { min-height:38px; margin-top:15px; padding:11px 12px; border:1px solid var(--ntn-ui-border); border-radius:6px; background:var(--ntn-ui-bg); color:var(--ntn-ui-text); font-size:12px; line-height:1.45; overflow-wrap:anywhere; }
:where(.ntn-exp-export-overlay) .ntn-exp-export-footer { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-top:15px; padding-top:13px; border-top:1px solid var(--ntn-ui-border); }
:where(.ntn-exp-export-overlay) .ntn-exp-export-footer span { min-width:0; overflow:hidden; color:var(--ntn-ui-muted); font-size:11px; text-overflow:ellipsis; white-space:nowrap; }
:where(.ntn-exp-export-overlay) .ntn-exp-export-footer button { flex-shrink:0; padding:7px 12px; border:1px solid var(--ntn-ui-border); border-radius:6px; background:transparent; color:var(--ntn-ui-text); cursor:pointer; }
.ntn-experiment-report.ntn-visual .ntn-exp-export-copy { border-color:var(--ntn-ui-border)!important; background:var(--ntn-ui-surface)!important; color:var(--ntn-ui-text)!important; }
.ntn-experiment-report.ntn-visual .ntn-exp-export-copy:hover { border-color:var(--ntn-ui-accent)!important; }

/* Responsividade e movimento reduzido */
@media (max-width:700px) {
  .ntn-experiment-report.ntn-visual .hero { align-items:stretch; flex-direction:column; }
  .ntn-experiment-report.ntn-visual .export-button { width:100%; }
  .ntn-experiment-report.ntn-visual .stats { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .ntn-experiment-report.ntn-visual .grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .ntn-experiment-report.ntn-visual .tp-label { flex-basis:100%; }
}
@container (max-width:700px) {
  .ntn-experiment-report.ntn-visual .hero { align-items:stretch; flex-direction:column; }
  .ntn-experiment-report.ntn-visual .export-button { width:100%; }
  .ntn-experiment-report.ntn-visual .stats { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .ntn-experiment-report.ntn-visual .grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .ntn-experiment-report.ntn-visual .tp-label { flex-basis:100%; }
}
@media (max-width:650px) {
  .ntn-experiment-report.ntn-visual { padding:16px 12px 24px!important; }
  .ntn-experiment-report.ntn-visual button { min-height:44px!important; }
  .ntn-experiment-report.ntn-visual :is(input:not([type=checkbox]):not([type=radio]):not([type=range]),select) { min-height:42px; }
}
@container (max-width:650px) {
  .ntn-experiment-report.ntn-visual button { min-height:44px!important; }
  .ntn-experiment-report.ntn-visual :is(input:not([type=checkbox]):not([type=radio]):not([type=range]),select) { min-height:42px; }
}
@media (max-width:600px) {
  .ntn-experiment-report.ntn-visual .hero { gap:9px; }
  .ntn-experiment-report.ntn-visual .hero-actions { justify-content:flex-start; }
  .ntn-experiment-report.ntn-visual .hero-actions button { flex:1 1 125px; }
  .ntn-experiment-report.ntn-visual .bar-row { grid-template-columns:95px minmax(0,1fr) 48px; }
}
@container (max-width:600px) {
  .ntn-experiment-report.ntn-visual .hero { gap:9px; }
  .ntn-experiment-report.ntn-visual .hero-actions { justify-content:flex-start; }
  .ntn-experiment-report.ntn-visual .hero-actions button { flex:1 1 125px; }
  .ntn-experiment-report.ntn-visual .bar-row { grid-template-columns:95px minmax(0,1fr) 48px; }
}
@media (max-width:460px) {
  :where(.ntn-exp-export-overlay) .ntn-exp-export-dialog { padding:18px; }
  :where(.ntn-exp-export-overlay) .ntn-exp-export-actions { grid-template-columns:1fr; }
  .ntn-experiment-report.ntn-visual .hero-actions { width:100%; }
  .ntn-experiment-report.ntn-visual .hero-actions button { flex:1 1 auto; }
}
@container (max-width:460px) {
  .ntn-experiment-report.ntn-visual .hero-actions { width:100%; }
  .ntn-experiment-report.ntn-visual .hero-actions button { flex:1 1 auto; }
}
@media (max-width:430px) {
  .ntn-experiment-report.ntn-visual .grid { grid-template-columns:1fr; }
  .ntn-experiment-report.ntn-visual .row-cover,
  .ntn-experiment-report.ntn-visual .artist-cover { width:58px; height:58px; flex-basis:58px; }
}
@container (max-width:430px) {
  .ntn-experiment-report.ntn-visual .grid { grid-template-columns:1fr; }
  .ntn-experiment-report.ntn-visual .row-cover,
  .ntn-experiment-report.ntn-visual .artist-cover { width:58px; height:58px; flex-basis:58px; }
}
@media (prefers-reduced-motion:reduce) {
  .ntn-experiment-report.ntn-visual *,
  .ntn-experiment-report.ntn-visual *::before,
  .ntn-experiment-report.ntn-visual *::after { animation-duration:.01ms!important; animation-iteration-count:1!important; transition-duration:.01ms!important; scroll-behavior:auto!important; }
}
/* NTN VISUAL — END */

.ntn-experiment-report.ntn-visual {container-type:inline-size;}
@container (max-width:650px) {
 .ntn-experiment-report.ntn-visual button {min-height:44px!important;}
 .ntn-experiment-report.ntn-visual :is(input:not([type=checkbox]):not([type=radio]):not([type=range]),select) {min-height:42px;}
}

 .ntn-experiment-report.ntn-visual {background:linear-gradient(145deg, var(--ntn-ui-wash,var(--ntn-ui-surface)) 0%, var(--ntn-ui-bg) 55%)!important;}
 .ntn-experiment-report.ntn-visual .hero {margin-bottom:var(--ntn-ui-space-4);padding-bottom:var(--ntn-ui-space-3);}
 .ntn-experiment-report.ntn-visual h1 {font:700 clamp(26px,4cqw,38px)/1.12 Georgia, "Times New Roman", serif;}
 .ntn-experiment-report.ntn-visual .panel {background:transparent!important;border:0!important;border-top:1px solid var(--ntn-ui-border)!important;border-radius:0!important;padding:var(--ntn-ui-space-4) 0!important;}
 .ntn-experiment-report.ntn-visual .stat {min-width:0;}
 .ntn-experiment-report.ntn-visual .stat-value {font-family:Georgia, "Times New Roman", serif;}
 .ntn-experiment-report.ntn-visual .row {min-width:0;}
/* R01–R09 — estado, navegação e composição do painel */
.ntn-experiment-report.ntn-visual .hero {align-items:flex-start;gap:16px;margin:0;padding:0 0 24px;border-bottom:1px solid var(--ntn-ui-border);}
.ntn-experiment-report.ntn-visual .report-brand {margin:0 0 4px;color:var(--ntn-ui-muted);font-size:11px;letter-spacing:.12em;font-weight:650;}
.ntn-experiment-report.ntn-visual h1 {font-size:clamp(30px,5.5cqw,52px);font-weight:700;line-height:1.06;color:var(--ntn-ui-text);}
.ntn-experiment-report.ntn-visual .hero .subtitle {margin-top:8px;}
.ntn-experiment-report.ntn-visual .report-actions {display:flex;gap:8px;flex-wrap:nowrap;align-items:flex-start;justify-content:end;}
.ntn-experiment-report.ntn-visual button.report-primary {background:var(--ntn-ui-action,var(--ntn-ui-selected))!important;border-color:var(--ntn-ui-action-border,var(--ntn-ui-border))!important;color:var(--ntn-ui-action-text,var(--ntn-ui-text))!important;}
.ntn-experiment-report.ntn-visual .report-menu {position:relative;}
.ntn-experiment-report.ntn-visual .report-menu > summary {display:grid;place-items:center;width:41px;min-height:38px;border:1px solid var(--ntn-ui-border);border-radius:6px;list-style:none;cursor:pointer;font-size:18px;line-height:1;}
.ntn-experiment-report.ntn-visual :is(.report-menu,.report-rank-detail) summary::-webkit-details-marker {display:none;}
.ntn-experiment-report.ntn-visual .report-menu-options {position:absolute;right:0;top:calc(100% + 5px);z-index:3;min-width:168px;padding:5px;display:grid;gap:4px;background:var(--ntn-ui-raised);border:1px solid var(--ntn-ui-border);border-radius:8px;}
.ntn-experiment-report.ntn-visual .report-menu-options button {text-align:left;}
.ntn-experiment-report.ntn-visual .report-period {display:grid;justify-items:start;gap:5px;margin:16px 0 7px;}
.ntn-experiment-report.ntn-visual .report-period h2 {margin:0;font-size:20px;font-weight:700;}
.ntn-experiment-report.ntn-visual .report-period select {width:min(194px,100%);border-radius:20px!important;padding-inline:13px;}
.ntn-experiment-report.ntn-visual .report-period .nr-custom-range {display:grid;grid-template-columns:repeat(2,minmax(0,1fr)) auto;align-items:end;gap:8px;margin:6px 0;width:100%;}
.ntn-experiment-report.ntn-visual .report-date-group {display:grid;gap:4px;min-width:0;}
.ntn-experiment-report.ntn-visual .report-date-label {color:var(--ntn-ui-muted);font-size:12px;}
.ntn-experiment-report.ntn-visual .report-date-group .nr-date-field {min-width:0;gap:6px;align-items:stretch;}
.ntn-experiment-report.ntn-visual .report-date-group input[type="date"] {width:0;min-width:0;flex:1 1 0;height:var(--ntn-ui-control);box-sizing:border-box;}
.ntn-experiment-report.ntn-visual .report-period .nr-custom-range button {height:var(--ntn-ui-control);box-sizing:border-box;}
@container (max-width:650px) {
 .ntn-experiment-report.ntn-visual .report-date-group input[type="date"],
 .ntn-experiment-report.ntn-visual .report-period .nr-custom-range button {height:44px;}
}
@container (max-width:540px) {
 .ntn-experiment-report.ntn-visual .report-period .nr-custom-range {grid-template-columns:repeat(2,minmax(0,1fr));}
 .ntn-experiment-report.ntn-visual .report-period .nr-apply {grid-column:1/-1;width:100%;}
}
@container (max-width:400px) {
 .ntn-experiment-report.ntn-visual .report-period .nr-custom-range {grid-template-columns:minmax(0,1fr);}
}
.ntn-experiment-report.ntn-visual :is(.report-status,.nr-custom-range,.report-tabs)[hidden] {display:none!important;}
.ntn-experiment-report.ntn-visual button[hidden] {display:none!important;}
.ntn-experiment-report.ntn-visual .tabs.report-tabs {display:flex;flex-wrap:nowrap;justify-content:flex-start;gap:16px;border-bottom:1px solid var(--ntn-ui-border);overflow-x:auto;overflow-y:hidden;scrollbar-width:thin;padding:4px 2px 2px;margin:5px 0 17px;}
.ntn-experiment-report.ntn-visual .report-tabs button {flex:0 0 auto;background:transparent!important;border:0!important;border-bottom:2px solid transparent!important;border-radius:0!important;padding:5px 0!important;color:var(--ntn-ui-muted)!important;white-space:nowrap!important;}
.ntn-experiment-report.ntn-visual .report-tabs button.active {color:var(--ntn-ui-accent)!important;border-bottom-color:var(--ntn-ui-accent)!important;}
.ntn-experiment-report.ntn-visual .report-tabs button:hover:not(:disabled):not(.active) {background:transparent!important;color:var(--ntn-ui-text)!important;}
.ntn-experiment-report.ntn-visual .report-tabs button:focus-visible {outline-offset:-2px;}
.ntn-experiment-report.ntn-visual .report-content {min-width:0;}
.ntn-experiment-report.ntn-visual .report-content > .panel {border:0!important;margin:0 0 16px;padding:4px 0 0!important;}
.ntn-experiment-report.ntn-visual .report-content > .panel > .section-title {margin-bottom:8px;font-size:17px;}
.ntn-experiment-report.ntn-visual .report-content > .stats {grid-template-columns:repeat(4,minmax(0,1fr));}
.ntn-experiment-report.ntn-visual .report-content > .stats .stat {display:flex;flex-direction:column-reverse;justify-content:flex-end;gap:3px;padding:12px;border-color:transparent!important;}
.ntn-experiment-report.ntn-visual .report-content > .stats .stat-value {font-family:inherit;font-size:clamp(17px,2.8cqw,25px);line-height:1.25;color:var(--ntn-ui-text);}
.ntn-experiment-report.ntn-visual .report-content > .stats .stat-label {margin:0;font-size:12px;}
.ntn-experiment-report.ntn-visual .report-highlights {display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.ntn-experiment-report.ntn-visual .report-highlight-card {min-width:0;background:var(--ntn-ui-surface);border-radius:8px;padding:12px;}
.ntn-experiment-report.ntn-visual .report-feature {display:flex;align-items:center;gap:10px;min-width:0;}
.ntn-experiment-report.ntn-visual .report-feature + .report-feature {margin-top:10px;padding-top:10px;border-top:1px solid var(--ntn-ui-border);}
.ntn-experiment-report.ntn-visual .report-feature-copy {min-width:0;overflow-wrap:anywhere;}
.ntn-experiment-report.ntn-visual .report-cover-frame {width:62px;flex:0 0 62px;aspect-ratio:1;overflow:hidden;border-radius:6px;background:var(--ntn-ui-raised);display:grid;place-items:center;}
.ntn-experiment-report.ntn-visual .report-cover-frame.report-circle {border-radius:50%;}
.ntn-experiment-report.ntn-visual .report-cover-image {display:block;width:100%;height:100%;object-fit:cover;}
.ntn-experiment-report.ntn-visual :is(.report-feature-artist,.report-feature-song) .report-cover-frame {width:44px;flex-basis:44px;}
.ntn-experiment-report.ntn-visual .report-feature-album .report-cover-frame {width:85px;flex-basis:85px;}
.ntn-experiment-report.ntn-visual .report-top-albums {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;}
.ntn-experiment-report.ntn-visual .report-top-albums .report-cover-frame {width:100%;max-width:184px;margin:0 0 6px;}
.ntn-experiment-report.ntn-visual .report-top-albums .row-title {overflow-wrap:anywhere;font-size:13px;}
.ntn-experiment-report.ntn-visual button.report-text-action {margin-top:8px;padding-inline:0!important;border:0!important;background:transparent!important;color:var(--ntn-ui-accent)!important;}
.ntn-experiment-report.ntn-visual .report-week-chart {display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;min-height:136px;padding:4px 10px 0;background:var(--ntn-ui-surface);border-radius:8px;}
.ntn-experiment-report.ntn-visual .report-week-column {display:grid;grid-template-rows:1fr auto;gap:3px;text-align:center;color:var(--ntn-ui-muted);font-size:11px;}
.ntn-experiment-report.ntn-visual .report-week-space {height:108px;display:flex;align-items:end;justify-content:center;background:repeating-linear-gradient(to top,var(--ntn-ui-border) 0 1px,transparent 1px 25%);}
.ntn-experiment-report.ntn-visual .report-week-fill {width:min(70%,32px);background:color-mix(in srgb,var(--ntn-ui-accent) 62%,var(--ntn-ui-surface));border-radius:4px 4px 0 0;}
.ntn-experiment-report.ntn-visual .report-week-fill.is-peak {background:var(--ntn-ui-accent);}
.ntn-experiment-report.ntn-visual .report-activity-metrics {display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;}
.ntn-experiment-report.ntn-visual .report-activity-metrics .stat-value {font-family:inherit;font-size:14px;}
.ntn-experiment-report.ntn-visual .report-method {border-top:1px solid var(--ntn-ui-border);padding-block:10px;}
.ntn-experiment-report.ntn-visual .report-method-content {color:var(--ntn-ui-muted);font-size:13px;}
.ntn-experiment-report.ntn-visual .report-rank-detail {border-bottom:1px solid var(--ntn-ui-border);}
.ntn-experiment-report.ntn-visual .report-rank-row {display:grid;grid-template-columns:24px 62px minmax(0,1fr) max-content;align-items:center;gap:10px;padding:12px 0;list-style:none;cursor:pointer;}
.ntn-experiment-report.ntn-visual .report-rank-position {font-size:11px;color:var(--ntn-ui-muted);font-variant-numeric:tabular-nums;}
.ntn-experiment-report.ntn-visual .report-rank-count {text-align:right;min-width:42px;font-variant-numeric:tabular-nums;}
.ntn-experiment-report.ntn-visual .report-rank-row :is(.row-title,.row-subtitle) {overflow-wrap:anywhere;}
.ntn-experiment-report.ntn-visual .report-rank-bar {height:3px;margin-top:5px;border-radius:3px;background:var(--ntn-ui-border);overflow:hidden;}
.ntn-experiment-report.ntn-visual .report-rank-bar div {height:100%;background:var(--ntn-ui-accent);border-radius:3px;}
.ntn-experiment-report.ntn-visual .report-rank-extra {color:var(--ntn-ui-muted);padding:0 8px 10px;font-size:12px;line-height:1.6;overflow-wrap:anywhere;}
.ntn-experiment-report.ntn-visual .report-rank-extra a {color:var(--ntn-ui-accent);}
.ntn-experiment-report.ntn-visual .report-status {margin-top:12px;font-size:12px;color:var(--ntn-ui-muted);}
.ntn-experiment-report.ntn-visual .report-status-ok strong {font-weight:500;}
.ntn-experiment-report.ntn-visual :is(.report-status-retry,.report-status-error) {border:1px solid var(--ntn-ui-border);border-radius:8px;padding:10px 12px;}
.ntn-experiment-report.ntn-visual .report-status-retry strong {color:var(--ntn-ui-warning);}
.ntn-experiment-report.ntn-visual .report-status-error strong {color:var(--ntn-ui-error);}
.ntn-experiment-report.ntn-visual .report-status-actions {margin-top:6px;}
.ntn-experiment-report.ntn-visual .report-status details {margin-top:4px;}
.ntn-experiment-report.ntn-visual .report-status details summary {text-decoration:underline;cursor:pointer;}
@container (max-width:650px) {
 .ntn-experiment-report.ntn-visual .hero {flex-direction:column;align-items:stretch;gap:10px;}
 .ntn-experiment-report.ntn-visual .report-actions {width:100%;justify-content:stretch;}
 .ntn-experiment-report.ntn-visual .report-actions .report-primary {flex:1;}
 .ntn-experiment-report.ntn-visual .report-menu > summary {min-height:44px;}
 .ntn-experiment-report.ntn-visual .report-period select {width:100%;min-height:42px;}
 .ntn-experiment-report.ntn-visual .report-period {justify-items:stretch;}
 .ntn-experiment-report.ntn-visual .report-content > .stats {grid-template-columns:repeat(2,minmax(0,1fr));}
 .ntn-experiment-report.ntn-visual .report-highlights {grid-template-columns:1fr;}
 .ntn-experiment-report.ntn-visual .report-rank-row {grid-template-columns:18px 50px minmax(0,1fr) max-content;gap:8px;}
 .ntn-experiment-report.ntn-visual .report-rank-row .report-cover-frame {width:50px;}
}
@container (max-width:360px) {
 .ntn-experiment-report.ntn-visual .report-rank-row {gap:6px;grid-template-columns:16px 44px minmax(0,1fr) max-content;}
 .ntn-experiment-report.ntn-visual .report-rank-row .report-cover-frame {width:44px;}
 .ntn-experiment-report.ntn-visual .report-top-albums {gap:8px;}
}
.ntn-exp-export-overlay.report-wrapped-overlay {align-items:flex-start;}
.ntn-exp-export-overlay .report-wrapped-dialog {max-height:none;min-width:0;width:min(100%,650px);padding:16px;box-sizing:border-box;}
.ntn-exp-export-overlay .report-wrapped-head {display:flex;align-items:center;justify-content:space-between;gap:8px;}
.ntn-exp-export-overlay .report-wrapped-head button {border:1px solid var(--ntn-ui-border);border-radius:6px;background:var(--ntn-ui-surface);color:var(--ntn-ui-text);min-height:38px;min-width:38px;}
.ntn-exp-export-overlay .report-wrapped-preview {display:grid;place-items:center;margin:12px 0;padding:8px;background:var(--ntn-ui-bg);border-radius:8px;}
.ntn-exp-export-overlay .report-wrapped-preview canvas {display:block;width:min(100%,235px);max-height:52vh;max-width:100%;height:auto;object-fit:contain;}
.ntn-exp-export-overlay .report-wrapped-palettes {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;}
.ntn-exp-export-overlay .report-wrapped-palettes button {min-height:44px;min-width:0;display:grid;justify-items:center;gap:2px;padding:4px;white-space:normal;overflow-wrap:anywhere;border:1px solid var(--ntn-ui-border);border-radius:6px;background:var(--ntn-ui-bg);color:var(--ntn-ui-text);font-size:12px;}
.ntn-exp-export-overlay .report-wrapped-palettes button[aria-pressed="true"] {border-color:var(--ntn-ui-accent);background:var(--ntn-ui-selected);}
.ntn-exp-export-overlay .report-wrapped-swatches {display:flex;gap:2px;}
.ntn-exp-export-overlay .report-wrapped-swatches i {width:14px;height:14px;border-radius:50%;border:1px solid var(--ntn-ui-border);}
.ntn-exp-export-overlay .report-wrapped-format {padding:10px 0;color:var(--ntn-ui-muted);font-size:12px;}
.ntn-exp-export-overlay .report-wrapped-status:empty {display:none;}
.ntn-exp-export-overlay .report-wrapped-dialog button:focus-visible {outline:2px solid var(--ntn-ui-accent);outline-offset:3px;}
@media(max-width:450px) {
 .ntn-exp-export-overlay.report-wrapped-overlay {padding:8px;}
 .ntn-exp-export-overlay .report-wrapped-dialog {padding:12px;}
 .ntn-exp-export-overlay .report-wrapped-preview canvas {max-height:43vh;}
}

 `;

// ============================================================
// COMPONENTES
// ============================================================

function addStyles(root) {
  const style = root.createEl("style");
  style.textContent = CSS;
  ntnAppearance.mount(root);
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

function reportDateRange(bounds) {
  const start = new Date(bounds.from * 1000);
  const end = new Date(bounds.to * 1000);
  const day = date=>String(date.getDate()).padStart(2,"0");
  const month = date=>date.toLocaleDateString("pt-BR",{month:"long"});
  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = sameYear && start.getMonth() === end.getMonth();
  if (sameMonth) {
    const interval = day(start) === day(end) ? day(start) : day(start) + " – " + day(end);
    return interval + " de " + month(end) + " de " + end.getFullYear();
  }
  const left = day(start) + " de " + month(start) + (sameYear ? "" : " de " + start.getFullYear());
  return left + " – " + day(end) + " de " + month(end) + " de " + end.getFullYear();
}

function reportNumber(value) {
  return Number(value || 0).toLocaleString("pt-BR");
}

function reportDuration(seconds) {
  const minutes = Math.round(Math.max(0, Number(seconds) || 0) / 60);
  return reportNumber(minutes) + " min";
}

function rankedReleases(data) {
  return data.releases.filter(release => release.album && release.type !== "single")
    .sort((a, b) => b.scrobbles - a.scrobbles);
}

function leadingAlbum(data) {
  const album = data.albums[0];
  if (!album) return null;
  const edition = data.releases.find(release => release.key === releaseIdentity(album));
  return {...album, image:validImage(edition?.image) || validImage(album.image)};
}

function reportCover(box, image, cls, recover) {
  const frame = box.createDiv({cls:"report-cover-frame " + cls, attr:{"aria-hidden":"true"}});
  addImage(frame,image,"report-cover-image",recover);
  return frame;
}

function renderOverview(root, data, navigate) {
  const stats = root.createDiv({cls:"stats"});
  stat(stats,reportNumber(data.scrobbles.length),"Scrobbles");
  const timeStat=stats.createDiv({cls:"stat"});
  timeStat.createDiv({cls:"stat-value report-duration-value",text:data.durationPending ? "Calculando…" : reportDuration(data.listening.estimated)});
  timeStat.createDiv({cls:"stat-label",text:"Tempo ouvido"});
  timeStat.createDiv({cls:"row-subtitle report-duration-note",text:data.durationPending ? data.durationStage : data.listening.unknown ? "Inclui estimativas" : "Baseado na duração das faixas"});
  stat(stats,reportNumber(data.artists.length),"Artistas");
  stat(stats,reportNumber(data.tracks.length),"Músicas");

  const highlight = panel(root,"Destaques do período");
  const layout = highlight.createDiv({cls:"report-highlights"});
  const joint = layout.createDiv({cls:"report-highlight-card"});
  const [artist, artistCount] = data.artists[0] || [];
  const song = data.tracks[0], album = leadingAlbum(data);
  function feature(parent, label, item, title, subtitle, count, cls, cover) {
    const row = parent.createDiv({cls:"report-feature " + cls});
    if(item) reportCover(row,cover,cls === "report-feature-artist" ? "report-circle" : "");
    const copy = row.createDiv({cls:"report-feature-copy"});
    copy.createDiv({cls:"row-subtitle",text:label});
    copy.createDiv({cls:"row-title",text:item ? title : "—"});
    if(subtitle) copy.createDiv({cls:"row-subtitle",text:subtitle});
    if(item) copy.createDiv({cls:"row-subtitle",text:reportNumber(count) + " escutas"});
  }
  feature(joint,"Artista mais ouvido",artist,artist,"",artistCount,"report-feature-artist",
    artist && (data.artistImages[artistKey(artist)] || bestAlbumOf(data,artist)?.image));
  feature(joint,"Música mais ouvida",song,song?.name,song?.artist,song?.count,"report-feature-song",song?.image);
  feature(layout.createDiv({cls:"report-highlight-card report-hero-album"}),"Álbum mais ouvido",
    album,album?.album,album?.artist,album?.count,"report-feature-album",album?.image);

  renderActivity(root,data);
  const albums = panel(root,"Álbuns em destaque");
  const grid = albums.createDiv({cls:"report-top-albums"});
  for (const item of data.albums.slice(0,3)) {
    const card = grid.createDiv();
    const matching = data.releases.find(release => release.key === releaseIdentity(item));
    reportCover(card,validImage(matching?.image) || item.image,"");
    card.createDiv({cls:"row-title",text:item.album});
    card.createDiv({cls:"row-subtitle",text:reportNumber(item.count) + " escutas"});
  }
  if (data.albums.length) {
    const all = albums.createEl("button",{cls:"report-text-action",text:"Ver todos os álbuns",attr:{type:"button"}});
    all.onclick = () => navigate?.("albums");
  } else albums.createDiv({cls:"empty",text:"Sem álbuns neste período."});

  const coverage = root.createEl("details",{cls:"report-method"});
  coverage.createEl("summary",{text:"Cobertura dos dados e metodologia"});
  const content = coverage.createDiv({cls:"report-method-content"});
  const facts = [
    "Fonte de escutas: ListenBrainz · " + rangeText(data.bounds),
    reportNumber(data.releases.length) + " lançamentos · " + reportNumber(data.catalog.total) + " álbuns no acervo",
    reportNumber(data.catalog.heard) + " lançamentos no acervo · " + reportNumber(data.catalog.new) + " fora do acervo · " + data.catalog.rate + " catalogados",

    "Metadados podem ser enriquecidos pelo catálogo, MusicBrainz, Cover Art Archive, Spotify e Deezer, conforme disponibilidade.",
    "O tempo é uma estimativa pela duração das faixas. O registro de uma escuta não comprova execução integral."
  ];
  for (const text of facts) content.createEl("p",{text});
  content.createEl("p",{cls:"report-duration-coverage",text:data.durationPending ? "Identificando durações…" : reportNumber(data.listening.known)+" escutas com duração conhecida · "+pct(data.listening.coverage)+" de cobertura"});
  content.createEl("p",{cls:"report-duration-estimates",text:data.durationPending ? "" : durationEstimateSummary(data.listening)});
  renderEvolution(content,data);
}

function renderActivity(root,data) {
  const box = panel(root,"Atividade musical");
  const hours = new Array(24).fill(0), days = new Array(7).fill(0);
  for (const track of data.scrobbles) {
    const date = new Date(track.uts * 1000);
    hours[date.getHours()]++;
    days[(date.getDay() + 6) % 7]++;
  }
  const names = ["Segunda","Terça","Quarta","Quinta","Sexta","Sábado","Domingo"];
  const labels = ["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"];
  const day = Math.max(...days), hour = Math.max(...hours);
  const chart = box.createDiv({cls:"report-week-chart",attr:{role:"group","aria-label":"Escutas por dia da semana no fuso local"}});
  for (let i = 0; i < days.length; i++) {
    const col = chart.createDiv({cls:"report-week-column",attr:{title:names[i] + " · " + days[i] + " escutas"}});
    const bar = col.createDiv({cls:"report-week-space"});
    const fill = bar.createDiv({cls:"report-week-fill" + (day && i === days.indexOf(day) ? " is-peak" : "")});
    fill.style.height = (day ? days[i] / day * 100 : 0) + "%";
    col.createSpan({text:labels[i],attr:{"aria-label":names[i] + ": " + days[i] + " escutas"}});
  }
  const metrics = box.createDiv({cls:"report-activity-metrics"});
  stat(metrics,day ? names[days.indexOf(day)] + " · " + reportNumber(day) : "—","Dia mais ativo");
  stat(metrics,hour ? String(hours.indexOf(hour)).padStart(2,"0") + ":00 · " + reportNumber(hour) : "—","Horário mais ativo");
}

function renderRanking(root, heading, items, describe) {
  const box = panel(root,heading,"Ordenado por quantidade de escutas");
  if (!items.length) {
    box.createDiv({cls:"empty",text:"Sem dados neste período."});
    return;
  }
  const list = box.createDiv({cls:"report-ranking"});
  const more = box.createEl("button",{cls:"report-text-action",text:"Mostrar mais",attr:{type:"button"}});
  let shown = 0;
  function nextPage() {
    const end = Math.min(shown + 40,items.length);
    for (let i = shown; i < end; i++) {
      const item = describe(items[i]);
      const details = list.createEl("details",{cls:"report-rank-detail"});
      const row = details.createEl("summary",{cls:"report-rank-row"});
      row.createSpan({cls:"report-rank-position",text:String(i + 1).padStart(2,"0")});
      reportCover(row,item.image,item.circle ? "report-circle" : "",item.recover);
      const info = row.createDiv({cls:"row-info"});
      info.createDiv({cls:"row-title",text:item.name});
      if(item.subtitle) info.createDiv({cls:"row-subtitle",text:item.subtitle});
      const bar = info.createDiv({cls:"report-rank-bar",attr:{"aria-hidden":"true"}});
      bar.createDiv().style.width = 100 * item.count / items[0].count + "%";
      const count = row.createDiv({cls:"report-rank-count"});
      count.createEl("strong",{text:reportNumber(item.count)});
      count.createDiv({cls:"row-subtitle",text:"escutas"});
      const detail = details.createDiv({cls:"report-rank-extra"});
      if (item.durationDetail) details.addEventListener("ntn-duration-ready",()=>{
        if (!details.open) return;
        detail.empty();
        for (const text of item.facts()) detail.createDiv({text});
      });
      details.addEventListener("toggle",()=>{
        if (!details.open) return;
        detail.empty();
        for (const text of item.facts()) detail.createDiv({text});
        if (item.url) detail.createEl("a",{text:"Abrir artista no Spotify",attr:{
          href:item.url,target:"_blank",rel:"noopener noreferrer"
        }});
      });
    }
    shown = end;
    more.hidden = shown >= items.length;
  }
  more.onclick = nextPage;
  nextPage();
}

function renderArtists(root,data) {
  renderRanking(root,"Artistas mais ouvidos",data.artists.map(([artist,count])=>({artist,count})),({artist,count})=>{
    const photo = validImage(data.artistImages[artistKey(artist)]);
    const fallback = bestAlbumOf(data,artist);
    const spotify = spotifyArtistCache[artistKey(artist)];
    const url = photo && spotify?.images?.some(item=>item.url===photo) &&
      /^https:\/\/open\.spotify\.com\/artist\//.test(spotify.url || "") ? spotify.url : "";
    return {
      name:artist,count,image:photo || fallback?.image,circle:true,url,
      recover:async()=>fallback?.image || "",
      facts:()=>{
        const plays = data.scrobbles.filter(track=>trackHasArtist(track,artist));
        const tracks = new Set(plays.map(recordingIdentity)).size;
        return [reportNumber(tracks) + " músicas distintas", fallback?.album ? "Álbum mais ouvido: " + fallback.album : "",
          !photo && fallback?.image ? "Imagem: capa de " + fallback.album : ""].filter(Boolean);
      }
    };
  });
}

function renderTracks(root,data) {
  renderRanking(root,"Músicas mais ouvidas",data.tracks,track=>({
    name:track.name,subtitle:track.artist,count:track.count,image:track.image,
    recover:async()=>{
      const release = data.releases.find(item=>item.key===releaseIdentity(track)) || {...track,key:releaseIdentity(track)};
      const image = await resolveReportCover({...release,image:""},data.library) || await resolveTrackArtwork(track);
      if(image) track.image = image;
      return image;
    },
    facts:()=>[track.album ? "Álbum: " + track.album : "Álbum não identificado",
      track.durationMs ? "Duração da faixa: " + reportDuration(track.durationMs / 1000) : data.durationPending ? "Identificando duração…" : "Duração não identificada (estimativa de " + durationEstimateLabel(data.listening) + " por escuta)"],
    durationDetail:true
  }));
}

function renderAlbums(root,data) {
  const interactionLabels = {
    contact:"Contato",isolated:"Faixas isoladas",session:"Sessão parcial",
    exploration:"Exploração",complete:"Sessão completa"
  };
  renderRanking(root,"Álbuns mais ouvidos",rankedReleases(data).map(release=>({...release,count:release.scrobbles})),release=>({
    name:release.album,subtitle:release.artist,image:release.image,count:release.count,
    facts:()=>{
      const best = release.bestSession;
      const distinct = best ? new Set(best.tracks.map(t=>trackKey(t.artist,t.name))).size : 0;
      return [
        [reportNumber(release.distinctTracks) + " faixas distintas",interactionLabels[release.interaction]].filter(Boolean).join(" · "),
        "Sessões: " + release.sessions.length + " · Maior sessão: " + distinct + " faixas distintas",
        release.officialTrackCount ? "Cobertura da maior sessão: " + Math.round(100 * distinct / release.officialTrackCount) + "%" :
          "Cobertura oficial: metadados indisponíveis"
      ];
    }
  }));
}

function renderTab(root,data,navigate) {
  root.empty();
  if (state.tab === "artists") renderArtists(root,data);
  else if (state.tab === "tracks") renderTracks(root,data);
  else if (state.tab === "albums") renderAlbums(root,data);
  else if (state.tab === "topster") renderTopster(root,data);
  else renderOverview(root,data,navigate);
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
  overlay.className = "ntn-exp-export-overlay";
  ntnAppearance.mount(overlay);
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Exportar imagem");
  const dialog = document.createElement("div");
  dialog.className = "ntn-exp-export-dialog";
  const eyebrow = document.createElement("div");
  eyebrow.className = "ntn-exp-export-eyebrow";
  eyebrow.textContent = "NOTE TO NOTE  /  EXPORTAÇÃO";
  const title = document.createElement("h2");
  title.textContent = "Imagem pronta";
  const hint = document.createElement("p");
  hint.textContent = "Escolha como usar seu PNG. A cópia não cria arquivos no cofre.";
  const actions = document.createElement("div");
  actions.className = "ntn-exp-export-actions";
  const status = document.createElement("div");
  status.className = "ntn-exp-export-status";
  status.setAttribute("role", "status");
  status.textContent = "A imagem está pronta para exportação.";
  const close = () => overlay.remove();
  const mk = (label, primary, handler) => {
    const button = document.createElement("button");
    button.textContent = label;
    button.className = primary ? "ntn-exp-export-primary" : "ntn-exp-export-secondary";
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
  footer.className = "ntn-exp-export-footer";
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

const WRAPPED_PALETTES = [
  ["blue","Azul"],["orange","Laranja"],["green","Verde"],
  ["purple","Roxo"],["mono","Monocromático"],["light","Claro"]
];
const WRAPPED_LIGHT = {
  bg:"#f2efe8", surface:"#e7dfd3", text:"#252525", muted:"#51483e", accent:"#77664f"
};

function wrappedColors(theme, root) {
  if (theme === "light") return WRAPPED_LIGHT;
  const doc = root.ownerDocument || document;
  const probe = doc.createElement("span");
  probe.hidden = true;
  ntnAppearance.preview(probe,theme);
  root.appendChild(probe);
  try {
    const style = doc.defaultView.getComputedStyle(probe);
    return Object.assign(Object.fromEntries(Object.keys(WRAPPED_LIGHT).map(role=>
      [role,style.getPropertyValue("--ntn-ui-" + role).trim() || WRAPPED_LIGHT[role]])),
      {native:theme === "default"});
  } finally { probe.remove(); }
}

function wrappedModel(data) {
  return {
    title: {week:"Minha semana",month:"Meu mês",quarter:"Meus últimos 3 meses",year:"Meu ano",custom:"Meu período musical"}[data.period] || "Meu período musical",
    year:new Date(data.bounds.to * 1000).getFullYear(),
    range:reportDateRange(data.bounds),
    album:leadingAlbum(data),
    artists:data.artists.slice(0,5).map(([name])=>name),
    tracks:data.tracks.slice(0,5).map(track=>track.name),
    time:reportDuration(data.listening.estimated),
    count:reportNumber(data.scrobbles.length)
  };
}

function renderWrappedCanvas(canvas, model, palette, cover) {
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível.");
  const M = 80, W = 920;
  function text(value,x,y,options) { drawText(ctx,value,x,y,{color:palette.text,...options}); }
  function label(value,x,y,maxWidth = W) {
    text(value,x,y,{size:24,weight:650,color:palette.muted,maxWidth});
  }
  function line(y) {
    ctx.fillStyle = palette.accent;
    ctx.fillRect(M,y,W,2);
  }
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0,0,1080,1920);
  label("NOTE TO NOTE",M,92);
  text(String(model.year),1000,92,{size:24,align:"right",color:palette.muted});
  ctx.font = '700 64px Georgia, "Times New Roman", serif';
  ctx.fillStyle = palette.text;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(ellipsize(ctx,model.title,W),M,178);

  const side = 824, top = 222, left = 128;
  if (cover) drawImageCover(ctx,cover,left,top,side,side);
  else {
    ctx.fillStyle = palette.surface;
    ctx.fillRect(left,top,side,side);
    text(model.album ? "Capa indisponível" : "Sem álbum no período",540,top + side / 2,
      {align:"center",size:34,color:palette.muted,maxWidth:side - 28});
  }
  const bandInk = palette.native ? palette.text : palette.bg;
  ctx.fillStyle = palette.native ? palette.surface : palette.accent;
  ctx.fillRect(M,1074,W,176);
  text("ÁLBUM MAIS OUVIDO",M + 26,1119,{size:24,weight:650,color:bandInk});
  text(model.album?.album || "—",M + 26,1170,{size:39,weight:750,maxWidth:W - 52,color:bandInk});
  text(model.album?.artist || "",M + 26,1219,{size:27,color:bandInk,maxWidth:W - 52});

  function ranking(title,items,x) {
    label(title,x,1310,418);
    if (!items.length) { text("—",x,1356,{size:28,color:palette.muted});return; }
    items.forEach((name,i)=>{
      const y = 1354 + i * 48;
      text(String(i + 1).padStart(2,"0"),x,y,{size:22,color:palette.muted});
      text(name,x + 42,y,{size:28,weight:600,maxWidth:398});
    });
  }
  ranking("TOP 5 ARTISTAS",model.artists,M);
  ranking("TOP 5 MÚSICAS",model.tracks,554);
  line(1590);
  label("TEMPO OUVIDO",M,1656,420);
  label("SCROBBLES",554,1656,420);
  text(model.time,M,1740,{size:62,weight:800,maxWidth:438});
  text(model.count,554,1740,{size:62,weight:800,maxWidth:438});
  label(model.range.toLocaleUpperCase("pt-BR"),M,1824);
  return canvas;
}

let wrappedOverlay = null;
function openWrapped(root,data,copyOnly = false) {
  if (!data) return;
  if (data.durationPending) {new Notice("Aguarde a consolidação do tempo ouvido.",3000);return;}
  const model = wrappedModel(data);
  const doc = root.ownerDocument || document;
  const canvas = doc.createElement("canvas");
  canvas.setAttribute("aria-label","Prévia do Wrapped · " + model.title);
  const theme = ntnAppearance.current();
  const defaultPalette = wrappedColors(theme,root);
  let cover = null, selected = theme, palette = defaultPalette, ready = false;
  const artwork = loadImage(model.album?.image).catch(()=>null).then(image=>{cover = image;});
  const draw = () => renderWrappedCanvas(canvas,model,palette,cover);
  if (copyOnly && typeof navigator.clipboard?.write === "function" && typeof globalThis.ClipboardItem === "function") {
    // ClipboardItem must be created during the click, even if the cover is still loading.
    copyExportImage(artwork.then(()=>canvasToBlob(draw()))).then(
      ()=>new Notice("Wrapped copiado.",2500),
      ()=>openWrapped(root,data,false)
    );
    return;
  }

  wrappedOverlay?.close();
  const oldFocus = doc.activeElement;
  const overlay = doc.createElement("div");
  overlay.className = "ntn-exp-export-overlay report-wrapped-overlay";
  ntnAppearance.mount(overlay);
  const dialog = doc.createElement("section");
  dialog.className = "ntn-exp-export-dialog report-wrapped-dialog";
  dialog.setAttribute("role","dialog");
  dialog.setAttribute("aria-modal","true");
  dialog.setAttribute("aria-label","Exportar Wrapped");
  function element(tag,parent,text,cls) {
    const e = doc.createElement(tag);
    if (text) e.textContent = text;
    if (cls) e.className = cls;
    parent.appendChild(e);
    return e;
  }
  const header = element("header",dialog,"","report-wrapped-head");
  element("h2",header,"Exportar Wrapped");
  const closeButton = element("button",header,"×");
  closeButton.type = "button";
  closeButton.setAttribute("aria-label","Fechar");
  const preview = element("div",dialog,"","report-wrapped-preview");
  preview.appendChild(canvas);
  element("h3",dialog,"Paleta de exportação");
  const choices = element("div",dialog,"","report-wrapped-palettes");
  choices.setAttribute("role","group");
  choices.setAttribute("aria-label","Paleta de exportação");
  const hint = element("p",dialog,theme === "default" ? "Prévia inicial com as cores do Obsidian." : "");
  const colors = new Map(WRAPPED_PALETTES.map(([id])=>[id,wrappedColors(id,root)]));
  const buttons = [];
  for (const [id,name] of WRAPPED_PALETTES) {
    const button = element("button",choices,"");
    button.type = "button";
    button.dataset.palette = id;
    button.setAttribute("aria-pressed",String(id === selected));
    const swatches = element("span",button,"","report-wrapped-swatches");
    swatches.setAttribute("aria-hidden","true");
    for (const role of ["bg","accent","text"]) element("i",swatches).style.backgroundColor = colors.get(id)[role];
    element("span",button,name);
    button.onclick = () => {
      selected = id;
      palette = colors.get(id);
      hint.textContent = "";
      buttons.forEach(choice=>choice.setAttribute("aria-pressed",String(choice.dataset.palette === selected)));
      if (!paintPreview()) ready = false;
    };
    buttons.push(button);
  }
  element("div",dialog,"PNG · 1080 × 1920","report-wrapped-format");
  const actions = element("div",dialog,"","ntn-exp-export-actions");
  const copy = element("button",actions,"Copiar imagem","ntn-exp-export-secondary");
  const save = element("button",actions,"Salvar PNG","ntn-exp-export-primary");
  copy.type = save.type = "button";
  const status = element("p",dialog,"","report-wrapped-status");
  status.setAttribute("role","status");

  const handle = {close() {
    overlay.remove();
    if (wrappedOverlay === handle) wrappedOverlay = null;
    if (oldFocus?.isConnected) oldFocus.focus();
  }};
  wrappedOverlay = handle;
  closeButton.onclick = handle.close;
  overlay.onclick = event=>{if(event.target === overlay) handle.close();};
  overlay.onkeydown = event=>{
    if (event.key === "Escape") { event.stopPropagation();handle.close();return; }
    if (event.key !== "Tab") return;
    const focusable = [...dialog.querySelectorAll("button:not(:disabled)")];
    if (event.shiftKey && doc.activeElement === focusable[0]) {
      event.preventDefault();focusable.at(-1)?.focus();
    } else if (!event.shiftKey && doc.activeElement === focusable.at(-1)) {
      event.preventDefault();focusable[0]?.focus();
    }
  };
  async function exportAction(button, operation) {
    if (!ready) return;
    button.disabled = true;
    try { await operation(); }
    catch (_) { status.textContent = "Não foi possível concluir. Tente salvar o PNG ou usar outro dispositivo."; }
    finally { if (overlay.isConnected) button.disabled = false; }
  }
  copy.onclick = () => exportAction(copy,async()=>{
    await copyExportImage(canvasToBlob(canvas));
    status.textContent = "Imagem copiada.";
  });
  save.onclick = () => exportAction(save,async()=>{
    const blob = await canvasToBlob(canvas);
    const filename = "wrapped-" + fileSlug(model.range) + ".png";
    await saveExportBlob(blob,filename);
    if (isMobileReport()) handle.close();
    else status.textContent = "PNG encaminhado para download.";
  });
  copy.disabled = save.disabled = true;
  overlay.appendChild(dialog);
  doc.body.appendChild(overlay);
  closeButton.focus();
  function paintPreview() {
    try { draw(); return true; }
    catch (_) {
      copy.disabled = save.disabled = true;
      status.textContent = "Não foi possível desenhar o Wrapped neste dispositivo.";
      return false;
    }
  }
  paintPreview();
  artwork.then(()=>{
    if (!overlay.isConnected) return;
    ready = paintPreview();
    copy.disabled = save.disabled = !ready;
  });
}

// ============================================================
// TOPSTER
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
  drawText(ctx, `${TOPSTER_SOURCES[opts.source]} · ${PERIODS[meta.period] || "Período"}`, M, M + 98, {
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

  const box = panel(root, "Topster", "Seu período em capas.");

  const preview = box.createDiv({ cls: "tp-preview" });
  const status = box.createDiv({ cls: "tp-status" });
  const options = box.createEl("details",{cls:"report-method"});
  options.createEl("summary",{text:"Personalizar Topster"});
  const controls = options.createDiv({ cls: "tp-controls" });
  const actions = box.createDiv({ cls: "tp-actions" });

  const exportButton = actions.createEl("button", {
    cls: "export-button",
    text: "🖼️ Exportar Topster (PNG)"
  });

  if (!isMobileReport()) {
    const copyButton = actions.createEl("button", {cls:"ntn-exp-export-copy", text:"Copiar imagem"});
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
        range: rangeText(data.bounds),period:data.period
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
  // Content of this shell can stay in place during a failed refresh.
  root.empty();
  root.addClass("ntn-experiment-report");
  root.addClass("ntn-visual");
  addStyles(root);

  const hero = root.createDiv({cls:"hero"});
  const main = hero.createDiv({cls:"hero-main"});
  main.createDiv({cls:"report-brand",text:"NOTE TO NOTE"});
  main.createEl("h1",{text:"Relatório Musical"});
  main.createDiv({cls:"subtitle",text:"Sua história através da música."});
  const actions = hero.createDiv({cls:"hero-actions report-actions"});
  const exportButton = actions.createEl("button",{cls:"report-primary",text:"↓ Exportar",attr:{type:"button"}});
  exportButton.disabled = !data || Boolean(data.durationPending);
  exportButton.onclick = () => openWrapped(root,data);
  const menu = actions.createEl("details",{cls:"report-menu"});
  menu.createEl("summary",{text:"⋯",attr:{"aria-label":"Mais ações"}});
  const options = menu.createDiv({cls:"report-menu-options"});
  function action(label,handler) {
    const button = options.createEl("button",{text:label,attr:{type:"button"}});
    button.onclick = ()=>{
      menu.open = false;
      return handler();
    };
    return button;
  }
  const refresh = action("Atualizar dados",()=>build(root,{force:true}));
  const copy = action("Copiar imagem",()=>openWrapped(root,data,true));
  copy.disabled = !data || Boolean(data.durationPending);
  action("Limpar temporários",async()=>{
    const folder = app.vault.getAbstractFileByPath(CFG.root + "/Exportacoes/Temporarios");
    const files = (folder?.children || []).filter(f=>/^\d{13}-.*\.png$/i.test(f.name));
    if (!files.length) {new Notice("Nenhum PNG temporário encontrado.",3000);return;}
    if (!window.confirm("Enviar " + files.length + " PNG(s) temporário(s) do Relatório à lixeira?")) return;
    let deleted = 0;
    for (const file of files) {
      try { await app.fileManager.trashFile(file);deleted++; } catch (_) {}
    }
    new Notice(deleted + " arquivo(s) enviado(s) à lixeira.",4000);
  });

  const status = root.createDiv({cls:"report-status"});
  status.setAttribute("aria-live","polite");
  const period = root.createDiv({cls:"report-period"});
  const title = period.createEl("h2");
  const range = period.createDiv({cls:"row-subtitle"});
  const select = period.createEl("select",{attr:{"aria-label":"Período do relatório"}});
  for (const [id,label] of Object.entries({week:"Semana",month:"Mês",quarter:"Três meses",year:"Ano",custom:"Personalizado"})) {
    select.createEl("option",{text:label,attr:{value:id}});
  }
  select.value = state.period;
  const dates = period.createDiv({cls:"nr-custom-range"});
  const today = defaultCustomDateRange();
  function dateField(label,value) {
    const field = dates.createDiv({cls:"report-date-group"});
    field.createDiv({cls:"report-date-label",text:label});
    const controls = field.createDiv({cls:"nr-date-field"});
    const input = controls.createEl("input",{type:"date",attr:{max:today.to,"aria-label":label}});
    input.value = value;
    if (!isMobileReport()) {
      input.addClass("nr-custom-date-desktop");
      const picker = controls.createEl("button",{
        cls:"nr-date-picker",text:"📅",
        attr:{type:"button","aria-label":"Abrir calendário: " + label,title:"Abrir calendário: " + label}
      });
      picker.onclick = () => {
        try {
          if (typeof input.showPicker === "function") input.showPicker();
          else { input.focus(); input.click(); }
        } catch (_) { input.focus(); input.click(); }
      };
    }
    return input;
  }
  const start = dateField("Data inicial",state.customFrom || today.from);
  const end = dateField("Data final",state.customTo || today.to);
  const apply = dates.createEl("button",{cls:"nr-apply",text:"Aplicar período",attr:{type:"button"}});
  function updatePeriod() {
    const id = data?.period || state.period;
    title.textContent = PERIODS[id] || PERIODS.month;
    let bounds = data?.bounds;
    if (!bounds) {
      try { bounds = periodBounds(state.period); } catch (_) {}
    }
    range.textContent = bounds ? reportDateRange(bounds) : "";
    dates.hidden = state.period !== "custom";
  }
  select.onchange = ()=>{
    state.period = select.value;
    localStorage.setItem(CFG.stateKey + ":period",state.period);
    if (state.period === "custom") {
      dates.hidden = false;
      if (reportInflight) {
        reportBuildToken++;
        reportInflight = null;
        showStatus({kind:"",title:"Selecione um intervalo personalizado."});
      }
      return;
    }
    dates.hidden = true;
    return build(root);
  };
  apply.onclick = ()=>{
    const a = parseLocalDate(start.value), b = parseLocalDate(end.value);
    if (!a || !b || a > b || a > new Date()) {
      new Notice("Confira as datas selecionadas.",3300);return;
    }
    state.customFrom = start.value;
    state.customTo = end.value;
    localStorage.setItem(CFG.stateKey + ":customFrom",state.customFrom);
    localStorage.setItem(CFG.stateKey + ":customTo",state.customTo);
    return build(root);
  };
  updatePeriod();

  const tabs = root.createDiv({cls:"tabs report-tabs",attr:{role:"group","aria-label":"Seções do relatório"}});
  const content = root.createDiv({cls:"report-content"});
  const definitions = [["overview","Visão geral"],["artists","Artistas"],["tracks","Músicas"],["albums","Álbuns"],["topster","Topster"]];
  const buttons = new Map();
  function navigate(key) {
    state.tab = key;
    localStorage.setItem(CFG.stateKey + ":tab",key);
    for (const [id,button] of buttons) {
      button.classList.toggle("active",id===key);
      button.setAttribute("aria-current",id===key ? "true" : "false");
    }
    if (data) renderTab(content,data,navigate);
  }
  for (const [id,label] of definitions) {
    const button = tabs.createEl("button",{text:label,attr:{type:"button"}});
    button.onclick = ()=>navigate(id);
    buttons.set(id,button);
  }
  tabs.hidden = !data;
  navigate(state.tab);
  function showStatus({kind = "", title = "", message = "", diagnostic = "", attempt = 0} = {}) {
    status.empty();
    status.className = "report-status " + (kind ? "report-status-" + kind : "");
    status.hidden = !title;
    refresh.disabled = kind === "loading" || kind === "retry";
    if (!title) return;
    status.createEl("strong",{text:title});
    if (attempt) status.createDiv({cls:"row-subtitle",text:"Tentativa " + attempt + " de 4"});
    if (message) status.createDiv({cls:"row-subtitle",text:message});
    if (kind === "error") {
      const buttons = status.createDiv({cls:"report-status-actions"});
      buttons.createEl("button",{text:"Tentar novamente",attr:{type:"button"}}).onclick = ()=>build(root,{force:true});
      if (diagnostic) {
        const details = status.createEl("details");
        details.createEl("summary",{text:"Detalhes"});
        details.createDiv({cls:"row-subtitle",text:diagnostic});
      }
    }
  }
  function updateDurationStage() {
    const note=content.querySelector(".report-duration-note");
    if (note && data?.durationPending) note.textContent=data.durationStage;
  }
  function finishDuration() {
    if (!data || data.durationPending) return;
    exportButton.disabled=false; copy.disabled=false;
    const values={
      ".report-duration-value":reportDuration(data.listening.estimated),
      ".report-duration-note":data.listening.unknown ? "Inclui estimativas" : "Baseado na duração das faixas",
      ".report-duration-coverage":reportNumber(data.listening.known)+" escutas com duração conhecida · "+pct(data.listening.coverage)+" de cobertura",
      ".report-duration-estimates":durationEstimateSummary(data.listening)
    };
    for (const [selector,text] of Object.entries(values)) {
      const node=content.querySelector(selector); if(node) node.textContent=text;
    }
    for (const node of content.querySelectorAll(".report-rank-detail")) node.dispatchEvent(new Event("ntn-duration-ready"));
  }
  return {data,content,navigate,showStatus,updateDurationStage,finishDuration};
}

const reportRun = {};
const reportRuns = globalThis.__ntnReportRuns ||= new WeakMap();
const reportValid = globalThis.__ntnReportValid ||= new WeakMap();
const reportControllers = globalThis.__ntnReportR13Controllers ||= new WeakMap();
reportRuns.set(dv.container,reportRun);
dv.component?.register?.(()=>{
  if (reportRuns.get(dv.container)===reportRun) reportControllers.get(dv.container)?.abort();
});
let reportBuildToken = 0;
let reportInflight = null;
let reportView = null;

function assembleReport(collection,bounds,period,perf) {
  const scrobbles = collection.tracks;
  const groups = durationGroups(scrobbles);
  if (perf) {
    perf.listens=scrobbles.length;
    perf.recordings=groups.length;
    perf.directListens=scrobbles.filter(track=>track.durationSource==="listenbrainz" && validDuration(track.durationMs)).length;
    perf.directRecordings=groups.filter(([,plays])=>plays.some(track=>track.durationSource==="listenbrainz" && validDuration(track.durationMs))).length;
  }
  applyKnownDurations(groups,perf);
  const library = getLibrary();
  if (library.length) {
    const coverFor=localAlbumCoverIndex(library);
    for (const track of scrobbles) track.image=coverFor(track) || track.image;
  }
  const catalog = buildCatalog(library);
  const counts = buildCounts(scrobbles);
  const sessions = groupSessions(scrobbles);
  const releases = analyzeReleases(scrobbles,sessions);
  for (const release of releases) release.inCatalog = catalogHas(catalog,release.artist,release.album);
  const heard = releases.filter(release=>release.inCatalog).length;
  return {groups,data:{
    scrobbles,collection,bounds,period,sessions,library,releases,
    ...counts,artistImages:{},evolution:evolution(scrobbles,period),listening:listeningTime(scrobbles),
    catalog:{total:library.length,heard,new:releases.length-heard,rate:releases.length ? pct(heard / releases.length) : "0%"},
    updatedAt:collection.at || Date.now()
  },catalog};
}

async function restoreReportSnapshot() {
  const entries = await readHistorySnapshots();
  const saved = entries.filter(item=>item?.version===4 && item.user===CFG.listenBrainzUser &&
    Object.hasOwn(PERIODS,item.period) &&
    Number.isFinite(item.at) && item.at<=Date.now() &&
    Number.isFinite(item.from) && Number.isFinite(item.to) && item.to>=item.from &&
    Array.isArray(item.tracks) && item.tracks.every(track=>track?.source==="listenbrainz" &&
      typeof track.artist==="string" && typeof track.name==="string" && track.listenId &&
      track.uts>=item.from && track.uts<=item.to))
    .sort((a,b)=>b.at-a.at)[0];
  if (!saved) return null;
  const collection = {tracks:structuredClone(saved.tracks),complete:true,at:saved.at};
  const data=assembleReport(collection,{from:saved.from,to:saved.to},saved.period).data;
  data.durationPending=false;
  return data;
}

function build(root,{force = false} = {}) {
  let bounds, invalid;
  const period = state.period;
  try { bounds = periodBounds(period); } catch (error) { invalid = error; }
  const key = bounds ? JSON.stringify([period,bounds.from,period === "custom" ? state.customTo : ""]) : "invalid";
  if (reportInflight?.key === key) return reportInflight.promise;
  const perf = durationPerformance();
  const mbStart=musicBrainzService?.getRequestMetrics?.();
  reportControllers.get(root)?.abort();
  const controller=new AbortController();
  reportControllers.set(root,controller);
  const token = ++reportBuildToken;
  const active = ()=>!controller.signal.aborted && root.isConnected !== false &&
    token===reportBuildToken && reportRuns.get(root)===reportRun;
  active.signal=controller.signal;
  globalThis.__ntnReportV4=globalThis.__ntnReportR13=perf;
  function recordCompletion(status) {
    perf.state=status;
    perf.totalMs=reportNow()-perf.started;
    const mbEnd=musicBrainzService?.getRequestMetrics?.();
    perf.sharedMusicBrainz=mbStart && mbEnd ? Object.fromEntries(
      Object.keys(mbStart).map(key=>[key,mbEnd[key]-mbStart[key]])
    ) : null;
  }
  controller.signal.addEventListener("abort",()=>{
    if (perf.state==="running") {
      perf.enrichmentEndReason="cancelled";
      recordCompletion("cancelled");
    }
  },{once:true});
  const snapshot = reportValid.get(root);
  let previous = snapshot?.user === CFG.listenBrainzUser ? snapshot.data : null;
  const preserved = ()=>previous ? " Exibindo dados de " + reportDateRange(previous.bounds) + "." : "";
  if (previous?.durationPending) {
    applyKnownDurations(durationGroups(previous.scrobbles));
    syncRankDurations(previous);
    previous.listening=listeningTime(previous.scrobbles);
    previous.durationPending=false;
    if (reportView?.data===previous) reportView.finishDuration();
  }
  if (!reportView) reportView = render(root,previous);

  const task = (async()=>{
    reportView.showStatus({kind:"loading",title:"Atualizando relatório",message:preserved().trim()});
    try {
      if (invalid) throw invalid;
      const collectStart = reportNow();
      const collection = await getScrobbles(bounds.from,bounds.to,{force,active,period,perf,recovering:status=>{
        if (active()) reportView.showStatus({kind:"retry",title:"Reconectando ao ListenBrainz",
          attempt:status.attempt,message:preserved().trim()});
      }});
      if (!active()) return;
      if (!collection.complete) throw Object.assign(new Error(collection.warning || "A coleta ficou incompleta."),
        {diagnostic:collection.diagnostic || "A coleta não produziu um período completo."});
      perf.scrobbleMs=reportNow()-collectStart;
      perf.phase="local";
      const localStart=reportNow();
      const {groups,data,catalog} = assembleReport(collection,bounds,period,perf);
      const {scrobbles} = data;

      perf.initialCoverage=data.listening.coverage;
      applyCachedRecordings(groups,perf);
      for (const release of data.releases) applyCachedRelease(release,{perf});
      applyKnownDurations(groups,perf);
      perf.localCoverage=listeningTime(scrobbles).coverage;
      const needsDuration = track=>!validDuration(track.durationMs);
      data.durationPending=scrobbles.some(needsDuration);
      data.durationStage="Identificando durações";
      reportView = render(root,data);
      reportValid.set(root,{user:CFG.listenBrainzUser,data,run:reportRun});
      reportView.showStatus({kind:"ok",title:"Dados atualizados · " +
        new Date(data.updatedAt).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})});
      perf.localMs += reportNow()-localStart;
      const displayed = ()=>active() && reportValid.get(root)?.data===data;
      displayed.signal=controller.signal;
      let tabQueued=false, lastProgress=-Infinity, lastPhase="";
      const updateTab = ()=>{
        if (tabQueued || !displayed() || state.tab==="topster") return;
        tabQueued=true;
        setTimeout(()=>{
          tabQueued=false;
          if (!displayed() || !reportView.content.isConnected || state.tab==="topster") return;
          const details = [...reportView.content.querySelectorAll?.("details") || []];
          if (!details.some(element=>element.open)) renderTab(reportView.content,data,reportView.navigate);
        },200);
      };
      const progress = stage=>{
        if (!displayed()) return;
        data.durationStage=stage;
        const phase=stage.split(" · ",1)[0];
        if (phase===lastPhase && reportNow()-lastProgress<200) return;
        lastPhase=phase;
        lastProgress=reportNow();
        reportView.updateDurationStage();
      };
      function rebuildReleases() {
        Object.assign(data,buildCounts(scrobbles));
        data.sessions=groupSessions(scrobbles);
        const previous=new Map(data.releases.map(release=>[release.key,release]));
        data.releases=analyzeReleases(scrobbles,data.sessions);
        for (const release of data.releases) {
          const saved=previous.get(release.key);
          if (saved) {
            release.type=saved.type;
            release.releaseDate=saved.releaseDate;
            release.releaseMbid ||= saved.releaseMbid;
            release.releaseGroupMbid ||= saved.releaseGroupMbid;
            applyCachedRelease(release,{durations:false});
          }
          release.inCatalog=catalogHas(catalog,release.artist,release.album);
        }
        data.catalog.heard=data.releases.filter(release=>release.inCatalog).length;
        data.catalog.new=data.releases.length-data.catalog.heard;
        data.catalog.rate=data.releases.length?pct(data.catalog.heard/data.releases.length):"0%";
        updateTab();
      }
      const attempted = new Set();
      function finishDuration() {
        const start = reportNow();
        syncRankDurations(data);
        data.listening=listeningTime(scrobbles);
        data.durationPending=false;
        reportView.finishDuration();
        perf.consolidationMs += reportNow()-start;
        perf.coverage=data.listening.coverage;
        perf.phase="consolidated";
        recordCompletion("complete");
      }
      if (!data.durationPending) {
        perf.enrichmentEndReason="already_known";
        // Cache hits are ready even when optional release information is still being fetched.
        saveDurationCache(perf);
        finishDuration();
      }
      data.enrichment=(async()=>{
        if (!data.durationPending) return;
        const started=reportNow();
        const remote=durationWindow(displayed,perf.enrichmentBudgetMs);
        try {
          perf.phase="batch";
          await enrichDurationBatches(groups,remote,perf,progress);
          perf.coverageAfterBatch=listeningTime(scrobbles).coverage;
          if (remote() && scrobbles.some(needsDuration)) {
            perf.phase="individual";
            await enrichDurations(groups,remote,perf,progress);
          }
          perf.enrichmentEndReason=!displayed() ? "cancelled" :
            !scrobbles.some(needsDuration) ? "coverage_complete" :
            !remote.remaining() || perf.budgetSkipped ? "time_budget" :
            !perf.individualSelected && perf.unavailableSkipped ? "providers_unavailable" :
            Object.values(perf.providers).some(provider=>provider.suspensionReason) ?
              "candidates_processed_with_suspensions" : "candidates_processed";
        } catch (_) {
          perf.enrichmentFailed=true;
          perf.enrichmentEndReason="unexpected_error";
        } finally {
          perf.enrichmentUsedMs=reportNow()-started;
          remote.dispose();
        }
      })().finally(()=>{
        saveDurationCache(perf);
        if (displayed() && data.durationPending) finishDuration();
        else if (perf.state==="running") recordCompletion("cancelled");
      });

      data.releasesReady=data.enrichment.then(async()=>{
        if (!displayed()) return;
        const optionalMissing=missingAlbumGroups(scrobbles);
        if (!perf.musicBrainzDeferred && optionalMissing.length &&
            await enrichMissingAlbums(optionalMissing,displayed) && displayed()) rebuildReleases();
        if (!displayed()) return;
        if (!perf.musicBrainzDeferred) await enrichReleaseMetadata(releaseCandidates(data.releases),displayed,{durations:false},attempted);
        saveDurationCache();
        if (displayed()) updateTab();
      }).catch(()=>{});
      data.imagesReady=data.releasesReady.then(async()=>{
        if (!displayed()) return;
        await Promise.all([
          enrichImages(data,displayed,updateTab),
          loadArtistImages(data.artists,scrobbles,displayed,(artist,image)=>{
            if (!displayed()) return;
            data.artistImages[artist]=image;
            if (state.tab==="artists" || state.tab==="overview") updateTab();
          }).then(images=>{
            if (!displayed()) return;
            Object.assign(data.artistImages,images);
            if (state.tab==="artists" || state.tab==="overview") updateTab();
          })
        ]);
      }).catch(()=>{});
    } catch (error) {
      if (!active()) return;
      recordCompletion("failed");
      if (!previous && !invalid) {
        try {
          const restored = await restoreReportSnapshot();
          if (!active()) return;
          if (restored) {
            previous = restored;
            reportView = render(root,previous);
            reportValid.set(root,{user:CFG.listenBrainzUser,data:previous,run:reportRun});
          }
        } catch (_) { if (!active()) return; }
      }
      const when = previous?.updatedAt ? " Último resultado válido: " +
        new Date(previous.updatedAt).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"}) + "." : "";
      reportView.showStatus({kind:"error",title:"Não foi possível atualizar",
        message:(invalid ? invalid.message : error.diagnostic ? error.message : "O relatório não pôde ler o período solicitado.") + preserved() + when,
        diagnostic:error.diagnostic || (invalid ? "Verifique as datas inicial e final." : "A geração ou leitura do relatório falhou.")});
    }
  })();
  const promise = task.finally(()=>{if (reportInflight?.promise===promise)reportInflight=null;});
  reportInflight = {key,promise};
  return promise;
}

await build(dv.container);
```
