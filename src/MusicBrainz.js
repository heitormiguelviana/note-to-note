/* Note to Note shared MusicBrainz service. Loaded by DataviewJS modules. */
globalThis.NoteToNoteMusicBrainz = (() => {
  const API = "https://musicbrainz.org/ws/2/";
  const CAA = "https://coverartarchive.org/";
  const UA = "NoteToNote/1.0 (Obsidian DataviewJS; https://github.com/heitormiguelviana/note-to-note)";
  const CACHE_KEY = "ntn-musicbrainz-cache-v1";
  const RATE_KEY = "ntn-musicbrainz-last-request-v1";
  const CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
  const NO_COVER_TTL = 15 * 60 * 1000;
  const memory = new Map();
  let pending = Promise.resolve();

  function text(value) {
    if (value == null) return "";
    if (typeof value === "string") return value.trim();
    if (typeof value === "number") return String(value);
    if (typeof value === "object") return String(value.name || value["#text"] || value.title || "").trim();
    return "";
  }
  function norm(value) {
    return text(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/&/g, "and").replace(/['"`´’]/g, "").replace(/[()[\]{}]/g, " ")
      .replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
  }
  function artists(entity) {
    const credits = entity?.['artist-credit'] || entity?.artistCredit || [];
    return credits.flatMap(x => x && typeof x === "object" ? [text(x.name || x.artist?.name)] : [text(x)]).filter(Boolean);
  }
  function creditNames(value) {
    if (Array.isArray(value)) return value.map(text).filter(Boolean);
    return text(value).split(/\s*,\s*|\s*;\s*|\s+(?:feat\.?|ft\.?|featuring|with)\s+/i).map(text).filter(Boolean);
  }
  function cacheRead(key) {
    const cached = memory.get(key);
    if (cached?.expires > Date.now()) return cached.value;
    memory.delete(key);
    try {
      const all = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
      const item = all[key];
      if (item && item.expires > Date.now()) { memory.set(key, item); return item.value; }
    } catch (_) {}
    return null;
  }
  function cacheWrite(key, value, ttl = CACHE_TTL) {
    const item = {expires: Date.now() + ttl, value};
    memory.set(key, item);
    if (memory.size > 300) memory.delete(memory.keys().next().value);
    try {
      const all = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
      for (const [k, v] of Object.entries(all)) if (!v || v.expires <= Date.now()) delete all[k];
      all[key] = item;
      const keys = Object.keys(all);
      for (const stale of keys.slice(0, Math.max(0, keys.length - 300))) delete all[stale];
      localStorage.setItem(CACHE_KEY, JSON.stringify(all));
    } catch (_) { /* A cache write must never break the consuming module. */ }
  }
  function throttled(task) {
    const run = pending.then(async () => {
      let last = 0;
      try { last = Number(localStorage.getItem(RATE_KEY)) || 0; } catch (_) {}
      const wait = 1000 - (Date.now() - last);
      if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
      try { localStorage.setItem(RATE_KEY, String(Date.now())); } catch (_) {}
      return task();
    });
    pending = run.catch(() => {});
    return run;
  }
  async function requestData(url, {cache = true, validate = value => !!value} = {}) {
    const key = url;
    if (cache) { const saved = cacheRead(key); if (saved) return saved; }
    const http = typeof requestUrl === "function" ? requestUrl : globalThis.window?.requestUrl;
    if (typeof http !== "function") throw new Error("requestUrl do Obsidian indisponível.");
    const data = await throttled(async () => {
      const response = await http({url, method: "GET", headers: {"User-Agent": UA, Accept: "application/json"}, throw: false});
      const status = Number(response.status || 200);
      if (status < 200 || status >= 300) throw new Error(`MusicBrainz/Cover Art Archive HTTP ${status}`);
      let json;
      try { json = response.json || JSON.parse(response.text); }
      catch (_) { throw new Error("Resposta JSON inválida do MusicBrainz/Cover Art Archive."); }
      if (!validate(json)) throw new Error("Resposta incompleta ou inválida do MusicBrainz/Cover Art Archive.");
      return json;
    });
    if (cache) cacheWrite(key, data);
    return data;
  }
  const inFlight = new Map();
  function request(url, options) {
    if (inFlight.has(url)) return inFlight.get(url);
    const task = requestData(url, options).finally(() => inFlight.delete(url));
    inFlight.set(url, task);
    return task;
  }
  function fieldTerm(field, value) { return `${field}:"${String(value).replace(/["\\]/g, "\\$&")}"`; }
  function queryUrl(entity, terms, limit = 10) {
    const url = new URL(API + entity);
    url.searchParams.set("query", terms);
    url.searchParams.set("fmt", "json");
    url.searchParams.set("limit", String(limit));
    return url.toString();
  }
  async function search(entity, terms, limit, key) {
    const url = queryUrl(entity, terms, limit);
    const data = await request(url, {validate: value => Array.isArray(value[key])});
    return data[key];
  }
  const searchArtists = (name, limit = 10) => search("artist", fieldTerm("artist", name), limit, "artists");
  const searchReleases = (title, artist = "", limit = 10) => search("release", `${fieldTerm("release", title)}${creditNames(artist)[0] ? ` AND ${fieldTerm("artist", creditNames(artist)[0])}` : ""}`, limit, "releases");
  const searchReleaseGroups = (title, artist = "", limit = 10) => search("release-group", `${fieldTerm("releasegroup", title)}${creditNames(artist)[0] ? ` AND ${fieldTerm("artist", creditNames(artist)[0])}` : ""}`, limit, "release-groups");
  const searchRecordings = (title, artist = "", limit = 10) => search("recording", `${fieldTerm("recording", title)}${artist ? ` AND ${fieldTerm("artist", artist)}` : ""}`, limit, "recordings");
  async function lookup(type, mbid, inc = "") {
    if (!/^[\da-f-]{36}$/i.test(text(mbid))) throw new Error("MBID inválido.");
    const url = new URL(`${API}${encodeURIComponent(type)}/${encodeURIComponent(mbid)}`);
    url.searchParams.set("fmt", "json");
    if (inc) url.searchParams.set("inc", inc);
    return request(url.toString(), {validate: value => text(value.id).toLowerCase() === text(mbid).toLowerCase()});
  }
  const lookupArtist = id => lookup("artist", id, "aliases+artist-rels+recording-rels+release-rels+release-group-rels+url-rels+genres+tags");
  const lookupRelease = id => lookup("release", id, "artists+artist-credits+release-groups+recordings+genres+tags");
  const lookupReleaseGroup = id => lookup("release-group", id, "artists+artist-credits+releases+genres+tags");
  const lookupRecording = id => lookup("recording", id, "artists+artist-credits+releases+release-groups+genres+tags");
  function identifyAlbum(entity) {
    const isGroup = !!entity && !entity['release-group'] && (!!entity['primary-type'] || !!entity['first-release-date']);
    const release = isGroup ? null : (entity?.['release'] || entity);
    const group = entity?.['release-group'] || release?.['release-group'] || (isGroup ? entity : null);
    return {
      releaseMbid: text(release?.id),
      releaseGroupMbid: text(group?.id),
      coverArtReleaseMbid: text(release?.id),
      title: text(release?.title || group?.title),
      artists: artists(release).length ? artists(release) : artists(group),
      confirmed: !!(release?.id || group?.id)
    };
  }
  function matchRelease(candidates, title, credit) {
    const targetTitle = norm(title), targetArtists = creditNames(credit).map(norm).filter(Boolean);
    const scored = candidates.map(item => {
      const exactTitle = norm(item.title) === targetTitle;
      const itemArtists = artists(item).map(norm);
      const artistOverlap = targetArtists[0] && targetArtists[0] === itemArtists[0];
      const score = (exactTitle ? 2 : 0) + (artistOverlap ? 1 : 0);
      return {entity: item, score, match: score === 3 ? "confirmed" : score === 2 ? "probable" : "ambiguous"};
    }).sort((a,b) => b.score-a.score);
    if (!scored.length) return {match:"ambiguous", entity:null, candidates:[]};
    const tied = scored.filter(x => x.score === scored[0].score);
    if (tied.length > 1) return {match:"ambiguous", entity:null, candidates:scored};
    return {match:scored[0].match, entity:scored[0].entity, candidates:scored};
  }
  async function resolveRelease({releaseMbid, releaseGroupMbid, title, artists: credit = []}) {
    if (releaseMbid) return {match:"confirmed", entity:await lookupRelease(releaseMbid), ...{source:"release-mbid"}};
    if (releaseGroupMbid) return {match:"confirmed", entity:await lookupReleaseGroup(releaseGroupMbid), source:"release-group-mbid"};
    const candidates = await searchReleases(title, credit, 10);
    const releases = matchRelease(candidates, title, credit);
    if (releases.match === "confirmed") return {...releases, source:"release-search"};
    const groups = await searchReleaseGroups(title, credit, 10);
    return {...matchRelease(groups, title, credit), source:"release-group-search"};
  }
  async function resolveListen({recordingMbid, releaseMbid, releaseGroupMbid, track, artist, album}) {
    let recording = null;
    if (!releaseMbid && !releaseGroupMbid && recordingMbid) {
      try {
        recording = await lookupRecording(recordingMbid);
      } catch (error) {
        if (!album) throw error;
      }
    } else if (!releaseMbid && !releaseGroupMbid && !album && track && artist) {
      const candidates = await searchRecordings(track, artist, 8);
      const result = matchRelease(candidates, track, artist);
      if (result.match === "confirmed") recording = result.entity;
    }
    let release = releaseMbid || releaseGroupMbid
      ? await resolveRelease({releaseMbid, releaseGroupMbid})
      : null;
    if (!release && recording) {
      const available = recording.releases || [];
      const exact = album ? available.filter(item => norm(item.title) === norm(album)) : [];
      const choices = album ? exact : available;
      if (choices.length === 1) {
        const first = choices[0];
        const group = first?.['release-group'];
        if (first?.id) release = {match:"confirmed", entity:await lookupRelease(first.id), source:"recording-release"};
        else if (group?.id) release = {match:"confirmed", entity:await lookupReleaseGroup(group.id), source:"recording-release-group"};
      }
    }
    if (!release && album) release = await resolveRelease({title:album, artists:artist});
    return {recording, release, album:release?.entity ? identifyAlbum(release.entity) : null};
  }
  async function coverArt(mbid, kind = "release") {
    const unavailable = {available:false, front:null, images:[]};
    if (!mbid) return unavailable;
    if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(text(mbid))) {
      throw new Error(`MBID de ${kind === "release-group" ? "grupo de lançamento" : "lançamento"} inválido para consulta ao Cover Art Archive.`);
    }
    const entity = kind === "release-group" ? "release-group" : "release";
    const url = CAA + entity + "/" + encodeURIComponent(mbid);
    const cached = cacheRead(url);
    if (cached) return cached;
    try {
      const data = await request(url, {cache:false, validate:value => Array.isArray(value.images)});
      const images = data.images.map(image => ({
        front:image.front === true,
        approved:image.approved !== false,
        image:image.image || "",
        thumbnails:image.thumbnails || {}
      }));
      const front = images.find(image => image.front && image.approved) || null;
      const result = {available:!!front, front, images};
      cacheWrite(url, result, front ? CACHE_TTL : NO_COVER_TTL);
      return result;
    } catch (error) {
      if (!/HTTP 404/.test(error.message)) throw error;
      cacheWrite(url, unavailable, NO_COVER_TTL);
      return unavailable;
    }
  }
  return {version:"1.3.0", searchArtists, searchReleases, searchReleaseGroups, searchRecordings,
    lookupArtist, lookupRelease, lookupReleaseGroup, lookupRecording, identifyAlbum, matchRelease,
    resolveRelease, resolveListen, coverArt, normalizeName:norm, artistCredits:artists};
})();
