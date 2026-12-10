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

// ============================================================
// 🎲 ROLETA MUSICAL — V1.4.0
// ============================================================
// Acervo local e biblioteca Spotify opcional. Metadados consultados sob demanda.
// ============================================================

// ============================================================
// CONFIGURAÇÃO
// ============================================================

// Configurações compartilhadas do Musical (mantém valores padrão se ausentes).
const MUSICAL_CONFIG_PATH = "Musicas/Sistema/Configuracoes.json";
let musicalConfig = {};
try {
  const configFile = dv.app.vault.getAbstractFileByPath(MUSICAL_CONFIG_PATH);
  if (configFile) {
    musicalConfig = JSON.parse(await dv.app.vault.cachedRead(configFile));
  }
} catch (error) {
  console.warn("[Roleta V1.4.0] Não foi possível ler configurações compartilhadas; usando padrões.", error);
}

const CFG = {
  root: musicalConfig?.paths?.musicRoot || "Musicas",
  central: musicalConfig?.paths?.central || "Musicas/Central",

  // mantido da V0.3 para preservar suas escolhas salvas
  stateKey: "roleta-albuns-v03",
  spotifyEnabled: musicalConfig?.integrations?.spotifyEnabled !== false,

  pageSize: 50,
  maxLibraryPages: 100,

  durationConcurrency: 4,

  durationCacheKey: "roleta-albuns-duration-v14",
  linkCacheKey: "roleta-albuns-links-v04",

  ratingMin: 1,
  ratingMax: 10,
  ratingStep: 0.5,

  maxConsecutiveFailures: 6 // interrompe a carga de durações se a API/rede cair
};

// Campos aceitos nas notas (frontmatter)
const ARTIST_FIELDS = ["artists", "artist", "artistas", "artista", "Artista", "Artists", "Artist"];
const ALBUM_FIELDS = ["album", "álbum", "Álbum", "title", "titulo", "título", "Title", "name"];
const RATING_FIELDS = ["personalRating", "rating", "nota", "nota_musical", "avaliacao", "avaliação", "score"];
const CATALOGUED_FIELDS = ["cataloguedAt", "catalogued_at", "catalogedAt", "cataloguedat"];
const COVER_FIELDS = ["cover", "coverUrl", "cover_url", "image", "imageUrl", "poster", "capa", "thumbnail", "artwork", "albumArt"];
const SCROBBLES_FIELDS = ["scrobbles"];

// ============================================================
// ESTADO
// ============================================================

const DEFAULT_STATE = {
  durationEnabled: false,
  durationMin: null,
  durationMax: null,
  catalog: CFG.spotifyEnabled ? "any" : "catalogued",
  type: "album",
  artist: "all",

  ratingEnabled: false,
  ratingMin: 1,
  ratingMax: 10,

  timeEnabled: false,
  timeMode: "older",
  timeValue: 1,
  timeUnit: "months",

  // V0.42 — filtro de scrobbles (só no modo "Já catalogado")
  scrobblesEnabled: false,
  scrobblesOp: "gte",          // eq | gt | gte | lt | lte
  scrobblesValue: 1,
  scrobblesMin: 1,
  scrobblesMax: null,
  drawMode: "random",
  animationEnabled: true,
  soundMode: "full", // efeitos elaborados fixos
  soundVolume: 30 // volume moderado fixo
};

// Remove apenas os caches privativos da funcionalidade descontinuada.
for (const key of ["roleta-albuns-genres-v041", "roleta-albuns-genres-v14"]) {
  try { localStorage.removeItem(key); } catch {}
}
let state = loadState();

let spotifyLibrary = [];
let spotifyLoaded = false;
let catalogEntries = [];

let durationCache = loadJSON(CFG.durationCacheKey);
let linkCache = loadJSON(CFG.linkCacheKey);

// ============================================================
// UTILITÁRIOS
// ============================================================

function arr(value) {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  return [value];
}

// Aceita array comum e DataArray do Dataview.
function listOf(value) {
  if (value == null || value === "") return [];
  if (Array.isArray(value)) return value;
  if (typeof value === "object" && typeof value.array === "function") return value.array();
  return [value];
}

function baseName(path) {
  return String(path || "").split("/").pop().replace(/\.md$/i, "");
}

// "[[Kanye West]]" → "Kanye West" | "[[x|Ye]]" → "Ye"
function stripWikilink(text) {
  const m = String(text).trim().match(/^!?\[\[([^\]]*)\]\]$/);

  if (!m) return String(text);

  const [target, alias] = m[1].split("|");

  return (alias || target.split("#")[0].split("/").pop() || "").trim();
}

function textValue(value) {
  if (value == null) return "";

  if (typeof value === "string") return stripWikilink(value);
  if (typeof value === "number") return String(value);

  if (Array.isArray(value) || typeof value.array === "function") {
    return listOf(value).map(textValue).filter(Boolean).join(", ");
  }

  if (typeof value === "object") {
    if (typeof value.display === "string" && value.display) return value.display;
    if (typeof value.path === "string") return baseName(value.path);
    if (typeof value.value === "string") return value.value;
    if (typeof value.name === "string") return value.name;
  }

  return String(value);
}

function norm(value) {
  return textValue(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘`´]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .trim();
}

function esc(value) {
  return textValue(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}


function formatDuration(ms) {
  if (!ms || ms <= 0) return "—";

  const totalSeconds = Math.round(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}min`;

  return `${minutes} min`;
}

function durationLimit(value) {
  if (value == null || (typeof value === "string" && !value.trim())) return null;
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const minutes = Number(value);
  return Number.isSafeInteger(minutes) && minutes >= 0 ? minutes : undefined;
}

function loadJSON(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

const saveLinkCache = () => saveJSON(CFG.linkCacheKey, linkCache);

function openURL(url) {
  if (!url) return;
  window.open(url, "_blank");
}

function openNote(path) {
  if (!path) return;
  app.workspace.openLinkText(path, "", false);
}


// ============================================================
// DATAS
// ============================================================

// Aceita DateTime (Dataview/Luxon), Date, timestamp, ISO e dd/mm/aaaa.
function parseDateValue(value) {
  if (value == null || value === "") return null;

  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.toJSDate === "function") return value.toJSDate().getTime();
  if (value instanceof Date) return value.getTime();

  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    return value < 1e11 ? value * 1000 : value;
  }

  const s = textValue(value).trim();

  if (!s) return null;

  // dd/mm/aaaa primeiro: Date.parse() leria "06/10/2026" como mês/dia (EUA)
  const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);

  if (m) {
    return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime();
  }

  const t = Date.parse(s);

  return Number.isNaN(t) ? null : t;
}

function relativeTime(ms) {
  const days = Math.floor((Date.now() - ms) / 86400000);

  if (days < 1) return "hoje";
  if (days < 14) return `há ${days} dia${days === 1 ? "" : "s"}`;
  if (days < 60) return `há ${Math.round(days / 7)} semanas`;
  if (days < 730) return `há ${Math.round(days / 30.44)} meses`;

  return `há ${Math.round(days / 365.25)} anos`;
}

function formatDate(ms) {
  return new Date(ms).toLocaleDateString("pt-BR");
}


// ============================================================
// ESTADO / CACHE
// ============================================================

function loadState() {
  try {
    const raw = localStorage.getItem(CFG.stateKey);

    if (!raw) return { ...DEFAULT_STATE };

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ...DEFAULT_STATE };

    // Migração da primeira revisão 1.4.0 e versões anteriores.
    let changed = false;
    for (const key of ["genres", "genreMatch", "includeUnknownGenres"]) {
      if (!Object.prototype.hasOwnProperty.call(parsed, key)) continue;
      delete parsed[key];
      changed = true;
    }
    if (Object.prototype.hasOwnProperty.call(parsed, "duration")) {
      const legacy = new Map([["short", [null, 30]], ["medium", [31, 55]],
        ["long", [56, 89]], ["epic", [90, null]]]);
      if (!Object.prototype.hasOwnProperty.call(parsed, "durationEnabled")) {
        const limits = legacy.get(parsed.duration);
        parsed.durationEnabled = !!limits;
        [parsed.durationMin, parsed.durationMax] = limits || [null, null];
      }
      delete parsed.duration;
      changed = true;
    }
    const min = durationLimit(parsed.durationMin) ?? null;
    const max = durationLimit(parsed.durationMax) ?? null;
    const inverted = min !== null && max !== null && min > max;
    parsed.durationMin = inverted ? max : min;
    parsed.durationMax = inverted ? min : max;
    parsed.durationEnabled = parsed.durationEnabled === true;
    if (changed) saveJSON(CFG.stateKey, parsed);
    const s = { ...DEFAULT_STATE, ...parsed };

    // migra o filtro de nota antigo (any / rated / 8plus / 9plus)
    if (parsed.rating && parsed.ratingEnabled === undefined) {
      if (parsed.rating === "rated") { s.ratingEnabled = true; s.ratingMin = 1; }
      if (parsed.rating === "8plus") { s.ratingEnabled = true; s.ratingMin = 8; }
      if (parsed.rating === "9plus") { s.ratingEnabled = true; s.ratingMin = 9; }
    }

    delete s.rating;

    const clamp = n => Math.min(CFG.ratingMax, Math.max(CFG.ratingMin, Number(n) || 0));

    s.ratingMin = clamp(s.ratingMin);
    s.ratingMax = clamp(s.ratingMax);

    if (s.ratingMin > s.ratingMax) s.ratingMin = s.ratingMax;

    s.timeValue = Math.max(1, Math.round(Number(s.timeValue) || 1));

    if (!["days", "weeks", "months", "years"].includes(s.timeUnit)) s.timeUnit = "months";
    if (!["older", "recent"].includes(s.timeMode)) s.timeMode = "older";

    // V0.42 — estado antigo sem os campos de scrobbles recebe os padrões
    s.scrobblesEnabled = s.scrobblesEnabled === true;

    if (!["eq", "gt", "gte", "lt", "lte"].includes(s.scrobblesOp)) s.scrobblesOp = "gte";

    s.scrobblesValue = Math.max(1, Math.round(Number(s.scrobblesValue) || 1));
    // Migração sem perder o filtro da V0.43: operadores antigos viram limites.
    if (!Object.prototype.hasOwnProperty.call(parsed, "scrobblesMin")) {
      const n = s.scrobblesValue;
      const old = s.scrobblesOp;
      s.scrobblesMin = old === "eq" || old === "gte" ? n : old === "gt" ? n + 1 : null;
      s.scrobblesMax = old === "eq" || old === "lte" ? n : old === "lt" ? n - 1 : null;
    }
    const limit = value => value === null || value === "" || value === undefined
      ? null : Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))) : null;
    s.scrobblesMin = limit(s.scrobblesMin);
    s.scrobblesMax = limit(s.scrobblesMax);
    if (!["random", "surprise"].includes(s.drawMode)) s.drawMode = "random";
    // V1.1 definitiva: substitui também preferências salvas da versão experimental.
    s.animationEnabled = true;
    s.soundMode = "full";
    s.soundVolume = 30;

    return s;
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function saveState() {
  try {
    localStorage.setItem(CFG.stateKey, JSON.stringify(state));
  } catch {}
}

// ============================================================
// CORRESPONDÊNCIA DE ÁLBUNS (nota ↔ Spotify)
// ============================================================

// Dentro de (parênteses) ou [colchetes]: aceita bastante coisa.
const EDITION_LOOSE =
  /\b(deluxe|expanded|remaster(?:ed)?|anniversary|special|limited|collector'?s?|bonus|extended|re-?issue|complete|international|standard|platinum|edition|version|mono|stereo|explicit|clean)\b/i;

// Depois de " - " ou ": ": mais rígido, para não cortar subtítulos legítimos.
const EDITION_STRICT =
  /\b(deluxe|expanded|remaster(?:ed)?|anniversary|re-?issue|bonus|collector'?s?|edition|version)\b/i;

function stripEdition(title) {
  let v = textValue(title).normalize("NFC").trim();
  let prev;

  do {
    prev = v;

    // "(Deluxe Edition)", "[2011 Remaster]", "(2015)"
    v = v.replace(/\s*[\(\[]([^\)\]]*)[\)\]]\s*$/, (m, inner) =>
      EDITION_LOOSE.test(inner) || /^\s*\d{4}\s*$/.test(inner) ? "" : m
    );

    // "Blonde - Expanded", "Album: Deluxe Edition"
    v = v.replace(/\s+[-–—:]\s+([^-–—:]*)$/, (m, tail) =>
      EDITION_STRICT.test(tail) ? "" : m
    );

    // sufixos soltos: "Blonde Deluxe", "Album Special Edition"
    v = v.replace(/\s+(?:super\s+)?(?:deluxe|expanded|remastered|re-?issue)(?:\s+(?:edition|version))?\s*$/i, "");
    v = v.replace(/\s+(?:special|limited|anniversary|collector'?s?|extended|complete|international|standard)\s+(?:edition|version)\s*$/i, "");

    v = v.trim();
  } while (v !== prev && v);

  return v;
}

// Texto comparável: sem acentos, "$"→"s", "&"→"and", sem pontuação.
function normText(value) {
  return textValue(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\$/g, "s")
    .replace(/&/g, " and ")
    .replace(/['’‘`´]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleKeyOf(title) {
  const t = normText(stripEdition(title))
    .replace(/\bvolume\b/g, "vol")
    .replace(/\bpart\b/g, "pt")
    .replace(/^(the|a|an)\s+/, "")
    .trim();

  return t || normText(title);
}

function artistKeyOf(name) {
  return normText(name)
    .replace(/\s+(feat|ft|featuring)\s+.*$/, "")
    .replace(/^the\s+/, "")
    .trim();
}

const STOP_TOKENS = new Set(["the", "and", "feat", "ft", "featuring"]);

function sortedTokenKey(key) {
  return key
    .split(" ")
    .filter(t => t && !STOP_TOKENS.has(t))
    .sort()
    .join(" ");
}

// Variações de um artista: nome completo, partes ("A feat. B", "A & B")
// e versão com palavras em qualquer ordem.
function artistVariants(name) {
  const keys = new Set();

  const add = n => {
    const k = artistKeyOf(n);

    if (!k) return;

    keys.add(k);
    keys.add("~" + sortedTokenKey(k));
  };

  add(name);

  String(name)
    .split(/\s+(?:feat\.?|ft\.?|featuring|x|&)\s+|\s\/\s/i)
    .forEach(add);

  return keys;
}

function entryKey(entry) {
  return `${artistKeyOf(entry.artists[0] || "")}|${entry.titleKey}`;
}

// Preenche os campos usados na comparação.
function prepareEntry(entry) {
  entry.titleKey = titleKeyOf(entry.name);
  entry.artistKeys = new Set();
  entry.artistTokens = new Set();

  for (const artist of entry.artists) {
    for (const k of artistVariants(artist)) entry.artistKeys.add(k);

    for (const t of normText(artist).split(" ")) {
      if (t.length >= 3 && !STOP_TOKENS.has(t)) entry.artistTokens.add(t);
    }
  }

  entry.key = entryKey(entry);

  return entry;
}

function buildMatchIndex(entries) {
  const byId = new Map();
  const exact = new Map();
  const byTitle = new Map();

  for (const entry of entries) {
    for (const id of entry.ids || []) byId.set(id, entry);

    if (!byTitle.has(entry.titleKey)) byTitle.set(entry.titleKey, []);
    byTitle.get(entry.titleKey).push(entry);

    for (const a of entry.artistKeys) {
      const k = `${a}|${entry.titleKey}`;

      if (!exact.has(k)) exact.set(k, []);
      exact.get(k).push(entry);
    }
  }

  return { byId, exact, byTitle };
}

// Camadas, da mais confiável para a mais permissiva:
// 1) ID do Spotify 2) artista + título 3) mesmo título + artista parecido
function findMatch(index, entry) {
  for (const id of entry.ids || []) {
    if (index.byId.has(id)) return { entry: index.byId.get(id), tier: "id" };
  }

  for (const a of entry.artistKeys) {
    const hit = index.exact.get(`${a}|${entry.titleKey}`);

    if (hit?.length) return { entry: hit[0], tier: "exact" };
  }

  const sameTitle = index.byTitle.get(entry.titleKey) || [];

  const similar = sameTitle.filter(candidate =>
    [...candidate.artistTokens].some(t => entry.artistTokens.has(t))
  );

  if (similar.length) return { entry: similar[0], tier: "approx" };

  return null;
}


// ============================================================
// SPOTIFY SDK
// ============================================================

function spotifySDK() {
  return CFG.spotifyEnabled ? window.spotifysdk : null;
}

function getSpotifySDK() {
  if (!CFG.spotifyEnabled) throw new Error("Spotify desativado nas Configurações.");
  const sdk = spotifySDK();

  if (!sdk) {
    throw new Error(
      "Spotify API não está disponível. " +
      "Verifique se o plugin Spotify API está instalado, ativo e autenticado."
    );
  }

  return sdk;
}

function extractItems(response) {
  if (!response) return [];

  if (Array.isArray(response)) return response;
  if (Array.isArray(response.items)) return response.items;
  if (response.items && Array.isArray(response.items.items)) return response.items.items;
  if (response.albums?.items) return arr(response.albums.items);
  if (response.tracks?.items) return arr(response.tracks.items);
  if (response.data?.items) return arr(response.data.items);

  return [];
}

function responseTotal(response) {
  if (!response) return 0;

  const candidates = [
    response.total,
    response.items?.total,
    response.albums?.total,
    response.tracks?.total,
    response.data?.total
  ];

  for (const value of candidates) {
    const n = Number(value);

    if (Number.isFinite(n) && n > 0) return n;
  }

  return 0;
}


// ============================================================
// SPOTIFY — BIBLIOTECA
// ============================================================

async function spotifySavedAlbums(offset = 0) {
  const sdk = getSpotifySDK();

  const candidates = [
    () => sdk.currentUser?.albums?.savedAlbums?.(CFG.pageSize, offset),
    () => sdk.currentUser?.albums?.getSavedAlbums?.(CFG.pageSize, offset),
    () => sdk.currentUser?.getSavedAlbums?.(CFG.pageSize, offset),
    () => sdk.users?.currentUser?.albums?.(CFG.pageSize, offset),
    () => sdk.getSavedAlbums?.(CFG.pageSize, offset)
  ];

  let lastError = null;

  for (const attempt of candidates) {
    try {
      const result = await attempt();

      if (result) return result;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("Biblioteca indisponível no SDK do Spotify.");
}


// ============================================================
// SPOTIFY — FAIXAS DO ÁLBUM
// ============================================================
// O SDK oficial usa: albums.tracks(albumId, market?, limit?, offset?)

async function spotifyAlbumTracks(id, offset = 0) {
  const sdk = getSpotifySDK();

  if (typeof sdk.albums?.tracks === "function") {
    return sdk.albums.tracks(id, undefined, CFG.pageSize, offset);
  }
  if (typeof sdk.albums?.getTracks === "function") return sdk.albums.getTracks(id, CFG.pageSize, offset);
  if (typeof sdk.albums?.getAlbumTracks === "function") return sdk.albums.getAlbumTracks(id, CFG.pageSize, offset);
  if (typeof sdk.getAlbumTracks === "function") return sdk.getAlbumTracks(id, CFG.pageSize, offset);
  return null;
}

// ============================================================
// SPOTIFY — ÁLBUM COMPLETO
// ============================================================

async function spotifyAlbum(id) {
  const sdk = getSpotifySDK();

  let lastError;
  for (const originalMethod of [sdk.albums?.get, sdk.albums?.getAlbum]) {
    if (typeof originalMethod !== "function") continue;

    try {
      const response = await originalMethod.bind(sdk.albums)(id);

      if (response) return response;
    } catch (error) {
      lastError = error;
    }
  }

  if (lastError) throw lastError;
  return null;
}


// ============================================================
// DURAÇÃO
// ============================================================

function extractSpotifyTrackDurationMs(track) {
  if (!track) return 0;

  const candidates = [
    track.duration_ms,
    track.durationMs,
    track.data?.duration_ms,
    track.data?.durationMs,
    track.raw?.duration_ms,
    track.raw?.durationMs,
    track.track?.duration_ms,
    track.track?.durationMs
  ];

  for (const value of candidates) {
    const number = Number(value);

    if (Number.isFinite(number) && number > 0) return number;
  }

  return 0;
}

function positiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function spotifyPage(response) {
  if (Array.isArray(response)) return { items: response };
  return [response, response?.data, response?.tracks, response?.items]
    .find(page => Array.isArray(page?.items)) || null;
}

function sumTrackDurations(tracks, durationOf) {
  if (!tracks.length) return 0;
  let total = 0;
  for (const track of tracks) {
    const ms = durationOf(track);
    if (!ms) return 0;
    total += ms;
  }
  return total;
}

function completeSpotifyTracks(response, expected = 0) {
  const page = spotifyPage(response);
  if (!page || page.next || (page.offset != null && page.offset !== 0)) return 0;
  const total = positiveNumber(page.total) || expected;
  if ((expected && total !== expected) || (total ? page.items.length !== total : page.next !== null)) return 0;
  return sumTrackDurations(page.items, extractSpotifyTrackDurationMs);
}

async function loadSpotifyAlbumDuration(album, id = album.id) {
  let detail = null;
  let detailError = null;
  try {
    detail = await spotifyAlbum(id);
  } catch (error) {
    detailError = error;
  }
  const reportedTracks = positiveNumber(detail?.total_tracks);
  if (reportedTracks && album.totalTracks && reportedTracks !== album.totalTracks) return 0;
  const expected = reportedTracks || album.totalTracks || 0;
  const complete = completeSpotifyTracks(detail?.tracks, expected);
  if (complete) return complete;

  const positions = new Set();
  const fingerprints = new Set();
  let total = 0;
  let offset = 0;
  let trackCount = expected;
  for (let pageIndex = 0; pageIndex < CFG.maxLibraryPages; pageIndex++) {
    const response = await spotifyAlbumTracks(id, offset);
    if (!response && detailError) throw detailError;
    const page = spotifyPage(response);
    if (!page?.items.length || (page.offset != null && page.offset !== offset)) return 0;
    const reported = positiveNumber(page.total);
    if (trackCount && reported && reported !== trackCount) return 0;
    trackCount ||= reported;
    if (page.offset == null && page.items.every(track => track?.id)) {
      const fingerprint = JSON.stringify(page.items.map(track => track.id));
      if (fingerprints.has(fingerprint)) return 0;
      fingerprints.add(fingerprint);
    }
    for (const track of page.items) {
      const position = track?.disc_number && track?.track_number ? `${track.disc_number}:${track.track_number}` : "";
      if (position && positions.has(position)) return 0;
      if (position) positions.add(position);
    }
    const ms = sumTrackDurations(page.items, extractSpotifyTrackDurationMs);
    if (!ms) return 0;
    total += ms;
    offset += page.items.length;
    if (trackCount && offset > trackCount) return 0;
    if (trackCount && offset === trackCount) return page.next ? 0 : total;
    if (page.next === null) return trackCount ? 0 : total;
    if (!trackCount && !page.next) return 0;
  }
  return 0;
}

async function loadMusicBrainzDuration(album, service) {
  const release = await findMusicBrainzRelease(album, service);
  const discs = release?.media;
  if (!Array.isArray(discs) || !discs.length) return 0;
  const discCount = positiveNumber(release["medium-count"]);
  if (discCount && discs.length !== discCount) return 0;
  if (discs.some(disc => !Array.isArray(disc.tracks) ||
    disc.tracks.length !== positiveNumber(disc["track-count"]))) return 0;
  const tracks = discs.flatMap(disc => disc.tracks);
  if (album.totalTracks && tracks.length !== album.totalTracks) return 0;
  return sumTrackDurations(tracks, track => positiveNumber(track.length));
}

function cachedDuration(album) {
  const record = durationCache[metadataKey(album)];
  return positiveNumber(record?.ms) && ["spotify", "musicbrainz"].includes(record.source) ? record : null;
}

function storeDuration(album, ms, source) {
  album.durationMs = ms;
  album.durationStatus = "found";
  album.durationSource = source;
  const key = metadataKey(album);
  durationCache[key] = { ms, source };
  saveJSON(CFG.durationCacheKey, {...loadJSON(CFG.durationCacheKey), [key]: durationCache[key]});
  return ms;
}

const pendingDurations = new Map();
async function loadAlbumDuration(album) {
  if (album.durationMs > 0) return album.durationMs;
  const cached = cachedDuration(album);
  if (cached) {
    album.durationMs = cached.ms;
    album.durationSource = cached.source;
    album.durationStatus = "cached";
    return cached.ms;
  }

  const key = metadataKey(album);
  if (!pendingDurations.has(key)) {
    pendingDurations.set(key, fetchAlbumDuration(album).finally(() => pendingDurations.delete(key)));
  }
  const { ms, source, status } = await pendingDurations.get(key);
  if (ms) return storeDuration(album, ms, source);
  album.durationStatus = status;
  return 0;
}

async function fetchAlbumDuration(album) {
  let failed = false;
  if (spotifySDK()) {
    try {
      const ids = album.ids || [];
      const id = album.verifiedSpotifyId || (ids.length === 1 ? ids[0] : null);
      const spotify = id ? album : await searchSpotifyAlbum(album);
      if (id || spotify?.id) {
        const ms = await loadSpotifyAlbumDuration(spotify, id || spotify.id);
        if (ms) return { ms, source: "spotify" };
      }
    } catch (error) {
      failed = true;
      console.warn("[Roleta V1.4.0] Não foi possível consultar a duração no Spotify.", error);
    }
  }

  const service = musicBrainz();
  if (!service) return { status: failed ? "error" : "pending" };
  try {
    const ms = await loadMusicBrainzDuration(album, service);
    if (ms) return { ms, source: "musicbrainz" };
  } catch (error) {
    failed = true;
    console.warn("[Roleta V1.4.0] Não foi possível consultar a duração no MusicBrainz.", error);
  }
  return { status: failed ? "error" : "none" };
}

async function enrichDurations(albums, onProgress) {
  let cursor = 0;
  let done = 0;
  let consecutiveErrors = 0;
  async function worker() {
    while (wrapper.isConnected && consecutiveErrors < CFG.maxConsecutiveFailures) {
      const album = albums[cursor++];
      if (!album) break;
      await loadAlbumDuration(album);
      consecutiveErrors = album.durationStatus === "error" ? consecutiveErrors + 1 : 0;
      onProgress?.(++done);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CFG.durationConcurrency, albums.length) }, worker));
}

function hydrateDurations(entries) {
  for (const album of entries) {
    if (album.durationMs > 0) continue;

    const cached = cachedDuration(album);
    if (cached) {
      album.durationMs = cached.ms;
      album.durationSource = cached.source;
      album.durationStatus = "cached";
    }
  }
}


// ============================================================
// SPOTIFY — NORMALIZAÇÃO E BIBLIOTECA
// ============================================================

function normalizeSpotifyAlbum(item) {
  if (!item) return null;

  const raw = item.album || item;

  if (!raw?.id) return null;

  const names = arr(raw.artists).map(a => textValue(a?.name)).filter(Boolean);
  const artists = names.length ? names : ["Artista desconhecido"];
  const id = textValue(raw.id);

  const entry = {
    source: "spotify",
    id,
    ids: [id],

    name: textValue(raw.name) || "Álbum sem nome",
    artist: artists.join(", "),
    artists,

    albumType: norm(raw.album_type || "album"),
    releaseDate: textValue(raw.release_date),
    totalTracks: positiveNumber(raw.total_tracks),

    spotifyUrl: textValue(raw.external_urls?.spotify) || `https://open.spotify.com/album/${id}`,
    image: raw.images?.[0]?.url || "",

    durationMs: 0,
    durationStatus: "pending",
    durationSource: null,

    catalogued: false,
    catalogPath: null,
    rating: null,
    cataloguedAt: null,
    scrobbles: null // álbuns do Spotify não têm contagem própria
  };

  prepareEntry(entry);

  const duration = completeSpotifyTracks(raw.tracks, entry.totalTracks);
  if (duration) {
    entry.durationMs = duration;
    entry.durationSource = "spotify";
    entry.durationStatus = "found";
  }

  return entry;
}

async function loadSpotifyLibrary() {
  const map = new Map();
  let offset = 0;
  let finished = false;
  for (let pageIndex = 0; pageIndex < CFG.maxLibraryPages; pageIndex++) {
    const response = await spotifySavedAlbums(offset);
    const page = spotifyPage(response);
    if (!page || (page.offset != null && page.offset !== offset)) {
      throw new Error("Resposta de biblioteca inválida do Spotify.");
    }
    const countBefore = map.size;
    for (const item of page.items) {
      const album = normalizeSpotifyAlbum(item);
      if (album && !map.has(album.id)) map.set(album.id, album);
    }
    offset += page.items.length;
    const total = responseTotal(response);
    if (offset > 0 && page.items.length && map.size === countBefore) {
      throw new Error("A paginação da biblioteca Spotify não avançou.");
    }
    if (page.next === null || (!page.next && (total ? offset >= total : page.items.length < CFG.pageSize))) {
      if (total && offset < total) throw new Error("Biblioteca Spotify incompleta.");
      finished = true;
      break;
    }
    if (!page.items.length) throw new Error("Biblioteca Spotify incompleta.");
  }
  if (!finished) throw new Error("A biblioteca Spotify excede o limite de páginas da Roleta.");

  spotifyLibrary = Array.from(map.values());
  spotifyLoaded = true;
  hydrateDurations(spotifyLibrary);
  return spotifyLibrary;
}

async function ensureSpotifyLibrary(force = false) {
  if (spotifyLoaded && !force) return;

  await loadSpotifyLibrary();
}


// ============================================================
// CATÁLOGO — MUSICAS/
// ============================================================

function isInsideCentral(path) {
  const p = String(path || "").replace(/\\/g, "/");
  const central = CFG.central.replace(/\\/g, "/");

  return p === central || p.startsWith(`${central}/`);
}

function firstValue(page, fields) {
  for (const field of fields) {
    const value = page[field];

    if (value != null && value !== "") return value;
  }

  return null;
}

function extractCatalogArtists(page) {
  for (const field of ARTIST_FIELDS) {
    const list = listOf(page[field]).map(textValue).map(s => s.trim()).filter(Boolean);

    if (list.length) return list;
  }

  return [];
}

function extractCatalogAlbum(page) {
  for (const field of ALBUM_FIELDS) {
    const text = textValue(page[field]).trim();

    if (text) return text;
  }

  return "";
}

// Nota ≤ 0 ou vazia = sem nota.
function extractCatalogRating(page) {
  for (const field of RATING_FIELDS) {
    const raw = page[field];

    if (raw == null || raw === "") continue;

    const n = parseFloat(textValue(raw).replace(",", "."));

    if (Number.isFinite(n) && n > 0) return n;
  }

  return null;
}

// V0.42 — scrobbles: SOMENTE número inteiro >= 1.
// Ausente, texto ("3"), 0, negativo ou decimal = desconhecido (null).
function validScrobbles(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 ? value : null;
}

function extractCatalogScrobbles(page) {
  for (const field of SCROBBLES_FIELDS) {
    const n = validScrobbles(page[field]);

    if (n !== null) return n;
  }

  return null;
}

function extractCataloguedAt(page) {
  for (const field of CATALOGUED_FIELDS) {
    const t = parseDateValue(page[field]);

    if (t) return t;
  }

  return null;
}

// Procura links/URIs de álbum do Spotify em qualquer campo da nota.
function extractSpotifyIds(page) {
  const ids = new Set();
  const regex = /(?:open\.spotify\.com\/(?:intl-[a-z]+\/)?album\/|spotify:album:)([A-Za-z0-9]{22})/g;

  try {
    for (const key of Object.keys(page)) {
      if (key === "file") continue;

      for (const item of listOf(page[key])) {
        const text = typeof item === "string" ? item : textValue(item);

        for (const m of text.matchAll(regex)) ids.add(m[1]);
      }
    }
  } catch {}

  return [...ids];
}

// Capa da nota: URL externa ou imagem do vault.
function extractCatalogCover(page, path) {
  for (const field of COVER_FIELDS) {
    const raw = firstValue(page, [field]);

    if (!raw) continue;

    const value = typeof raw === "string" ? raw.trim() : textValue(raw).trim();

    if (/^https?:\/\//i.test(value)) return value;

    try {
      const link = (typeof raw === "string" ? raw : value)
        .replace(/^!?\[\[|\]\]$/g, "")
        .split("|")[0]
        .split("#")[0];

      const file = app.metadataCache.getFirstLinkpathDest(link, path);

      if (file) return app.vault.getResourcePath(file);
    } catch {}
  }

  return "";
}

// Último recurso: "Artista - Álbum" no nome do arquivo (só em notas de música).
function parseFileName(name) {
  const m = String(name || "").match(/^(.+?)\s+[-–—]\s+(.+)$/);

  return m ? { artist: m[1].trim(), album: m[2].trim() } : null;
}

function loadCatalog() {
  const result = [];

  for (const page of dv.pages(`"${CFG.root}"`)) {
    const path = textValue(page.file?.path);

    if (!path || isInsideCentral(path)) continue;
    if (norm(page.file?.name).includes("template")) continue;

    const type = norm(textValue(page.type));

    if (/artist|track|song|person|label|playlist/.test(type)) continue;

    let artists = extractCatalogArtists(page);
    let album = extractCatalogAlbum(page);

    if (!artists.length || !album) {
      const musicTag = listOf(page.file?.tags).some(t => norm(textValue(t)).includes("mediadb/music"));

      if (/release|album/.test(type) || musicTag) {
        const parsed = parseFileName(page.file?.name);

        if (parsed) {
          if (!artists.length) artists = [parsed.artist];
          if (!album) album = parsed.album;
        }
      }
    }

    if (!artists.length || !album) continue;

    const durationMs = positiveNumber(page.durationMs ?? page.duration_ms);
    result.push(prepareEntry({
      source: "catalog",
      id: null,
      ids: extractSpotifyIds(page),
      ...catalogMusicBrainzIds(page),

      name: album,
      artist: artists.join(", "),
      artists,

      albumType: "",
      releaseDate: textValue(page.releaseDate || page.year).match(/^\d{4}(?:-\d{2}(?:-\d{2})?)?/)?.[0] || "",
      totalTracks: positiveNumber(page.totalTracks ?? page.trackCount),

      spotifyUrl: "",
      image: extractCatalogCover(page, path),

      durationMs,
      durationStatus: durationMs ? "found" : "pending",
      durationSource: durationMs ? "local" : null,

      catalogued: true,
      catalogPath: path,
      rating: extractCatalogRating(page),
      cataloguedAt: extractCataloguedAt(page),
      scrobbles: extractCatalogScrobbles(page)
    }));
  }

  catalogEntries = result;

  hydrateDurations(catalogEntries);

  return catalogEntries;
}


// ============================================================
// CRUZAMENTO: NOTAS ↔ SPOTIFY
// ============================================================

function applyCachedLink(entry) {
  const cached = linkCache[entry.key];

  if (!cached) return;

  if (!entry.id && cached.id) entry.id = cached.id;
  if (!entry.spotifyUrl && cached.url) entry.spotifyUrl = cached.url;
  if (!entry.image && cached.image) entry.image = cached.image;
  if (!entry.albumType && cached.albumType) entry.albumType = cached.albumType;
}

function rememberLink(entry) {
  if (!entry.id) return;

  linkCache[entry.key] = {
    id: entry.id,
    url: entry.spotifyUrl,
    image: entry.image || "",
    albumType: entry.albumType || ""
  };
}

function linkCatalogWithSpotify() {
  // links já descobertos (funciona offline)
  for (const entry of catalogEntries) {
    // ID escrito na própria nota
    if (!entry.id && entry.ids.length === 1) {
      entry.id = entry.ids[0];
      entry.spotifyUrl = `https://open.spotify.com/album/${entry.id}`;
    }

    applyCachedLink(entry);
  }

  if (spotifyLibrary.length) {
    const catalogIndex = buildMatchIndex(catalogEntries);
    const spotifyIndex = buildMatchIndex(spotifyLibrary);

    // Spotify → nota
    for (const album of spotifyLibrary) {
      const match = findMatch(catalogIndex, album);

      if (match) {
        album.catalogued = true;
        album.catalogPath = match.entry.catalogPath;
        album.rating = match.entry.rating;
        album.cataloguedAt = match.entry.cataloguedAt;

      } else {
        album.catalogued = false;
        album.catalogPath = null;
        album.rating = null;
        album.cataloguedAt = null;
      }
    }

    // nota → Spotify (link, capa, tipo)
    for (const entry of catalogEntries) {
      const match = findMatch(spotifyIndex, entry);

      if (!match) continue;

      const sp = match.entry;

      entry.id = sp.id;
      entry.spotifyUrl = sp.spotifyUrl;
      entry.albumType = sp.albumType;
      const verified = entry.ids.length
        ? match.tier === "id" && entry.ids.length === 1
        : strictSpotifyMatch(spotifyIndex.byTitle.get(entry.titleKey) || [], entry)?.id === sp.id;
      if (verified) {
        entry.verifiedSpotifyId = sp.id;
      }

      if (!entry.image) entry.image = sp.image;

      if (verified && sp.durationMs > 0 && !(entry.durationMs > 0)) {
        entry.durationMs = sp.durationMs;
        entry.durationStatus = sp.durationStatus;
        entry.durationSource = sp.durationSource;
      }
    }
  }

  for (const entry of catalogEntries) rememberLink(entry);

  saveLinkCache();
  hydrateDurations(catalogEntries);
}

const MBID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const MB_SEARCH_LIMIT = 25;

function validMbid(value) {
  const id = textValue(value).toLowerCase();
  return MBID.test(id) ? id : "";
}

function catalogMusicBrainzIds(page) {
  const fields = [page.file?.frontmatter || {}, page];
  const validField = aliases => {
    for (const source of fields) {
      for (const [key, value] of Object.entries(source)) {
        if (!aliases.includes(key.toLowerCase().replace(/[^a-z0-9]/g, ""))) continue;
        const id = listOf(value).map(validMbid).find(Boolean);
        if (id) return id;
      }
    }
    return "";
  };
  const link = textValue(page.url).match(/^https?:\/\/(?:www\.)?musicbrainz\.org\/(release-group|release)\/([\da-f-]+)\/?(?:[?#].*)?$/i);
  const fromMediaDB = norm(page.dataSource) === "musicbrainz api" ? validMbid(page.id) : "";
  return {
    releaseMbid: validField(["musicbrainzreleaseid", "musicbrainzreleasembid", "musicbrainzrelease", "releasembid", "mbreleaseid"]) ||
      (link?.[1].toLowerCase() === "release" ? validMbid(link[2]) : ""),
    releaseGroupMbid: validField(["musicbrainzreleasegroupid", "musicbrainzreleasegroupmbid", "musicbrainzreleasegroup", "releasegroupmbid", "mbreleasegroupid"]) ||
      (link?.[1].toLowerCase() === "release-group" ? validMbid(link[2]) : fromMediaDB),
    artistMbid: validField(["musicbrainzartistid", "musicbrainzartistmbid", "artistmbid", "mbartistid"])
  };
}

function metadataKey(entry) {
  return JSON.stringify([entry.source, entry.catalogPath || "", entry.ids || [], entry.releaseMbid || "",
    entry.releaseGroupMbid || "", entry.artistMbid || "", norm(entry.name), (entry.artists || []).map(norm),
    entry.releaseDate || "", entry.totalTracks || 0]);
}

function supportsMusicBrainz(service) {
  const [major, minor] = String(service?.version || "").split(".").map(Number);
  return major === 1 && (service.distribution === "public" || minor >= 4) && service.supportsTracklistOnly === true &&
    ["searchReleases", "lookupRelease", "normalizeName", "artistCredits"]
      .every(method => typeof service[method] === "function");
}

let musicBrainzSourceChecked = false;
function musicBrainz() {
  if (!musicBrainzSourceChecked) {
    musicBrainzSourceChecked = true;
    try {
      const source = localStorage.getItem("ntn-musicbrainz-source-v1");
      if (source && !globalThis.NoteToNoteMusicBrainz) {
        const http = typeof requestUrl === "function" ? requestUrl :
          window.requestUrl || (typeof require === "function" ? require("obsidian").requestUrl : null);
        new Function("requestUrl", source)(http);
        if (supportsMusicBrainz(globalThis.NoteToNoteMusicBrainz)) {
          globalThis[Symbol.for("note-to-note.musicbrainz.activeSource")]=source;
        }
      }
    } catch (error) {
      console.warn("[Roleta V1.4.0] Serviço MusicBrainz compartilhado indisponível.", error);
    }
  }
  const service = globalThis.NoteToNoteMusicBrainz;
  return supportsMusicBrainz(service) ? service : null;
}

function exactCredits(candidate, expected, normalize) {
  return candidate.length > 0 && expected?.length === candidate.length &&
    candidate.every((artist, i) => normalize(artist) === normalize(expected[i]));
}

function compatibleDate(candidate, expected) {
  if (!expected) return true;
  return !!candidate && (candidate.startsWith(expected) || expected.startsWith(candidate));
}

function strictSpotifyMatch(candidates, entry) {
  const exact = candidates.filter(candidate =>
    norm(candidate.name) === norm(entry.name) && exactCredits(candidate.artists, entry.artists, norm) &&
    compatibleDate(candidate.releaseDate, entry.releaseDate) &&
    (!entry.totalTracks || candidate.totalTracks === entry.totalTracks));
  return exact.length === 1 ? exact[0] : null;
}

async function searchSpotifyAlbum(entry) {
  const sdk = spotifySDK();
  if (typeof sdk?.search !== "function") return null;
  const q = `album:${entry.name} artist:${entry.artists[0] || ""}`;
  const response = await sdk.search(q, ["album"], undefined, 10);
  const page = spotifyPage(response?.albums || response);
  if (!page) throw new Error("Resposta de busca inválida do Spotify.");
  const candidates = new Map(page.items.map(normalizeSpotifyAlbum).filter(Boolean).map(album => [album.id, album]));
  const exact = strictSpotifyMatch([...candidates.values()], entry);
  // Uma busca truncada pode omitir outra edição igualmente elegível.
  return exact && !page.next && (!page.total || page.total <= page.items.length) ? exact : null;
}

// Mantém a busca aproximada existente para navegação; duração exige edição verificável.
async function findSpotifyLink(entry) {
  if (entry.spotifyUrl) return entry.spotifyUrl;
  const fallback = "https://open.spotify.com/search/" +
    encodeURIComponent(`${entry.artists[0] || ""} ${entry.name}`.trim());
  const sdk = spotifySDK();
  if (typeof sdk?.search !== "function") return fallback;
  try {
    const q = `album:${entry.name} artist:${entry.artists[0] || ""}`;
    const response = await sdk.search(q, ["album"], undefined, 10);
    const candidates = extractItems(response).map(normalizeSpotifyAlbum).filter(Boolean);
    const match = findMatch(buildMatchIndex(candidates), entry);
    if (match) {
      entry.id = match.entry.id;
      entry.spotifyUrl = match.entry.spotifyUrl;
      entry.albumType ||= match.entry.albumType;
      entry.image ||= match.entry.image;
      rememberLink(entry);
      saveLinkCache();
      return entry.spotifyUrl;
    }
  } catch (error) {
    console.warn("[Roleta V1.4.0] Busca pontual no Spotify falhou:", error);
  }
  return fallback;
}

function exactMusicBrainzTitle(entity, entry, service) {
  const normalize = service.normalizeName;
  const artistId = validMbid(entity?.["artist-credit"]?.[0]?.artist?.id);
  return normalize(entity?.title) === normalize(entry.name) &&
    (!entry.artistMbid || artistId === entry.artistMbid) &&
    exactCredits(service.artistCredits(entity), entry.artists, normalize);
}

function matchesMusicBrainzEdition(item, entry, service, trackCount = Number(item["track-count"])) {
  return exactMusicBrainzTitle(item, entry, service) &&
    (!entry.releaseGroupMbid || item["release-group"]?.id === entry.releaseGroupMbid) &&
    compatibleDate(item.date, entry.releaseDate) &&
    (!entry.totalTracks || trackCount === entry.totalTracks);
}

async function matchingMusicBrainzReleases(entry, service) {
  const candidates = await service.searchReleases(entry.name, entry.artists, MB_SEARCH_LIMIT);
  return candidates.length < MB_SEARCH_LIMIT
    ? candidates.filter(item => matchesMusicBrainzEdition(item, entry, service))
    : [];
}

async function findMusicBrainzRelease(entry, service) {
  if (entry.releaseMbid) {
    const release = await service.lookupRelease(entry.releaseMbid, { tracklistOnly: true });
    return !entry.releaseGroupMbid || release["release-group"]?.id === entry.releaseGroupMbid ? release : null;
  }
  const exact = await matchingMusicBrainzReleases(entry, service);
  if (exact.length !== 1 || !validMbid(exact[0].id)) return null;
  const release = await service.lookupRelease(exact[0].id, { tracklistOnly: true });
  const trackCount = release.media?.reduce((total, disc) => total + Number(disc["track-count"] || 0), 0);
  return matchesMusicBrainzEdition(release, entry, service, trackCount) ? release : null;
}

// ============================================================
// FILTROS
// ============================================================

// Filtros do acervo só valem quando "Já catalogado" está selecionado.
const catalogMode = () => state.catalog === "catalogued";
const ratingActive = () => catalogMode() && state.ratingEnabled;
const timeActive = () => catalogMode() && state.timeEnabled;
const scrobblesActive = () => catalogMode() && state.scrobblesEnabled; // V0.42

function currentPool() {
  return catalogMode() ? catalogEntries : spotifyLibrary;
}

function timeThreshold() {
  const d = new Date();
  const n = Math.max(1, Number(state.timeValue) || 1);

  if (state.timeUnit === "days") d.setDate(d.getDate() - n);
  else if (state.timeUnit === "weeks") d.setDate(d.getDate() - 7 * n);
  else if (state.timeUnit === "years") d.setFullYear(d.getFullYear() - n);
  else d.setMonth(d.getMonth() - n);

  return d.getTime();
}

function hasDurationRestriction() {
  return state.durationEnabled && (state.durationMin !== null || state.durationMax !== null);
}

function matchesDurationFilter(album) {
  if (!hasDurationRestriction()) return true;

  const ms = album.durationMs;
  return Number.isFinite(ms) && ms > 0 &&
    (state.durationMin === null || ms >= state.durationMin * 60000) &&
    (state.durationMax === null || ms <= state.durationMax * 60000);
}

function matchesCatalogFilter(album) {
  if (state.catalog === "catalogued") return album.catalogued;
  if (state.catalog === "uncatalogued") return !album.catalogued;

  return true;
}

// Sem tipo conhecido (nota sem ligação com o Spotify) = passa.
function matchesTypeFilter(album) {
  if (state.type === "any") return true;
  if (!album.albumType) return true;

  return norm(album.albumType) === norm(state.type);
}

function matchesRatingFilter(album) {
  if (!ratingActive()) return true;

  const rating = Number(album.rating);

  if (!(rating > 0)) return false;

  return rating >= state.ratingMin && rating <= state.ratingMax;
}

function matchesTimeFilter(album) {
  if (!timeActive()) return true;

  if (!album.cataloguedAt) return false;

  const threshold = timeThreshold();

  return state.timeMode === "older"
    ? album.cataloguedAt <= threshold
    : album.cataloguedAt >= threshold;
}

// V1.0 — audições por intervalo inclusivo; campo vazio = sem limite.
function matchesScrobblesFilter(album) {
  if (!scrobblesActive()) return true;
  const n = validScrobbles(album.scrobbles);
  if (n === null) return false;
  if (state.scrobblesMin !== null && n < state.scrobblesMin) return false;
  if (state.scrobblesMax !== null && n > state.scrobblesMax) return false;
  return true;
}

function matchesArtistFilter(album) {
  if (state.artist === "all") return true;

  const wanted = norm(state.artist);

  return album.artists.some(a => norm(a) === wanted);
}

function applyFilters({ skipDuration = false } = {}) {
  return currentPool().filter(
    album =>
      (skipDuration || matchesDurationFilter(album)) &&
      matchesCatalogFilter(album) &&
      matchesTypeFilter(album) &&
      matchesRatingFilter(album) &&
      matchesTimeFilter(album) &&
      matchesScrobblesFilter(album) &&
      matchesArtistFilter(album)
  );
}

// ============================================================
// ESTATÍSTICAS
// ============================================================


function unitLabel(n, unit) {
  const one = { days: "dia", weeks: "semana", months: "mês", years: "ano" }[unit];
  const many = { days: "dias", weeks: "semanas", months: "meses", years: "anos" }[unit];

  return n === 1 ? one : many;
}

function describeTime() {
  const n = Math.max(1, Number(state.timeValue) || 1);
  const unit = `${n} ${unitLabel(n, state.timeUnit)}`;

  return state.timeMode === "older"
    ? `Catalogados há mais de ${unit}.`
    : `Catalogados nos últimos ${unit}.`;
}

// ============================================================
// VISUAL
// ============================================================

document.getElementById("ntn-experimental-roulette-style")?.remove();

const style = document.createElement("style");

style.id = "ntn-experimental-roulette-style";

style.textContent = `
.ntn-experiment-roulette {
 --nt-bg:var(--ntn-ui-bg); --nt-surface:var(--ntn-ui-surface); --nt-surface-2:var(--ntn-ui-raised);
 --nt-line:var(--ntn-ui-border); --nt-ink:var(--ntn-ui-text); --nt-muted:var(--ntn-ui-muted);
 --nt-accent:var(--ntn-ui-accent); --nt-accent-bg:var(--ntn-ui-selected);
 display:flex; flex-direction:column; gap:15px; width:100%; max-width:990px;
 min-width:0; margin:0 auto; padding:24px 26px 34px; background:var(--nt-bg);
 color:var(--nt-ink); border:1px solid var(--nt-line); border-radius:10px;
 font-family:var(--font-interface),system-ui,sans-serif; font-size:14px; line-height:1.5;
}
.ntn-experiment-roulette,.ntn-experiment-roulette * {box-sizing:border-box}
.ntn-experiment-roulette > * {min-width:0;max-width:100%}
.ntn-experiment-roulette button,.ntn-experiment-roulette input,.ntn-experiment-roulette select {font:inherit;box-shadow:none!important}
.ntn-experiment-roulette button:focus-visible,.ntn-experiment-roulette input:focus-visible,.ntn-experiment-roulette select:focus-visible,.ntn-experiment-roulette summary:focus-visible {outline:2px solid var(--nt-accent);outline-offset:2px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-hero {padding:8px 2px 14px;border-bottom:1px solid var(--nt-line)}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-eyebrow {font-size:10px;letter-spacing:.19em;font-weight:750;color:var(--nt-accent)}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-hero-title {font-size:clamp(25px,4vw,35px);font-weight:750;letter-spacing:-.045em;line-height:1.16;margin:9px 0 7px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-hero-subtitle {font-size:12px;color:var(--nt-muted);line-height:1.65}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-panel {padding:19px;border:1px solid var(--nt-line);border-radius:7px;background:var(--nt-surface);min-width:0}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-section-title {margin-bottom:13px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-section-title-main {font-size:16px;font-weight:750;letter-spacing:-.02em}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-section-title-sub {font-size:12px;color:var(--nt-muted);margin-top:4px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-modes {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-bottom:16px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-modes .roleta-mode {display:flex;flex-direction:column;align-items:flex-start;gap:3px;min-width:0;min-height:65px;padding:11px 13px;text-align:left;background:var(--nt-bg)!important;border:1px solid var(--nt-line)!important;border-radius:5px!important;color:var(--nt-ink)!important;cursor:pointer}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-modes .roleta-mode.active {background:var(--nt-accent-bg)!important;border-color:var(--nt-accent)!important}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-mode-name {font-size:13px;font-weight:750}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-mode-desc {font-size:11px;color:var(--nt-muted);line-height:1.4}
/* Beta 3.1: Obsidian Mobile pode impor white-space:nowrap aos botoes. */
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-modes .roleta-mode {width:100%;max-width:100%;height:auto;box-sizing:border-box;white-space:normal!important;overflow-wrap:anywhere;word-break:normal}
:where(.ntn-experiment-roulette) .roleta-modes .roleta-mode .roleta-mode-name,
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-modes .roleta-mode .roleta-mode-desc {display:block;width:100%;max-width:100%;min-width:0;white-space:normal!important;overflow-wrap:anywhere;word-break:normal;text-overflow:clip;}

:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-controls {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--ntn-ui-space-3)}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-control {display:flex;flex-direction:column;gap:5px;min-width:0}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-control label {font-size:10px;letter-spacing:.06em;font-weight:700;color:var(--nt-muted)}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-control select,:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-control input,:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-time-row select,:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-time-row input {width:100%;min-width:0;min-height:37px;padding:8px 10px;background:var(--nt-bg)!important;color:var(--nt-ink)!important;border:1px solid var(--nt-line)!important;border-radius:5px!important;font-size:12px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-control select:focus,:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-control input:focus {border-color:var(--nt-accent)!important}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-source {margin-top:12px;font-size:11px;color:var(--nt-muted)}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-fold {margin-top:11px;border:1px solid var(--nt-line);border-radius:6px;background:var(--nt-bg);min-width:0;overflow:hidden}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-fold > summary {display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;cursor:pointer;font-size:12px;font-weight:750;list-style:none}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-fold > summary::-webkit-details-marker {display:none}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-fold > summary::after {content:'⌄';color:var(--nt-muted);font-size:15px;margin-left:8px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-fold[open] > summary::after {transform:rotate(180deg)}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-fold[open] > summary {border-bottom:1px solid var(--nt-line)}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-acervo {padding:14px;display:flex;flex-direction:column;gap:12px;min-width:0}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-acervo > div + div {border-top:1px solid var(--nt-line);padding-top:12px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-group-head {display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-switch {display:flex;align-items:center;gap:8px;font-size:12px;font-weight:650;cursor:pointer}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-switch input {accent-color:var(--nt-accent);margin:0}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-group-value {font-size:11px;font-weight:700;color:var(--nt-accent)}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-group-value.is-off {color:var(--nt-muted)}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-group-body {margin-top:10px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-group-body.is-off {opacity:.42;pointer-events:none}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-rating-row {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;min-width:0}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-rating-field {display:flex;flex-direction:column;gap:5px;min-width:0}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-rating-field label {font-size:11px;color:var(--nt-muted);font-weight:600}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-rating-field input {width:100%;min-width:0;max-width:100%;box-sizing:border-box}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-time-row {display:flex;gap:8px;flex-wrap:wrap}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-time-row select {flex:1;min-width:130px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-time-row input {width:90px;flex:0 0 90px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-scrob-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-hint {margin-top:7px;font-size:11px;color:var(--nt-muted);line-height:1.5}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-buttons button,:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-result-buttons button {padding:8px 12px!important;min-height:34px;background:transparent!important;color:var(--nt-muted)!important;border:1px solid var(--nt-line)!important;border-radius:5px!important;font-size:12px!important;font-weight:650;cursor:pointer}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-buttons button:hover,:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-result-buttons button:hover {color:var(--nt-ink)!important;border-color:var(--nt-accent)!important}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-buttons button:disabled,:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-result-buttons button:disabled {opacity:.5;cursor:default}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-buttons {display:flex;gap:8px;flex-wrap:wrap;margin-top:15px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-buttons button:first-child {background:var(--nt-accent)!important;border-color:var(--nt-accent)!important;color:var(--ntn-ui-text)!important}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-stats {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-stat {padding:12px 14px;border:1px solid var(--nt-line);border-radius:6px;background:var(--nt-surface)}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-stat-value {font-size:21px;font-weight:750;letter-spacing:-.035em}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-stat-label {font-size:11px;color:var(--nt-muted);margin-top:4px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-result-empty {padding:19px;background:var(--nt-bg);border:1px dashed var(--nt-line);border-radius:5px;color:var(--nt-muted);font-size:12px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-result-card {display:flex;gap:17px;align-items:center}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-cover {width:135px;height:135px;flex:0 0 135px;border-radius:5px;overflow:hidden;background:var(--nt-surface-2);display:flex;align-items:center;justify-content:center;color:var(--nt-muted);font-size:28px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-cover img {width:100%;height:100%;object-fit:cover;display:block}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-result-body {min-width:0;flex:1}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-result-eyebrow {font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--nt-accent);font-weight:750}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-result-title {margin-top:5px;font-size:20px;font-weight:750;letter-spacing:-.03em;overflow-wrap:anywhere}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-result-artist {font-size:12px;color:var(--nt-accent);margin-top:4px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-result-meta {display:flex;flex-wrap:wrap;gap:6px;margin-top:11px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-tag {padding:3px 7px;border:1px solid var(--nt-line);border-radius:4px;background:var(--nt-bg);color:var(--nt-muted);font-size:10px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-result-buttons {display:flex;gap:7px;flex-wrap:wrap;margin-top:13px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-loading {padding:12px 0;color:var(--nt-muted);font-size:12px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-error {padding:12px;border:1px solid var(--ntn-ui-error);border-radius:5px;color:var(--ntn-ui-error);font-size:12px}
@media(max-width:600px){
.ntn-experiment-roulette {padding:17px 14px 24px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-panel {padding:14px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-modes {grid-template-columns:repeat(2,minmax(0,1fr))}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-mode-desc {font-size:10px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-stats {grid-template-columns:repeat(2,minmax(0,1fr))}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-result-card {flex-direction:column;align-items:stretch}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-cover {width:125px;height:125px;flex-basis:125px}
}
@container(max-width:600px){
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-panel {padding:14px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-modes {grid-template-columns:repeat(2,minmax(0,1fr))}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-mode-desc {font-size:10px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-stats {grid-template-columns:repeat(2,minmax(0,1fr))}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-result-card {flex-direction:column;align-items:stretch}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-cover {width:125px;height:125px;flex-basis:125px}
}
`;

style.textContent += `
/* Resultado e histórico da sessão */
.ntn-experiment-roulette.ntn-visual-beta.roleta-session-play .roleta-controls-panel,.ntn-experiment-roulette.ntn-visual-beta.roleta-session-play .roleta-stats,.ntn-experiment-roulette.ntn-visual-beta.roleta-session-play .roleta-hero {display:none!important}
.ntn-experiment-roulette.ntn-visual-beta.roleta-session-config .roleta-result-panel {display:none!important}
.ntn-experiment-roulette.ntn-visual-beta.roleta-session-play .roleta-result-panel {display:flex;flex-direction:column;gap:16px}
.ntn-experiment-roulette.ntn-visual-beta.roleta-session-play .roleta-result-card {align-items:center;gap:25px}
.ntn-experiment-roulette.ntn-visual-beta.roleta-session-play .roleta-cover {width:min(29vw,310px);height:min(29vw,310px);flex:0 0 min(29vw,310px)}
.ntn-experiment-roulette.ntn-visual-beta.roleta-session-play .roleta-result-title {font-size:clamp(23px,3vw,35px)}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-toolbar {display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-toolbar-title {font-size:19px;font-weight:750}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-toolbar button,.ntn-experiment-roulette.ntn-visual-beta .roleta-session-actions button {background:transparent!important;color:var(--nt-ink)!important;border:1px solid var(--nt-line)!important;border-radius:6px!important;padding:9px 12px!important;cursor:pointer;font-size:12px!important}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-toolbar button:hover,.ntn-experiment-roulette.ntn-visual-beta .roleta-session-actions button:hover {border-color:var(--nt-accent)!important}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-actions {display:flex;gap:9px;flex-wrap:wrap}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-actions .roleta-session-primary {background:var(--nt-accent)!important;color:var(--ntn-ui-text)!important;border-color:var(--nt-accent)!important;font-weight:750}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-actions button:disabled {opacity:.45;cursor:default}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-history {border:1px solid var(--nt-line);border-radius:7px;padding:13px;background:var(--nt-bg)}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-history summary {cursor:pointer;font-size:13px;font-weight:700}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-history-list {display:flex;flex-direction:column;gap:8px;margin-top:12px}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-history-item {display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px;border:1px solid var(--nt-line);border-radius:5px}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-history-item span {font-size:12px;overflow-wrap:anywhere}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-history-item button {background:transparent!important;border:1px solid var(--nt-line)!important;border-radius:4px!important;color:var(--nt-ink)!important;padding:5px 8px!important;cursor:pointer;font-size:11px!important}
@media(max-width:650px){.ntn-experiment-roulette.ntn-visual-beta.roleta-session-play .roleta-result-card {flex-direction:column;align-items:stretch}.ntn-experiment-roulette.ntn-visual-beta.roleta-session-play .roleta-cover {width:min(75vw,280px);height:min(75vw,280px);flex:0 0 auto}.ntn-experiment-roulette.ntn-visual-beta .roleta-session-actions button {flex:1}}
@container(max-width:650px){.ntn-experiment-roulette.ntn-visual-beta.roleta-session-play .roleta-result-card {flex-direction:column;align-items:stretch}.ntn-experiment-roulette.ntn-visual-beta.roleta-session-play .roleta-cover {width:min(75vw,280px);height:min(75vw,280px);flex:0 0 auto}.ntn-experiment-roulette.ntn-visual-beta .roleta-session-actions button {flex:1}}

/* NTN VISUAL — START */
.ntn-experiment-roulette.ntn-visual-beta {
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
 font-size:14px; line-height:1.55;
}
.ntn-experiment-roulette.ntn-visual-beta, .ntn-experiment-roulette.ntn-visual-beta * {box-sizing:border-box;}
.ntn-experiment-roulette.ntn-visual-beta > * {min-width:0;}
.ntn-experiment-roulette.ntn-visual-beta button {min-height:var(--ntn-ui-control)!important; max-width:100%; height:auto; white-space:normal!important; overflow-wrap:anywhere;
 font-family:inherit; font-size:12px!important; font-weight:600; line-height:1.35; padding:8px 12px!important;
 border-radius:6px!important; border:1px solid var(--ntn-ui-border)!important;
 background:var(--ntn-ui-surface)!important; color:var(--ntn-ui-text)!important; box-shadow:none!important;
 touch-action:manipulation;}
.ntn-experiment-roulette.ntn-visual-beta button:hover:not(:disabled) {border-color:var(--ntn-ui-accent)!important;}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-primary, .ntn-experiment-roulette.ntn-visual-beta button.active, .ntn-experiment-roulette.ntn-visual-beta button.is-active {background:var(--ntn-ui-selected)!important; border-color:var(--ntn-ui-accent)!important; color:var(--ntn-ui-text)!important;}
.ntn-experiment-roulette.ntn-visual-beta button:disabled {opacity:.5; cursor:default;}
.ntn-experiment-roulette.ntn-visual-beta :is(button,input,select,textarea,a,summary):focus-visible {outline:2px solid var(--ntn-ui-accent); outline-offset:3px;}
.ntn-experiment-roulette.ntn-visual-beta :is(input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea) {
 min-height:var(--ntn-ui-control); min-width:0; max-width:100%; padding:8px 10px; border-radius:6px!important;
 background:var(--ntn-ui-bg)!important; color:var(--ntn-ui-text)!important; border:1px solid var(--ntn-ui-border)!important; font-family:inherit; font-size:12px;}
.ntn-experiment-roulette.ntn-visual-beta :is(input[type=checkbox],input[type=radio],input[type=range]) {accent-color:var(--ntn-ui-accent);}
.ntn-experiment-roulette.ntn-visual-beta .roleta-controls-panel,.ntn-experiment-roulette.ntn-visual-beta .roleta-session-history {border-radius:var(--ntn-ui-radius)!important; border-color:var(--ntn-ui-border)!important;}
.ntn-experiment-roulette.ntn-visual-beta .roleta-hero-title {font-size:clamp(25px,3.5vw,34px); line-height:1.18; letter-spacing:-.035em; font-weight:750; overflow-wrap:anywhere;}
.ntn-experiment-roulette.ntn-visual-beta :is(h2,h3) {line-height:1.3; overflow-wrap:anywhere;}
.ntn-experiment-roulette.ntn-visual-beta :is(summary,label) {overflow-wrap:anywhere;}
.ntn-experiment-roulette.ntn-visual-beta summary {min-height:32px; cursor:pointer;}
.ntn-experiment-roulette.ntn-visual-beta .roleta-stat-value {font-variant-numeric:tabular-nums;}
@media (max-width:650px) {
 .ntn-experiment-roulette.ntn-visual-beta {padding:16px 12px 24px!important;}
 .ntn-experiment-roulette.ntn-visual-beta button {min-height:44px!important;}
 .ntn-experiment-roulette.ntn-visual-beta :is(input:not([type=checkbox]):not([type=radio]):not([type=range]),select) {min-height:42px;}
}
@container (max-width:650px) {
 .ntn-experiment-roulette.ntn-visual-beta button {min-height:44px!important;}
 .ntn-experiment-roulette.ntn-visual-beta :is(input:not([type=checkbox]):not([type=radio]):not([type=range]),select) {min-height:42px;}
}
@media (prefers-reduced-motion:reduce) {
 .ntn-experiment-roulette.ntn-visual-beta *, .ntn-experiment-roulette.ntn-visual-beta *::before, .ntn-experiment-roulette.ntn-visual-beta *::after {animation-duration:.01ms!important; animation-iteration-count:1!important; transition-duration:.01ms!important; scroll-behavior:auto!important;}
}
.ntn-experiment-roulette.ntn-visual-beta .roleta-session-actions {gap:8px}.ntn-experiment-roulette.ntn-visual-beta .roleta-session-history-item {border-radius:6px}.ntn-experiment-roulette.ntn-visual-beta .roleta-session-history-item span {min-width:0}.ntn-experiment-roulette.ntn-visual-beta .roleta-result-body {min-width:0}
.ntn-experiment-roulette.ntn-visual-beta {container-type:inline-size;}
.ntn-experiment-roulette.ntn-visual-beta .roleta-duration {margin-top:var(--ntn-ui-space-4);padding:var(--ntn-ui-space-3);border:1px solid var(--ntn-ui-border);border-radius:var(--ntn-ui-radius);background:var(--ntn-ui-bg);min-width:0;}
.ntn-experiment-roulette.ntn-visual-beta .roleta-duration .roleta-group-body {margin-top:var(--ntn-ui-space-2);}
.ntn-experiment-roulette.ntn-visual-beta .roleta-duration input:disabled {opacity:.5;cursor:default;}
.ntn-experiment-roulette.ntn-visual-beta .roleta-duration .roleta-duration-error {color:var(--ntn-ui-error);}
@container (max-width:650px) {
  .ntn-experiment-roulette.ntn-visual-beta .roleta-duration input[type="number"] {min-height:42px;}
}
@container (max-width:420px) {
  .ntn-experiment-roulette.ntn-visual-beta .roleta-controls {grid-template-columns:1fr;}
}
@container (max-width:320px) {
  .ntn-experiment-roulette.ntn-visual-beta .roleta-duration .roleta-scrob-grid {grid-template-columns:1fr;}
}
/* NTN VISUAL — END */
`;
document.head.appendChild(style);


// ============================================================
// INTERFACE
// ============================================================

const root = dv.container;

root.innerHTML = "";

const wrapper = root.createDiv({ cls: "ntn-experiment-roulette ntn-visual-beta" });
ntnAppearance.mount(wrapper);

const hero = wrapper.createDiv({ cls: "roleta-hero" });

hero.createDiv({ cls: "roleta-eyebrow", text: "NOTE TO NOTE / ROULETTE" });
hero.createDiv({ cls: "roleta-hero-title", text: "Roleta Musical" });

hero.createDiv({
  cls: "roleta-hero-subtitle",
  text: "Deixe o acaso escolher seu próximo álbum."
});


// ------------------------------------------------------------
// PAINEL DE FILTROS
// ------------------------------------------------------------

const controlsPanel = wrapper.createDiv({ cls: "roleta-panel roleta-controls-panel" });

const sectionTitle = controlsPanel.createDiv({ cls: "roleta-section-title" });

sectionTitle.createDiv({ cls: "roleta-section-title-main", text: "Filtros" });
sectionTitle.createDiv({ cls: "roleta-section-title-sub", text: "Escolha o modo e ajuste os critérios de seleção." });

const modes = controlsPanel.createDiv({ cls: "roleta-modes" });
function renderModes() {
  modes.innerHTML = "";
  for (const option of [
    { id: "random", name: "Aleatório", desc: "Chances iguais para todos os candidatos" },
    { id: "surprise", name: "Surpresa", desc: "Mais variedade de artistas" }
  ]) {
    const button = modes.createEl("button", { cls: "roleta-mode" + (state.drawMode === option.id ? " active" : "") });
    button.createSpan({ cls: "roleta-mode-name", text: option.name });
    button.createSpan({ cls: "roleta-mode-desc", text: option.desc });
    button.addEventListener("click", async () => {
      state.drawMode = option.id; saveState(); renderModes(); await refreshStats();
    });
  }
}
renderModes();
const controls = controlsPanel.createDiv({ cls: "roleta-controls" });

function createSelect(label, options, value, onChange) {
  const container = controls.createDiv({ cls: "roleta-control" });

  container.createEl("label", { text: label });

  const select = container.createEl("select");

  for (const option of options) {
    const el = select.createEl("option", { text: option.label, value: option.value });

    if (option.value === value) el.selected = true;
  }

  select.addEventListener("change", async () => {
    await onChange(select.value);
  });

  return select;
}

const catalogSelect = createSelect(
  "Catálogo",
  [
    { label: "Qualquer", value: "any" },
    { label: "Catalogado", value: "catalogued" },
    { label: "Não catalogado", value: "uncatalogued" }
  ],
  state.catalog,
  async value => {
    await onCatalogChange(value);
  }
);

createSelect(
  "Tipo",
  [
    { label: "Álbum", value: "album" },
    { label: "Qualquer tipo", value: "any" },
    { label: "Single", value: "single" },
    { label: "Compilação", value: "compilation" }
  ],
  state.type,
  async value => {
    state.type = value;
    saveState();
    await refreshStats();
  }
);

let artistSelect = createSelect(
  "Artista",
  [{ label: "Todos os artistas", value: "all" }],
  "all",
  async value => {
    state.artist = value;
    saveState();
    await refreshStats();
  }
);

const duration = controlsPanel.createDiv({ cls: "roleta-duration" });
const durationHead = duration.createDiv({ cls: "roleta-group-head" });
const durationSwitch = durationHead.createEl("label", { cls: "roleta-switch" });
const durationCheck = durationSwitch.createEl("input", { type: "checkbox" });
durationSwitch.createSpan({ text: "Filtrar por duração" });
const durationStatus = durationHead.createDiv({ cls: "roleta-group-value", attr: { role: "status" } });
const durationBody = duration.createDiv({ cls: "roleta-group-body" });
const durationLimits = durationBody.createDiv({ cls: "roleta-scrob-grid" });
const durationInputs = [];
const durationHintText = "Limites inclusivos. Deixe um campo vazio para não limitar. Com um limite preenchido, álbuns sem duração conhecida ficam de fora.";

for (const [label, key, otherKey] of [
  ["Mínima (min)", "durationMin", "durationMax"],
  ["Máxima (min)", "durationMax", "durationMin"]
]) {
  const field = durationLimits.createEl("label", { cls: "roleta-control roleta-rating-field" });
  field.createSpan({ text: label });
  const input = field.createEl("input", { type: "number" });
  input.min = "0";
  input.step = "1";
  input.placeholder = "Sem limite";
  input.value = state[key] === null ? "" : String(state[key]);
  durationInputs.push(input);
  input.addEventListener("change", async () => {
    if (!state.durationEnabled) return;
    const value = input.validity?.badInput ? undefined : durationLimit(input.value);
    const other = state[otherKey];
    let error = "";
    if (value === undefined) error = "Informe um número inteiro maior ou igual a zero.";
    else if (value !== null && other !== null &&
        (key === "durationMin" ? value > other : value < other)) {
      error = "A duração mínima não pode ser maior que a máxima.";
    }
    if (!error) state[key] = value;
    input.value = state[key] === null ? "" : String(state[key]);
    paintDuration(error);
    if (!error) {
      saveState();
      await refreshStats();
    }
  });
}
const durationHint = durationBody.createDiv({ cls: "roleta-hint", attr: { role: "status" } });

function paintDuration(error = "") {
  durationCheck.checked = state.durationEnabled;
  durationStatus.textContent = state.durationEnabled ? "ativado" : "desativado";
  durationStatus.classList.toggle("is-off", !state.durationEnabled);
  for (const input of durationInputs) input.disabled = !state.durationEnabled;
  durationHint.textContent = error || durationHintText;
  durationHint.classList.toggle("roleta-duration-error", !!error);
}

durationCheck.addEventListener("change", async () => {
  state.durationEnabled = durationCheck.checked;
  paintDuration();
  saveState();
  await refreshStats();
});
paintDuration();

const sourceLine = controlsPanel.createDiv({ cls: "roleta-source", attr: { role: "status" } });

// Filtros do acervo: só existem no modo "Já catalogado"
const acervoDetails = controlsPanel.createEl("details", { cls: "roleta-fold" });
acervoDetails.createEl("summary", { text: "Filtros do acervo" });
const acervoBox = acervoDetails.createDiv({ cls: "roleta-acervo" });

// ------------------------------------------------------------
// FILTRO DE NOTA (intervalo 1–10) + TEMPO (cataloguedAt)
// ------------------------------------------------------------

const fmtRating = n => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function renderAcervoFilters() {
  acervoBox.innerHTML = "";
  acervoDetails.style.display = catalogMode() ? "" : "none";

  if (!catalogMode()) return;



  // ---------------- NOTA ----------------
  const rating = acervoBox.createDiv();
  const ratingHead = rating.createDiv({ cls: "roleta-group-head" });

  const ratingSwitch = ratingHead.createEl("label", { cls: "roleta-switch" });
  const ratingCheck = ratingSwitch.createEl("input", { type: "checkbox" });

  ratingCheck.checked = state.ratingEnabled;
  ratingSwitch.createSpan({ text: "Filtrar por nota" });

  const ratingValue = ratingHead.createDiv({ cls: "roleta-group-value" });
  const ratingBody = rating.createDiv({ cls: "roleta-group-body" });
  const ratingRow = ratingBody.createDiv({ cls: "roleta-rating-row" });

  const makeRatingField = (label, value) => {
    const field = ratingRow.createDiv({ cls: "roleta-rating-field" });
    field.createEl("label", { text: label });
    return field.createEl("input", {
      type: "number",
      attr: {
        min: String(CFG.ratingMin), max: String(CFG.ratingMax),
        step: String(CFG.ratingStep), value: String(value), inputmode: "decimal"
      }
    });
  };

  const minInput = makeRatingField("Mínima", state.ratingMin);
  const maxInput = makeRatingField("Máxima", state.ratingMax);

  const normalizeRatingInput = (input, fallback, otherBound) => {
    const raw = input.value.trim();
    if (!raw) {
      input.value = String(fallback);
      return fallback;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      input.value = String(fallback);
      return fallback;
    }
    const stepped = Math.round(parsed / CFG.ratingStep) * CFG.ratingStep;
    const bounded = Math.min(CFG.ratingMax, Math.max(CFG.ratingMin, stepped));
    const consistent = input === minInput ? Math.min(bounded, otherBound) : Math.max(bounded, otherBound);
    input.value = String(consistent);
    return consistent;
  };

  function paintRating() {
    minInput.value = String(state.ratingMin);
    maxInput.value = String(state.ratingMax);

    ratingValue.textContent = state.ratingEnabled
      ? `${fmtRating(state.ratingMin)} – ${fmtRating(state.ratingMax)}`
      : "desativado";

    ratingValue.classList.toggle("is-off", !state.ratingEnabled);
    ratingBody.classList.toggle("is-off", !state.ratingEnabled);
  }

  const updateRatingBound = async (input, commit = false) => {
    if (input.value.trim() === "") {
      if (!commit) return;
      input.value = String(input === minInput ? state.ratingMin : state.ratingMax);
      return;
    }
    if (input === minInput) state.ratingMin = normalizeRatingInput(input, state.ratingMin, state.ratingMax);
    else state.ratingMax = normalizeRatingInput(input, state.ratingMax, state.ratingMin);
    saveState();
    paintRating();
    await refreshStats();
  };

  minInput.addEventListener("input", () => updateRatingBound(minInput));
  maxInput.addEventListener("input", () => updateRatingBound(maxInput));
  minInput.addEventListener("change", () => updateRatingBound(minInput, true));
  maxInput.addEventListener("change", () => updateRatingBound(maxInput, true));

  ratingCheck.addEventListener("change", async () => {
    state.ratingEnabled = ratingCheck.checked;
    saveState();
    paintRating();
    await refreshStats();
  });

  paintRating();

  // ---------------- TEMPO ----------------
  const time = acervoBox.createDiv();
  const timeHead = time.createDiv({ cls: "roleta-group-head" });

  const timeSwitch = timeHead.createEl("label", { cls: "roleta-switch" });
  const timeCheck = timeSwitch.createEl("input", { type: "checkbox" });

  timeCheck.checked = state.timeEnabled;
  timeSwitch.createSpan({ text: "Filtrar por tempo de catalogação" });

  const timeValueLabel = timeHead.createDiv({ cls: "roleta-group-value" });
  const timeBody = time.createDiv({ cls: "roleta-group-body" });
  const row = timeBody.createDiv({ cls: "roleta-time-row" });

  const modeSelect = row.createEl("select");

  for (const [value, label] of [["older", "Catalogados há mais de"], ["recent", "Catalogados nos últimos"]]) {
    const o = modeSelect.createEl("option", { text: label, value });

    if (state.timeMode === value) o.selected = true;
  }

  const numberInput = row.createEl("input", { type: "number" });

  numberInput.min = "1";
  numberInput.max = "999";
  numberInput.value = String(state.timeValue);

  const unitSelect = row.createEl("select");

  const buildUnits = () => {
    unitSelect.innerHTML = "";

    for (const unit of ["days", "weeks", "months", "years"]) {
      const o = unitSelect.createEl("option", {
        text: unitLabel(state.timeValue, unit),
        value: unit
      });

      if (state.timeUnit === unit) o.selected = true;
    }
  };

  buildUnits();

  const hint = timeBody.createDiv({ cls: "roleta-hint" });

  function paintTime() {
    timeValueLabel.textContent = state.timeEnabled ? describeTime().replace(/\.$/, "") : "desativado";
    timeValueLabel.classList.toggle("is-off", !state.timeEnabled);
    timeBody.classList.toggle("is-off", !state.timeEnabled);

    const missing = catalogEntries.filter(a => !a.cataloguedAt).length;

    hint.textContent = missing
      ? `${describeTime()} ${missing} nota${missing === 1 ? "" : "s"} sem cataloguedAt ficam de fora.`
      : describeTime();
  }

  const onTimeChange = async () => {
    saveState();
    paintTime();
    await refreshStats();
  };

  modeSelect.addEventListener("change", async () => {
    state.timeMode = modeSelect.value;
    await onTimeChange();
  });

  numberInput.addEventListener("input", async () => {
    const n = Math.max(1, Math.round(Number(numberInput.value) || 1));

    state.timeValue = n;
    buildUnits();
    await onTimeChange();
  });

  unitSelect.addEventListener("change", async () => {
    state.timeUnit = unitSelect.value;
    await onTimeChange();
  });

  timeCheck.addEventListener("change", async () => {
    state.timeEnabled = timeCheck.checked;
    await onTimeChange();
  });

  paintTime();

  // ---------------- AUDIÇÕES (V1.0) ----------------
  const scrobbles = acervoBox.createDiv({ cls: "roleta-filter-group" });
  const scrobblesHead = scrobbles.createDiv({ cls: "roleta-group-head" });
  const scrobblesSwitch = scrobblesHead.createEl("label", { cls: "roleta-switch" });
  const scrobblesCheck = scrobblesSwitch.createEl("input", { type: "checkbox" });
  scrobblesCheck.checked = state.scrobblesEnabled;
  scrobblesSwitch.createSpan({ text: "Filtrar por audições" });
  const scrobblesValueLabel = scrobblesHead.createDiv({ cls: "roleta-group-value" });
  const scrobblesBody = scrobbles.createDiv({ cls: "roleta-group-body" });
  const limits = scrobblesBody.createDiv({ cls: "roleta-scrob-grid" });
  const createLimit = (label, key) => {
    const field = limits.createDiv({ cls: "roleta-control" });
    field.createEl("label", { text: label });
    const input = field.createEl("input", { type: "number" });
    input.min = "0";
    input.step = "1";
    input.placeholder = "Sem limite";
    input.value = state[key] === null ? "" : String(state[key]);
    input.addEventListener("change", async () => {
      const raw = input.value.trim();
      state[key] = raw === "" ? null : Math.max(0, Math.round(Number(raw) || 0));
      input.value = state[key] === null ? "" : String(state[key]);
      saveState(); paintScrobbles(); await refreshStats();
    });
    return input;
  };
  createLimit("Mínimo", "scrobblesMin");
  createLimit("Máximo", "scrobblesMax");
  const scrobblesHint = scrobblesBody.createDiv({ cls: "roleta-hint" });
  function paintScrobbles() {
    const { scrobblesMin: min, scrobblesMax: max } = state;
    const invalid = min !== null && max !== null && min > max;
    scrobblesValueLabel.textContent = !state.scrobblesEnabled ? "desativado"
      : invalid ? "intervalo inválido"
      : min === null && max === null ? "qualquer quantidade"
      : min !== null && max !== null ? `${min}–${max}`
      : min !== null ? `a partir de ${min}` : `até ${max}`;
    scrobblesValueLabel.classList.toggle("is-off", !state.scrobblesEnabled);
    scrobblesBody.classList.toggle("is-off", !state.scrobblesEnabled);
    scrobblesHint.textContent = invalid
      ? "O mínimo não pode ser maior que o máximo."
      : "Limites inclusivos; deixe um campo vazio para não limitar. Notas sem scrobbles válidos ficam de fora.";
  }
  scrobblesCheck.addEventListener("change", async () => {
    state.scrobblesEnabled = scrobblesCheck.checked;
    saveState(); paintScrobbles(); await refreshStats();
  });
  paintScrobbles();
}

// ------------------------------------------------------------
// BOTÕES
// ------------------------------------------------------------

const buttons = controlsPanel.createDiv({ cls: "roleta-buttons" });

const drawButton = buttons.createEl("button", { text: "Sortear álbum" });
const reloadButton = buttons.createEl("button", { text: "Atualizar biblioteca" });

// ------------------------------------------------------------
// ESTATÍSTICAS / RESULTADO
// ------------------------------------------------------------

const stats = wrapper.createDiv({ cls: "roleta-stats" });

const resultPanel = wrapper.createDiv({ cls: "roleta-panel roleta-result-panel" });

const result = resultPanel.createDiv();
let resultMetadataStatus = "";

// O histórico pertence à sessão de sorteios.
let drawHistory = [];
let drawBusy = false;
const resultToolbar = resultPanel.createDiv({ cls: "roleta-session-toolbar" });
resultToolbar.createDiv({ cls: "roleta-session-toolbar-title", text: "Roleta Musical · Sorteio" });
const backButton = resultToolbar.createEl("button", { text: "⚙ Voltar às configurações" });
const sessionActions = resultPanel.createDiv({ cls: "roleta-session-actions" });
const againButton = sessionActions.createEl("button", { cls: "roleta-session-primary", text: "🎲 Roletar novamente" });
const skipButton = sessionActions.createEl("button", { text: "Pular animação" });
let skipAnimation = false;
skipButton.addEventListener("click", () => { skipAnimation = true; });
const resetButton = sessionActions.createEl("button", { text: "↺ Reiniciar sessão" });
const drawHistoryPanel = resultPanel.createEl("details", { cls: "roleta-session-history" });
const drawHistorySummary = drawHistoryPanel.createEl("summary", { text: "Histórico da sessão (0)" });
const drawHistoryList = drawHistoryPanel.createDiv({ cls: "roleta-session-history-list" });
resultPanel.insertBefore(resultToolbar, resultPanel.firstChild);
resultPanel.insertBefore(result, sessionActions);

function albumWorkKey(a) { return `${norm(a?.artists?.[0] || a?.artist || "")}::${norm(stripEdition(a?.name || ""))}`; }
function albumIds(a) { return [...new Set([a?.id, ...(a?.ids || [])].filter(Boolean))]; }
function sameAlbum(a, b) {
  return albumIds(a).some(id => albumIds(b).includes(id)) || albumWorkKey(a) === albumWorkKey(b);
}
function setScreen(screen) {
  wrapper.classList.toggle("roleta-session-play", screen === "play");
  wrapper.classList.toggle("roleta-session-config", screen !== "play");
  resultToolbar.style.display = screen === "play" ? "" : "none";
  sessionActions.style.display = screen === "play" ? "" : "none";
  drawHistoryPanel.style.display = screen === "play" ? "" : "none";
  skipButton.style.display = "none";
}
function renderHistory() {
  drawHistorySummary.textContent = `Histórico da sessão (${drawHistory.length})`;
  drawHistoryList.innerHTML = "";
  for (let i = drawHistory.length - 1; i >= 0; i--) {
    const album = drawHistory[i];
    const item = drawHistoryList.createDiv({ cls: "roleta-session-history-item" });
    item.createSpan({ text: `${album.name} — ${album.artist}` });
    const view = item.createEl("button", { text: "Rever" });
    view.addEventListener("click", () => {
      if (drawBusy) return;
      renderResult(album);
    });
  }
}
function recordDraw(album) {
  if (!drawHistory.some(a => sameAlbum(a, album))) drawHistory.push(album);
  renderHistory();
}
function pickAlbum(candidates) {
  const drawnIds = new Set(drawHistory.flatMap(albumIds));
  const drawnWorks = new Set(drawHistory.map(albumWorkKey));
  const unseen = candidates.filter(album =>
    !drawnWorks.has(albumWorkKey(album)) && !albumIds(album).some(id => drawnIds.has(id))
  );
  const pool = unseen.length ? unseen : candidates;
  if (!pool.length) return null;
  return state.drawMode === "surprise" ? pickSurprise(pool) : pool[Math.floor(Math.random() * pool.length)];
}

backButton.addEventListener("click", () => { if (!drawBusy) setScreen("config"); });
againButton.addEventListener("click", () => { if (!drawBusy) { prepareSpinAudio(); drawAlbum(); } });
resetButton.addEventListener("click", () => {
  if (drawBusy) return;
  drawHistory = [];
  renderHistory();
  result.innerHTML = "";
  result.createDiv({ cls: "roleta-result-empty", text: "Sessão reiniciada. Clique em Roletar novamente para começar." });
});
setScreen("config");


function paintSourceLine() {
  sourceLine.textContent = catalogMode()
    ? "Origem: notas do acervo. Funciona mesmo sem Spotify."
    : state.catalog === "uncatalogued"
      ? "Origem: álbuns não catalogados da biblioteca Spotify."
      : "Origem: biblioteca Spotify, incluindo os álbuns já catalogados.";
}

async function refreshStats() {
  const candidates = applyFilters();

  stats.innerHTML = "";

  const add = (value, label) => {
    const el = stats.createDiv({ cls: "roleta-stat" });

    el.innerHTML = `<div class="roleta-stat-value">${esc(value)}</div><div class="roleta-stat-label">${esc(label)}</div>`;
  };

  add(catalogEntries.length, "álbuns no acervo");
  if (spotifyLoaded) add(spotifyLibrary.length, "álbuns no Spotify");
  add(candidates.length, "candidatos elegíveis");
}


// ------------------------------------------------------------
// SELECT DE ARTISTAS
// ------------------------------------------------------------

function rebuildArtistSelect() {
  const current = state.artist;

  const artists = [...new Set(currentPool().flatMap(a => a.artists).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));

  if (current !== "all" && !artists.includes(current)) artists.unshift(current);
  artistSelect.parentElement?.remove();

  artistSelect = createSelect(
    "Artista",
    [
      { label: "Todos os artistas", value: "all" },
      ...artists.map(artist => ({ label: artist, value: artist }))
    ],
    current,
    async value => {
      state.artist = value;
      saveState();
      await refreshStats();
    }
  );

}


// ------------------------------------------------------------
// RESULTADO
// ------------------------------------------------------------

function tag(parent, text) {
  parent.createDiv({ cls: "roleta-tag", text });
}

function allowedCover(url) {
  if (!url) return false;
  if (CFG.spotifyEnabled) return true;
  try {
    const {hostname} = new URL(url);
    return !/(?:^|\.)(?:spotify\.com|scdn\.co|spotifycdn\.com)$/i.test(hostname);
  } catch (_) {
    return true;
  }
}

function renderResult(album) {
  result.innerHTML = "";

  if (!album) {
    result.createDiv({
      cls: "roleta-result-empty",
      text: "Nenhum álbum encontrado com os filtros atuais."
    });

    if (resultMetadataStatus) result.createDiv({ cls: "roleta-hint", text: resultMetadataStatus });
    return;
  }

  const card = result.createDiv({ cls: "roleta-result-card" });
  if (resultMetadataStatus) result.createDiv({ cls: "roleta-hint", text: resultMetadataStatus });

  const cover = card.createDiv({ cls: "roleta-cover" });

  // A capa da nota pode apontar para um recurso local lento ou indisponível.
  // Tenta a imagem do Spotify já carregada antes de exibir o placeholder.
  const fallbackImage = spotifyLibrary.find(a => sameAlbum(a, album))?.image || "";
  const imageCandidates = [...new Set([album.image, fallbackImage].filter(allowedCover))];
  function showCoverCandidate(index) {
    cover.innerHTML = "";
    if (index >= imageCandidates.length) { cover.textContent = "💿"; return; }
    const img = document.createElement("img");
    img.alt = `Capa de ${album.name}`;
    img.decoding = "async";
    let settled = false;
    const timeout = setTimeout(() => fail(), 12000);
    function fail() {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      img.remove();
      if (cover.isConnected) showCoverCandidate(index + 1);
    }
    img.onload = () => { settled = true; clearTimeout(timeout); };
    img.onerror = fail;
    cover.appendChild(img);
    img.src = imageCandidates[index];
  }
  showCoverCandidate(0);

  const body = card.createDiv({ cls: "roleta-result-body" });

  body.createDiv({ cls: "roleta-result-eyebrow", text: "Álbum sorteado" });
  body.createDiv({ cls: "roleta-result-title", text: album.name });
  body.createDiv({ cls: "roleta-result-artist", text: album.artist });

  const meta = body.createDiv({ cls: "roleta-result-meta" });

  const durationLabel = album.durationMs > 0 ? formatDuration(album.durationMs) : {
    pending: "Duração ainda não consultada",
    error: "Falha ao consultar duração",
    none: "Duração indisponível"
  }[album.durationStatus];
  tag(meta, `⏱️ ${durationLabel || "Duração indisponível"}`);

  if (album.durationSource === "spotify") tag(meta, "Duração · Spotify");
  if (album.durationSource === "musicbrainz") tag(meta, "Duração · MusicBrainz");
  if (album.durationStatus === "cached") tag(meta, "Em cache");

  tag(meta, album.catalogued ? "📚 Catalogado" : "📭 Não catalogado");

  if (album.albumType) tag(meta, `💿 ${album.albumType}`);

  if (Number(album.rating) > 0) tag(meta, `⭐ ${fmtRating(Number(album.rating))}`);

  // V0.42 — com o filtro de scrobbles ligado, mostra a contagem da nota
  if (scrobblesActive() && validScrobbles(album.scrobbles) !== null) {
    tag(meta, `🎧 ${album.scrobbles} scrobble${album.scrobbles === 1 ? "" : "s"}`);
  }

  if (album.cataloguedAt) {
    tag(meta, `🗓️ catalogado ${relativeTime(album.cataloguedAt)} (${formatDate(album.cataloguedAt)})`);
  }

  const actions = body.createDiv({ cls: "roleta-result-buttons" });

  if (CFG.spotifyEnabled) {
    // Spotify: link direto quando conhecido; senão busca pontual ao clicar
    const spotifyButton = actions.createEl("button", {
      text: album.spotifyUrl ? "🎧 Abrir no Spotify" : "🔎 Procurar no Spotify"
    });

    spotifyButton.addEventListener("click", async () => {
      spotifyButton.disabled = true;

      try {
        const url = await findSpotifyLink(album);

        if (album.spotifyUrl) spotifyButton.textContent = "🎧 Abrir no Spotify";

        openURL(url);
      } finally {
        spotifyButton.disabled = false;
      }
    });
  }

  if (album.catalogued && album.catalogPath) {
    const noteButton = actions.createEl("button", { text: "📖 Abrir nota" });

    noteButton.addEventListener("click", () => openNote(album.catalogPath));
  }
}


// V1.1 — som sintetizado, sem arquivos externos.
let spinAudioContext = null;
function prepareSpinAudio() {
  if (state.soundMode === "off" || state.soundVolume <= 0) return;
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    if (!spinAudioContext || spinAudioContext.state === "closed") spinAudioContext = new AudioCtor();
    if (spinAudioContext.state === "suspended") spinAudioContext.resume().catch(() => {});
  } catch (e) { console.warn("[Roleta V1.4.0] Áudio indisponível", e); }
}
function spinTone(freq, duration, delay = 0, type = "sine", intensity = 1) {
  if (state.soundMode === "off" || state.soundVolume <= 0 || !wrapper.isConnected) return;
  const ctx = spinAudioContext;
  if (!ctx || ctx.state !== "running") return;
  try {
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, state.soundVolume / 100 * 0.13 * intensity), at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(at); osc.stop(at + duration + 0.015);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  } catch (e) { console.warn("[Roleta V1.4.0] Falha no som", e); }
}
function playSpinTick(i) {
  if (state.soundMode === "full") {
    spinTone(i % 2 ? 530 : 650, 0.048, 0, "triangle", 0.8);
    spinTone(130, 0.045, 0, "sine", 0.25);
  } else if (state.soundMode === "ticks") {
    spinTone(i % 2 ? 740 : 820, 0.035, 0, "sine", 0.55);
  }
}
function playSpinReveal() {
  if (state.soundMode === "full") {
    spinTone(523.25, 0.17, 0, "triangle", 0.7);
    spinTone(659.25, 0.20, 0.11, "triangle", 0.7);
    spinTone(783.99, 0.35, 0.23, "sine", 0.9);
  } else if (state.soundMode === "ticks") {
    spinTone(659.25, 0.13, 0, "sine", 0.65);
    spinTone(880, 0.23, 0.12, "sine", 0.65);
  }
}

// V1.1 — animação visual. O vencedor é definido antes da animação;
// os álbuns intermediários não influenciam as probabilidades do sorteio.
style.textContent += `
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-spin-stage {display:flex;gap:17px;align-items:center;min-height:150px;padding:12px;border:1px solid var(--nt-line);border-radius:6px;background:var(--nt-bg);overflow:hidden}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-spin-stage .roleta-cover {transition:transform .13s ease,opacity .13s ease;box-shadow:0 0 0 2px var(--nt-accent-bg)}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-spin-stage .roleta-result-title {font-size:19px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-spin-progress {height:3px;background:var(--nt-line);border-radius:3px;overflow:hidden;margin-top:12px}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-spin-progress>div {height:100%;background:var(--nt-accent);transition:width .14s linear}
:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-spin-label {font-size:10px;text-transform:uppercase;letter-spacing:.12em;color:var(--nt-accent);font-weight:750}
@media(max-width:600px){:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-spin-stage {flex-direction:column;align-items:flex-start}:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-spin-stage .roleta-cover {width:120px;height:120px;flex-basis:120px}}
@container(max-width:600px){:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-spin-stage {flex-direction:column;align-items:flex-start}:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-spin-stage .roleta-cover {width:120px;height:120px;flex-basis:120px}}
@media(prefers-reduced-motion:reduce){:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-spin-stage .roleta-cover,:where(.ntn-experiment-roulette.ntn-visual-beta) .roleta-spin-progress>div {transition:none!important}}

.ntn-experiment-roulette.ntn-visual-beta {container-type:inline-size;}
@container (max-width:650px) {
 .ntn-experiment-roulette.ntn-visual-beta button {min-height:44px!important;}
 .ntn-experiment-roulette.ntn-visual-beta :is(input:not([type=checkbox]):not([type=radio]):not([type=range]),select) {min-height:42px;}
}

 .ntn-experiment-roulette.ntn-visual-beta {background:linear-gradient(145deg, var(--ntn-ui-wash,var(--ntn-ui-surface)) 0%, var(--ntn-ui-bg) 55%);}
 .ntn-experiment-roulette.ntn-visual-beta .roleta-hero {border-bottom:0;padding:0 0 var(--ntn-ui-space-2);}
 .ntn-experiment-roulette.ntn-visual-beta :is(.roleta-hero-title,.roleta-result-title) {font-family:Georgia, "Times New Roman", serif;font-weight:700;line-height:1.13;}
 .ntn-experiment-roulette.ntn-visual-beta .roleta-controls-panel {background:transparent;border-width:0;padding:0;}
 .ntn-experiment-roulette.ntn-visual-beta .roleta-result-card {border-radius:var(--ntn-ui-radius);}
 .ntn-experiment-roulette.ntn-visual-beta .roleta-section-title {margin-bottom:var(--ntn-ui-space-3);}
 .ntn-experiment-roulette.ntn-visual-beta .roleta-stats {gap:var(--ntn-ui-space-2);}
 .ntn-experiment-roulette.ntn-visual-beta .roleta-result-buttons {gap:var(--ntn-ui-space-2);}
 .ntn-experiment-roulette.ntn-visual-beta .roleta-session-history {border:0;border-top:1px solid var(--ntn-ui-border);border-radius:0;background:none;padding:var(--ntn-ui-space-3) 0 0;}
 .ntn-experiment-roulette.ntn-visual-beta .roleta-session-history-item {background:var(--ntn-ui-surface);}
 @container (max-width:650px) {
  .ntn-experiment-roulette.ntn-visual-beta.roleta-session-play .roleta-result-card {flex-direction:column;align-items:stretch;}
  .ntn-experiment-roulette.ntn-visual-beta.roleta-session-play .roleta-cover {width:min(75cqw,280px);height:auto;aspect-ratio:1;flex:0 0 auto;}
 }
 `;

function renderSpinFrame(album, progress) {
  result.innerHTML = "";
  const stage = result.createDiv({ cls: "roleta-spin-stage" });
  const cover = stage.createDiv({ cls: "roleta-cover" });
  if (allowedCover(album?.image)) {
    const img = cover.createEl("img");
    img.src = album.image;
    img.alt = "";
    img.onerror = () => { img.remove(); cover.textContent = "💿"; };
  } else cover.textContent = "💿";
  const body = stage.createDiv({ cls: "roleta-result-body" });
  body.createDiv({ cls: "roleta-spin-label", text: "Sorteando álbum…" });
  body.createDiv({ cls: "roleta-result-title", text: album?.name || "—" });
  body.createDiv({ cls: "roleta-result-artist", text: album?.artist || "" });
  const bar = result.createDiv({ cls: "roleta-spin-progress" });
  const fill = bar.createDiv();
  fill.style.width = `${Math.round(progress * 100)}%`;
}

async function animateDraw(candidates) {
  if (!state.animationEnabled || candidates.length < 2 ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
  skipAnimation = false;
  skipButton.style.display = "";
  try {
    const steps = 24;
    let previous = null;
    for (let i = 0; i < steps; i++) {
      if (skipAnimation || !wrapper.isConnected) break;
      // A sequência é apenas visual; evita repetir a mesma capa consecutivamente.
      let preview = candidates[Math.floor(Math.random() * candidates.length)];
      if (candidates.length > 1 && preview === previous) {
        preview = candidates[(candidates.indexOf(preview) + 1) % candidates.length];
      }
      previous = preview;
      renderSpinFrame(preview, (i + 1) / steps);
      playSpinTick(i);
      // Desaceleração progressiva, cerca de 3,3 segundos no total.
      const t = i / (steps - 1);
      await new Promise(resolve => setTimeout(resolve, 40 + Math.round(225 * t * t)));
    }
  } finally {
    skipButton.style.display = "none";
  }
}

// Surpresa favorece artistas menos frequentes entre os candidatos elegíveis.
function pickSurprise(candidates) {
  if (candidates.length < 2) return candidates[0];
  const artists = new Map();
  const names = a => [...new Set((a.artists || [a.artist]).map(norm).filter(Boolean))];
  for (const album of candidates) {
    for (const a of names(album)) artists.set(a, (artists.get(a) || 0) + 1);
  }
  const weights = candidates.map(album => {
    const keys = names(album);
    const rarity = keys.length
      ? keys.reduce((sum, key) => sum + 1 / Math.sqrt(artists.get(key)), 0) / keys.length
      : 0.5;
    return 1 + 2 * rarity;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let draw = Math.random() * total;
  for (let i = 0; i < candidates.length; i++) {
    draw -= weights[i];
    if (draw < 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

// ------------------------------------------------------------
// SORTEIO
// ------------------------------------------------------------

async function drawAlbum() {
  if (drawBusy || libraryBusy || (!catalogMode() && !spotifyLoaded)) return;
  drawBusy = true;
  setScreen("play");
  againButton.disabled = true;
  backButton.disabled = true;
  resetButton.disabled = true;
  drawButton.disabled = true;
  reloadButton.disabled = true;

  try {
    result.innerHTML = "";
    resultMetadataStatus = "";

    if (hasDurationRestriction()) {
      // só calcula duração dos álbuns que já passaram nos outros filtros
      const pending = applyFilters({ skipDuration: true }).filter(a => !(a.durationMs > 0));

      if (pending.length) {
        const progress = result.createDiv({ cls: "roleta-loading", attr: { role: "status" } });
        progress.textContent = `Calculando durações (0/${pending.length})…`;
        await enrichDurations(pending, done => {
          if (progress.isConnected) progress.textContent = `Calculando durações (${done}/${pending.length})…`;
        });
        const unknown = pending.filter(album => !(album.durationMs > 0));
        const errors = unknown.filter(album => album.durationStatus === "error").length;
        if (unknown.length) {
          resultMetadataStatus = `Duração indisponível para ${unknown.length} ${unknown.length === 1 ? "álbum" : "álbuns"}` +
            (errors ? ` · ${errors} com falha de consulta.` : ".");
        }
        await refreshStats();
      }
    }

    const candidates = applyFilters();

    if (!candidates.length) {
      renderResult(null);
      return;
    }

    const winner = pickAlbum(candidates);
    await animateDraw(candidates);
    if (wrapper.isConnected) {
      renderResult(winner);
      recordDraw(winner);
      playSpinReveal();
    }
  } catch (error) {
    console.error("[Roleta V1.4.0]", error);

    result.innerHTML = "";

    result.createDiv({ cls: "roleta-error", text: `Erro: ${error?.message || error}` });
  } finally {
    drawBusy = false;
    againButton.disabled = false;
    backButton.disabled = false;
    resetButton.disabled = false;
    drawButton.disabled = false;
    reloadButton.disabled = false;
  }
}


// ------------------------------------------------------------
// TROCA DO FILTRO "CATÁLOGO"
// ------------------------------------------------------------

let libraryBusy = false;
let libraryError = "";

function paintLibraryStatus() {
  if (libraryBusy) sourceLine.textContent = "Carregando biblioteca Spotify…";
  else if (libraryError && !catalogMode()) sourceLine.textContent = libraryError;
  else paintSourceLine();
  drawButton.disabled = libraryBusy || (!catalogMode() && !spotifyLoaded);
  reloadButton.disabled = libraryBusy;
}

async function refreshLibrary(force) {
  libraryError = "";
  if (!catalogMode() && (force || !spotifyLoaded)) {
    libraryBusy = true;
    catalogSelect.disabled = true;
    paintLibraryStatus();
    try {
      await ensureSpotifyLibrary(force);
    } catch (error) {
      spotifyLoaded = false;
      spotifyLibrary = [];
      libraryError = `${error?.message || error} Selecione “Catalogado” para sortear pelo acervo.`;
    } finally {
      catalogSelect.disabled = false;
      libraryBusy = false;
    }
  }
  linkCatalogWithSpotify();
  paintLibraryStatus();
  rebuildArtistSelect();
  await refreshStats();
}

async function onCatalogChange(value) {
  state.catalog = value;
  saveState();
  renderAcervoFilters();
  await refreshLibrary(false);
}

async function initialize() {
  loadCatalog();
  renderAcervoFilters();
  await refreshLibrary(true);
}

// ------------------------------------------------------------
// EVENTOS E INÍCIO
// ------------------------------------------------------------

drawButton.addEventListener("click", () => {
  prepareSpinAudio();
  drawAlbum();
});
reloadButton.addEventListener("click", async () => {
  drawHistory = [];
  renderHistory(); setScreen("config");
  await initialize();
});

await initialize();
```
