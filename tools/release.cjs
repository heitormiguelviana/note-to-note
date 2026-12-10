// Gera e valida o contrato usado pelo bootstrap e pela Central de Configurações.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

const root = path.resolve(__dirname, '..');
const version = '1.4.0';
const modules = [
  {id:'configuracoes',name:'Central de Configurações',version:'2.7.0',source:'Configuracoes.md',destination:'Musicas/Sistema/Configurações.md',required:true},
  {id:'diario',name:'Diário Musical',version:'1.6.0',source:'Diario.Musical.md',destination:'Diário Musical.md',required:false},
  {id:'relatorio',name:'Relatório Musical',version:'4.0.0',source:'Relatorio.md',destination:'Relatório.md',required:false},
  {id:'roleta',name:'Roleta Musical',version:'1.4.0',source:'Roleta.md',destination:'Roleta.md',required:false},
  {id:'monitor',name:'Monitor Musical',version:'1.4.0',source:'Monitor.md',destination:'Monitor.md',required:false}
];
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const assets = new Map();

function sourceInfo(source,limit) {
  const bytes = fs.readFileSync(path.join(root,'src',source));
  if (!bytes.length || bytes.length>limit) throw Error('Tamanho inválido: '+source);
  assets.set(source,bytes);
  return {sha256:digest(bytes),sizeBytes:bytes.length};
}

const components = modules.map(({id,name,version,source,destination,required})=>{
  const info = sourceInfo(source,id==='configuracoes' ? 200000 : 250000);
  const note = new TextDecoder('utf-8',{fatal:true}).decode(assets.get(source));
  const block = note.match(/^```dataviewjs\r?\n([\s\S]+)\r?\n```\s*$/);
  if (!block || !block[1].split('\n').slice(0,115).some(line=>
    line.startsWith('//') && line.includes('V'+version))) throw Error('Nota ou versão inválida: '+source);
  new AsyncFunction(block[1]);
  return {id,name,version,source,destination,...info,required};
});

const service = {id:'musicbrainz',name:'Serviço MusicBrainz',version:'1.0.0',source:'MusicBrainz.js',storageKey:'ntn-musicbrainz-source-v1'};
const shared = sourceInfo(service.source,100000);
const js = new TextDecoder('utf-8',{fatal:true}).decode(assets.get(service.source));
const scope = {};
new Function('globalThis',js)(scope);
if (scope.NoteToNoteMusicBrainz?.version!==service.version ||
    scope.NoteToNoteMusicBrainz.distribution!=='public' ||
    typeof scope.NoteToNoteMusicBrainz.searchRecordingDurations!=='function') throw Error('Serviço compartilhado inválido.');

const generated = {
  schemaVersion:1,project:'Note to Note',release:version,channel:'stable',
  description:'Manifesto de distribuição dos sistemas Note to Note para Obsidian.',
  components,sharedAssets:[{...service,...shared}]
};
const manifestPath = path.join(root,'manifest.json');
if (process.argv[2]==='--write-manifest') fs.writeFileSync(manifestPath,JSON.stringify(generated,null,2)+'\n');
const manifestBytes = fs.readFileSync(manifestPath);
if (JSON.stringify(JSON.parse(manifestBytes))!==JSON.stringify(generated))
  throw Error('Manifesto divergente. Regenere com node tools/release.cjs --write-manifest.');
assets.set('manifest.json',manifestBytes);

if (process.argv[2]==='--output') {
  if (!process.argv[3]) throw Error('Informe diretório de saída.');
  const output=path.resolve(process.argv[3]);
  fs.mkdirSync(output,{recursive:true});
  if (!fs.lstatSync(output).isDirectory() ||
      fs.readdirSync(output,{withFileTypes:true}).some(entry=>!entry.isFile()||!assets.has(entry.name)))
    throw Error('A saída contém arquivos fora da distribuição.');
  for (const [name,bytes] of assets) fs.writeFileSync(path.join(output,name),bytes);
  console.log(assets.size+' assets preparados em '+output);
}
console.log('Cinco módulos e serviço MusicBrainz validados para v'+version);
