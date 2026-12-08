const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync('src/Configuracoes.md','utf8');
const defaults=src.match(/const defaults = \{([\s\S]*?)\n\};/)[1];
assert.match(defaults,/listenbrainz:/);
assert.doesNotMatch(defaults,/lastfm:/);
// Exercise the same defaults-plus-legacy merge used by the Dataview note.
const merge=new Function('defaults','old',`let cfg=structuredClone(defaults); if(old){cfg={...defaults,...old,paths:{...defaults.paths,...old.paths},listenbrainz:{...defaults.listenbrainz,...old.listenbrainz},integrations:{...defaults.integrations,...old.integrations},preferences:{...defaults.preferences,...old.preferences}};} return cfg;`);
const base={schemaVersion:1,paths:{musicRoot:'Musicas',central:'Musicas/Central',feedback:'Musicas/Central/Feedback.md'},listenbrainz:{enabled:true,username:'heitordasbatatas',token:''},integrations:{spotifyEnabled:true,mediaDbEnabled:true},preferences:{language:'pt-BR'}};
const old={...base,lastfm:{username:'legacy-user',apiKey:'legacy-key'},custom:'keep'};
const loadedOld=merge(base,old);assert.deepEqual(loadedOld.lastfm,old.lastfm);assert.equal(loadedOld.custom,'keep');assert.deepEqual(merge(base,loadedOld).lastfm,old.lastfm);
const loadedNew=merge(base,{schemaVersion:1});assert.equal('lastfm' in loadedNew,false);assert.deepEqual(loadedNew.listenbrainz,base.listenbrainz);
assert.match(src,/listenbrainz:\{\.\.\.cfg\.listenbrainz/);assert.doesNotMatch(src,/lfUser|lfKey|Testar Last\.fm|API Key Last\.fm/);
console.log('listenbrainz migration scenarios: ok');
