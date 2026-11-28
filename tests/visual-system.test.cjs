const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const crypto=require('node:crypto');const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const names=['Central','Roleta','Configuracoes','Diario.Musical','Monitor','Relatorio'];
const activeBetas=new Set(['Roleta','Diario.Musical']);
const betaMarker=/\n\/\* NTN VISUAL BETA — START \*\/[\s\S]*?\/\* NTN VISUAL BETA — END \*\/\n/;
function normalize(s){return s.replace('// NOTE TO NOTE — BETA VISUAL 1 (base oficial preservada)\n','').replace(betaMarker,'').replace(/ ntn-visual-beta/g,'').replace(', "ntn-visual-beta"','').replace(/ root.addClass\("ntn-visual-beta"\);/g,'').replaceAll('roleta-v04-visual-beta-style','roleta-v04-style').replaceAll('musical-config-v25-visual-beta-style','musical-config-v25-style');}
function compile(source){new AsyncFunction('dv','app',source.replace(/^```dataviewjs\s*/,'').replace(/\s*```\s*$/,''));}
for(const name of names)test(name+': módulo oficial e beta ativa compilam e mantêm o escopo visual',()=>{
 const official=fs.readFileSync('src/'+name+'.md','utf8');compile(official);
 const betaPath='betas/'+name+'-Beta.md';
 if(!activeBetas.has(name)){assert.ok(!fs.existsSync(betaPath),'beta redundante removida: '+betaPath);return;}
 const baseline=fs.readFileSync('betas/backups/pre-release-v1.3.0/'+name+'.md','utf8'),beta=fs.readFileSync(betaPath,'utf8');compile(beta);
 const css=beta.match(betaMarker)?.[0];assert.ok(css);assert.ok(css.includes('prefers-reduced-motion'));assert.ok(css.includes('focus-visible'));assert.ok(css.includes('max-width:650px'));
 assert.ok(!/(^|\n)\s*(body|html|button|input|\*)\s*[{,]/m.test(css));assert.equal((css.match(/{/g)||[]).length,(css.match(/}/g)||[]).length);
 if(name==='Roleta'){
  assert.match(beta,/type: "number"[\s\S]*step: String\(CFG\.ratingStep\)/);assert.doesNotMatch(beta,/type:\s*["']range["']|roleta-range(?:-track|-fill|-scale)?/);
  for(const fn of ['loadState','saveState','applyFilters','matchesRatingFilter']){const body=s=>{const start=s.indexOf('function '+fn+'(');assert.ok(start>=0,fn);const end=s.indexOf('\n}',start);return s.slice(start,end+2);};assert.equal(body(beta),body(baseline),fn+' preservada');}
 }else{
  assert.match(beta,/Catalogado recentemente/);assert.match(beta,/Mais bem avaliados/);assert.match(beta,/listModeButton/);assert.match(beta,/gridModeButton/);
 }
});
test('backups imutáveis, catálogo de betas ativas e manifesto de destinos',()=>{
 const records=JSON.parse(fs.readFileSync('betas/backups/pre-padronizacao/index.json'));
 for(const r of records){assert.equal(crypto.createHash('sha256').update(fs.readFileSync(r.backup)).digest('hex'),r.sha256);if(r.source.startsWith('src/')&&!['src/Central.md','src/Roleta.md'].includes(r.source))assert.deepEqual(fs.readFileSync(r.source.replace('src/','betas/backups/pre-release-v1.3.0/')),fs.readFileSync(r.backup));}
 const manifest=JSON.parse(fs.readFileSync('docs/references/manifest-v1.2.1.json'));const config=fs.readFileSync('src/Configuracoes.md','utf8');
 for(const c of manifest.components){assert.ok(fs.existsSync('src/'+c.source));assert.ok(config.includes(c.destination));}
 assert.deepEqual([...activeBetas].sort(),['Diario.Musical','Roleta'].sort());
});
test('módulos promovidos correspondem às betas ativas; betas iguais ao oficial foram retiradas',()=>{
 const {versions,promote}=require('../tools/release-source.cjs');
 for(const name of Object.keys(versions)){const official=fs.readFileSync('src/'+name+'.md','utf8');if(activeBetas.has(name))assert.equal(official,promote(name,fs.readFileSync('betas/'+name+'-Beta.md','utf8')));else assert.ok(!fs.existsSync('betas/'+name+'-Beta.md'));}
});
