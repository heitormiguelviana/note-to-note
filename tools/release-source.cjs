// Transformação de promoção e versões individuais dos módulos.
const versions={Central:'1.9.0',Roleta:'1.3.0',Configuracoes:'2.7.0','Diario.Musical':'1.5.0',Monitor:'1.32.0',Relatorio:'3.8.0'};
function promote(name,source){
 let s=source.replace('// NOTE TO NOTE — BETA VISUAL 1 (base oficial preservada)\n','')
   .replace('NTN VISUAL BETA — START','NTN VISUAL — START').replace('NTN VISUAL BETA — END','NTN VISUAL — END');
 if(name==='Central')s=s.replace('CENTRAL MUSICAL — V1.9','CENTRAL MUSICAL — V1.9.0');
 if(name==='Roleta')s=s.replace('ROLETA MUSICAL — V1.2','ROLETA MUSICAL — V1.3.0');
 if(name==='Configuracoes')s=s.replaceAll('V2.5.0','V2.7.0').replaceAll('V2.6.0','V2.7.0');
 if(name==='Diario.Musical')s=s.replace('🎧 DIÁRIO MUSICAL','🎧 DIÁRIO MUSICAL — V1.5.0');
 if(name==='Monitor')s=s.replace('V1.30 — NOVA INTERFACE, MOTOR V1.29','V1.32.0 — LISTENBRAINZ COM MUSICBRAINZ COMPARTILHADO').replace('V1.31.0 — INTERFACE UNIFICADA, MOTOR PRESERVADO','V1.32.0 — LISTENBRAINZ COM MUSICBRAINZ COMPARTILHADO').replace('version: "1.30"','version: "1.32.0"').replace('version: "1.31.0"','version: "1.32.0"');
 if(name==='Relatorio')s=s.replace('RELATÓRIO MUSICAL V3.6.1 — CORREÇÃO DE RECUPERAÇÃO DE PERÍODOS','RELATÓRIO MUSICAL V3.8.0 — INTERFACE UNIFICADA');
 return s;
}
module.exports={versions,promote};
