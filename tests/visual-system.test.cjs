const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const {components}=JSON.parse(fs.readFileSync('manifest.json','utf8'));
const sources=components.map(c=>fs.readFileSync('src/'+c.source,'utf8'));
const config=fs.readFileSync('src/Configuracoes.md','utf8');

test('cinco notas oficiais compilam e têm destinos reconhecidos por Configurações',()=>{
 assert.equal(components.length,5);
 for(const [i,c] of components.entries()){
  const body=sources[i].match(/^```dataviewjs\s*([\s\S]*?)\s*```\s*$/)?.[1];
  assert.ok(body,c.source);
  new AsyncFunction('dv','app',body);
  assert.ok(config.includes(JSON.stringify(c.destination)),c.id);
 }
});

for(const name of ['Diario.Musical','Roleta'])test(name+': escopo visual, foco, responsividade e movimento reduzido',()=>{
 const source=fs.readFileSync('src/'+name+'.md','utf8');
 const css=source.match(/\/\* NTN VISUAL — START \*\/[\s\S]*?\/\* NTN VISUAL — END \*\//)?.[0];
 assert.ok(css);
 assert.match(css,/prefers-reduced-motion/);
 assert.match(css,/focus-visible/);
 assert.match(css,/max-width:650px/);
 assert.doesNotMatch(css,/(^|\n)\s*(body|html|button|input|\*)\s*[{,]/m);
 assert.equal((css.match(/{/g)||[]).length,(css.match(/}/g)||[]).length);
});

test('os cinco módulos usam o mesmo runtime e as mesmas paletas globais',()=>{
 const blocks=sources.map(source=>
  source.match(/\/\/ NTN APARÊNCIA — INÍCIO DO BLOCO COMPARTILHADO[\s\S]+?\/\/ NTN APARÊNCIA — FIM DO BLOCO COMPARTILHADO/)?.[0]);
 assert.ok(blocks.every(block=>block&&block===blocks[0]));
 for(const id of ['default','blue','orange','green','purple','mono'])assert.match(blocks[0],new RegExp(id+':'));
});
