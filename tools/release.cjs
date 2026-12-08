// Valida módulos e recurso compartilhado no contrato oficial de distribuição.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {versions}=require('./release-source.cjs');
const manifest=JSON.parse(fs.readFileSync('manifest.json'));
const previous=JSON.parse(fs.readFileSync('docs/references/manifest-v1.2.1.json'));
const canonical=new Map(previous.components.map(c=>[c.id,c]));
if(manifest.schemaVersion!==1||manifest.project!=='Note to Note'||manifest.channel!=='stable'||!/^\d+\.\d+\.\d+$/.test(manifest.release))throw Error('Cabeçalho do manifesto inválido');
if(manifest.components.length!==6)throw Error('São necessários seis módulos');
const ids=new Set();
for(const c of manifest.components){
 const ref=canonical.get(c.id);if(!ref||ids.has(c.id)||c.source!==ref.source||c.destination!==ref.destination||c.required!==ref.required)throw Error('Contrato inválido: '+c.id);ids.add(c.id);
 const bytes=fs.readFileSync(path.join('src',c.source));
 if(c.version!==versions[c.source.replace('.md','')]||!/^\d+\.\d+\.\d+$/.test(c.version))throw Error('Versão divergente: '+c.id);
 if(c.sizeBytes!==bytes.length||c.sha256!==crypto.createHash('sha256').update(bytes).digest('hex'))throw Error('Integridade divergente: '+c.id);
 if(c.sizeBytes>250000||(c.id==='configuracoes'&&c.sizeBytes>200000))throw Error('Limite do instalador excedido');
 if(!bytes.toString().startsWith('```dataviewjs'))throw Error('Nota DataviewJS inválida');
}
if(!fs.existsSync('docs/CHANGELOG.md'))throw Error('Changelog ausente');
if(!Array.isArray(manifest.sharedAssets)||manifest.sharedAssets.length!==1)throw Error('É necessário um recurso compartilhado MusicBrainz.');
for(const a of manifest.sharedAssets){
 if(a.id!=='musicbrainz'||a.source!=='MusicBrainz.js'||a.storageKey!=='ntn-musicbrainz-source-v1'||!/^[0-9]+(?:\.[0-9]+){1,2}$/.test(a.version)||!Number.isSafeInteger(a.sizeBytes)||a.sizeBytes<1||a.sizeBytes>100000||!/^[0-9a-f]{64}$/.test(a.sha256))throw Error('Contrato inválido para recurso compartilhado.');
 const bytes=fs.readFileSync(path.join('src',a.source));
 if(bytes.length!==a.sizeBytes||crypto.createHash('sha256').update(bytes).digest('hex')!==a.sha256)throw Error('Integridade divergente: recurso compartilhado '+a.id);
}
if(process.argv[2]==='--output'){
 if(!process.argv[3])throw Error('Informe diretório de saída');
 const output=path.resolve(process.argv[3]);fs.mkdirSync(output,{recursive:true});
 for(const c of manifest.components)fs.copyFileSync(path.join('src',c.source),path.join(output,c.source));
 for(const a of manifest.sharedAssets)fs.copyFileSync(path.join('src',a.source),path.join(output,a.source));
 fs.copyFileSync('manifest.json',path.join(output,'manifest.json'));
 fs.copyFileSync('docs/CHANGELOG.md',path.join(output,'CHANGELOG.md'));
 console.log('Nove assets preparados em '+output);
}
console.log('Manifesto e seis módulos válidos para v'+manifest.release);
