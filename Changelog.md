# Note to Note — comparação da main com a dev local

Revisão: **08/12/2026**. Repositório: `heitormiguelviana/note-to-note`.
Este documento registra o diff da `main` consultada nesta revisão contra os
arquivos locais da branch `dev`, incluindo alterações ainda sem commit.
Não representa publicação, merge ou nova release estável.

## Motivo da adaptação

O mantenedor iniciou a transição por causa das mudanças na API do Last.fm e da
dependência que o sistema tinha desse serviço. Esta revisão documenta a resposta
implementada no projeto; não atribui mudanças específicas à API externa sem
verificação independente.

Configurações, Monitor e Relatório passam a usar a arquitetura ListenBrainz +
MusicBrainz, com Spotify, Deezer, Cover Art Archive e acervo local como fontes
complementares. Central de Descoberta e Roleta ainda mantêm Last.fm nos fluxos
anteriores. A migração do ecossistema completo ainda não terminou.

## Versões e escopo do diff

| Arquivo | Main | Dev local | Resultado |
| --- | --- | --- | --- |
| `src/Configuracoes.md` | 2.6.0 | 2.7.0 | Perfil ListenBrainz, Spotify simplificado e serviço compartilhado automático. |
| `src/Monitor.md` | 1.31.0 | 1.4.0 | Histórico ListenBrainz, sessões persistentes, catálogo e capas integradas. |
| `src/Relatorio.md` | 3.8.0 | 4.0.0 | Migração do histórico/metadados e refinamentos aprovados pelo mantenedor. |
| `src/MusicBrainz.js` | Ausente | 1.3.0 | Novo recurso compartilhado, fora da lista dos seis módulos. |
| `src/Central.md` | 1.9.0 | 1.9.0 | Idêntico byte a byte; sem migração nesta etapa. |
| `src/Diario.Musical.md` | 1.5.0 | 1.5.0 | Idêntico byte a byte. |
| `src/Roleta.md` | 1.3.0 | 1.3.0 | Idêntico byte a byte; integrações anteriores preservadas. |
| `manifest.json` | Distribuição 1.3.1 | Preparação 1.3.2 | Versões individuais, tamanhos/hashes e `sharedAssets`. |

A numeração 1.4.0 do Monitor foi escolhida pelo mantenedor; em comparação
SemVer ela é inferior a 1.31.0. Não inferir cronologia apenas pela ordenação dos
números. O gerenciador também compara conteúdo/hash e registro instalado.

## Configurações 2.7.0

- Substitui os campos obrigatórios Last.fm por `listenbrainz.enabled`, `username`
  e token opcional. O perfil público pode ser testado sem autenticação.
- Mantém `schemaVersion: 1`, caminhos, preferências e campos legados/desconhecidos.
  Não cria outra configuração nem remove silenciosamente credenciais legadas.
- Novas instalações começam com ListenBrainz desativado e usuário vazio. Campo
  de token vazio preserva o valor salvo; remoção exige a opção explícita.
- Impede salvar sobre JSON inválido, evitando substituir dados que não foram lidos.
- Simplifica Spotify com estado real da conexão e uma ação principal. Credenciais
  e instruções ficam recolhidas, usando o plugin e o OAuth existentes.
- Distribui/valida MusicBrainz junto da instalação ou atualização dos módulos,
  com verificação de tamanho, SHA-256, API e versão. Falha da instalação do serviço
  restaura a fonte/API anteriores. Módulos continuam recebendo backups individuais.
- **Nesta revisão:** remove o card MusicBrainz neste dispositivo, preparo manual
  e importador de arquivo baixado. A sincronização automática e o diagnóstico do
  serviço permanecem. Remove também `ntnRelocate` e o botão de mover módulos antigos
  para a raiz; preserva leitura compatível de destinos antigos sem mover arquivos.
- Não altera o bootstrap, os destinos dos seis módulos nem o plugin CataloguedAt
  embutido. Não muda CSS nesta revisão de remoção dos controles.

## Monitor 1.4.0

- Troca `user.getrecenttracks` do Last.fm por histórico público individual ListenBrainz.
  Preserva consulta automática, catálogo MediaDB e ações de catalogar/ignorar.
- Introduz paginação temporal, deduplicação, cursor persistente, retentativas
  controladas e diagnóstico para respostas HTTP, rede ou conteúdo inválido.
  Consulta válida sem novas audições é diferente de falha. A última falha pode
  continuar visível com data mesmo após uma consulta atual bem-sucedida.
- Persiste buffer de audições recentes para formar sessões entre consultas;
  faixas ainda abaixo do mínimo não são perdidas por terem sido processadas.
- Reconcilia fila e catálogo mesmo sem novos scrobbles. A nota correspondente
  transfere o registro para sessões catalogadas persistidas, mantendo capa,
  MBIDs, contagens, datas e caminho. Reabrir a nota não esvazia essa visualização.
- Agrupa a apresentação dos catalogados pela nota, preservando sessões individuais.
  Mantém conflitos entre MBIDs e diferenças de edição, sem forçar correspondências.
- Mescla capa e metadados melhores em itens existentes sem criar duplicatas ou
  substituir uma capa válida por ausência de resultado. Reconsulta capas pendentes
  sem exigir uma nova audição; tentativas são espaçadas em 15 minutos.
- Integra MusicBrainz/CAA, Deezer e Spotify ao fluxo automático de capas, com
  validação de identidade. Reaproveita imagens do acervo quando disponíveis.
- Distingue serviço indisponível, MBID ausente, ausência de capa frontal, URL
  inválida, HTTP/rede e imagem encontrada que falhou no dispositivo.
- Preserva `central-scrobble-monitor-v126-stable`, fila, cursor e IDs processados.
  Migração aditiva/idempotente. Buffer: 72 horas/6.000 faixas; sessões catalogadas:
  72 horas/1.000 registros. Transferência legada ganha uma janela após a transferência.
  Itens pendentes da fila não são descartados por esse prazo.
- Aceita o serviço compartilhado compatível 1.x desde 1.2.1 e coordena chamadas
  ListenBrainz em memória com o Relatório. Não altera `scrobbles` das notas.

## Relatório Musical 4.0.0

- Elimina Last.fm da coleta, enriquecimento e atribuição do relatório/exportações.
  Consome configurações existentes, integração habilitada e perfil ListenBrainz,
  sem exigir token nas consultas públicas nem novo cadastro de credenciais.
- Normaliza audições e preserva MBIDs, IDs Spotify e duração, desacoplando o motor
  estatístico do retorno de cada provedor.
- Coleta até 1.000 reproduções por página, em períodos personalizados, com limite
  de 250 páginas, controle de timestamps exclusivos, sobreposição e deduplicação
  criteriosa. Repetições legítimas não são eliminadas só pelo título da faixa.
- Trata histórico vazio, resposta inválida, HTTP 429/5xx, interrupção e paginação
  sem avanço. Coletas incompletas são sinalizadas e não viram cache definitivo;
  mais de 1.000 eventos no mesmo segundo também é tratado como limitação explícita.
- Renderiza estatísticas primeiro e enriquece progressivamente. Protege contra
  resultados assíncronos antigos substituindo o período novo. Metadados secundários
  indisponíveis não bloqueiam o histórico e as estatísticas básicas.
- Estima duração por ListenBrainz, MusicBrainz, Spotify/Deezer e, por último,
  180 segundos. Usa cache por identidade e informa a cobertura conhecida/estimada.
  Duração conhecida não é apresentada como tempo comprovadamente ouvido.
- Substitui tracklists Last.fm por informações identificadas de lançamento.
  Mantém 90% de cobertura em uma única sessão; diferencia release, release-group,
  recording, edições e multidiscos. Dados insuficientes permanecem desconhecidos.
- Divide gêneros proporcionalmente entre categorias e colaboradores, evitando
  inflação de percentuais. Gêneros MusicBrainz e complementos Spotify não eliminam
  a categoria Sem gênero identificado quando faltam dados.
- Separa colaboradores no ranking com proteção a nomes oficiais reconhecidos;
  conserva os créditos originais em faixas/álbuns e um evento por reprodução.
- Busca fotografias por créditos Spotify, vínculos MusicBrainz ou busca exata
  sem homônimos. Usa URLs retornadas pelas fontes, inclusive `i.scdn.co`, sem
  fabricar identificadores. Capa do álbum mais ouvido permanece fallback identificado.
- Recupera capas de faixas sem álbum quando a identificação permite; tenta outra
  fonte após imagem inacessível e preserva alta resolução de Wrapped/Topster.
- Mantém visão geral, evolução, rankings, gêneros, sessões, filtros/períodos,
  Wrapped, Topster, prévias, personalizações, PNG, cópia e compartilhamento.
- A pedido do mantenedor, remove abas Acervo e Insights. A análise local continua
  em cálculos/exportações. Dia e horário de maior atividade ficam juntos em
  Padrões de escuta, na Visão geral. Preferências das abas antigas passam a overview.
- Oculta o link textual Spotify nos artistas; fotografias podem manter acesso ao perfil.
- Preserva preferências `relatorio-musical-v30`, incluindo Topster. Histórico passa
  a IndexedDB `note-to-note-report-v4`: quatro snapshots completos, até 20.000
  reproduções cada, validade de cinco minutos, fallback limitado em memória.
- Separa cache por usuário/provedor e metadados versão 4 por usuário/preferência
  Spotify, com limite de 300 entradas/sete dias. Atualização incremental sobrepõe
  duas horas; atualização manual/expiração refazem o intervalo para refletir mudanças.
  Não promove caches incompletos/antigos nem grava históricos extensos no localStorage.

## MusicBrainz.js 1.3.0 e distribuição

- Novo asset compartilhado `globalThis.NoteToNoteMusicBrainz`, distribuído pelo
  manifesto como `sharedAssets`, sem JavaScript obrigatório adicional no cofre.
- Código validado salvo em `ntn-musicbrainz-source-v1`. Monitor/Relatório inicializam
  a fonte local sem exigir abrir Configurações depois de reiniciar o Obsidian.
  O preparo é específico de cada dispositivo, pelo fluxo de instalação dos módulos.
- Centraliza buscas/lookups de artistas, lançamentos, grupos e gravações,
  `resolveListen()`, `resolveRelease()` e `coverArt()`, respeitando seus contratos.
- Versão 1.3.0 expande os lookups com gêneros/tags e deduplicação simultânea por URL,
  preservando compatibilidade dos métodos usados pelos módulos anteriores.
- Espaça requisições em pelo menos um segundo e reaproveita até 300 entradas de
  cache por 30 dias. Ausência de capa expira em 15 minutos. CAA distingue capa
  frontal aprovada e ausência/404 de erro externo.
- `manifest.json` e `tools/release-source.cjs` registram versões individuais;
  ferramentas/testes validam integridade do recurso compartilhado e dos seis módulos.
  Os downloads continuam vindo de anexos de releases, não de `src/` ou do checkout.
- Uma release antiga que não distribua o asset não instala a fonte nova. Este diff
  local não publica o código e não torna a versão de desenvolvimento disponível
  pelo atualizador estável automaticamente.

## Documentação e compatibilidade

`Contexto.md` passa a descrever a arquitetura local nas seções dos módulos alterados,
contrato JSON, persistência, serviço compartilhado, distribuição e limitações.
As seções de Central, Diário, Roleta e CataloguedAt foram mantidas integralmente.
`docs/CHANGELOG.md` mantém o histórico cronológico e registra a remoção atual
dos controles manuais. Nenhuma alteração foi feita nas implementações dos
módulos não migrados ou nos snapshots antigos.

## Validação desta revisão

- `node --test tests/*.test.cjs`: **108 testes aprovados**, zero falhas.
- Os testes existentes de Configurações cobrem instalação/rollback do serviço;
  a revisão também verifica ausência dos controles removidos e manutenção da
  instalação automática. Os demais testes cobrem contratos, migrações, sessões,
  catálogo, provedores, duração, gêneros, persistência e exportações simuladas.
- `node tools/release.cjs`: valida versões, tamanhos e SHA-256 dos seis módulos
  e do serviço compartilhado.
- `git diff --check`: sem erros de whitespace.
- Central, Diário e Roleta comparados byte a byte contra os blobs da main.
  Seções 4.2, 4.3, 4.5 e 4.7 do contexto preservadas integralmente.

Esses resultados não validam autenticação real, conteúdo do acervo pessoal,
IndexedDB nativo, carregamento de todas as imagens nem PNG/compartilhamento no
Obsidian desktop/mobile. A ausência de gêneros/capas continua possível conforme
identificação, disponibilidade, limites do enriquecimento e falhas externas.

## Referências reproduzíveis do diff

Os arquivos da main foram obtidos diretamente pelo conector GitHub e conferidos
com `git hash-object` contra seus blobs. As contagens abaixo usam um diff unificado
por linhas entre esses conteúdos e os arquivos locais, sem comparar betas/backups.

| Arquivo | Linhas adicionadas | Linhas removidas | Blob da main |
| --- | ---: | ---: | --- |
| `src/Configuracoes.md` | 190 | 136 | `0f874e89944626608f7c9d656cbafd86fd2b6311` |
| `src/Monitor.md` | 941 | 867 | `94fc0d9716489ae37283c583cebe5b12b228a0ad` |
| `src/Relatorio.md` | 993 | 595 | `68da5e2b454e99c5bc2ec205f13827bfc88c6905` |
| `src/Central.md` | 0 | 0 | `8641b9bab7e9c65e0a596b176bb3a9a7c824e392` |
| `src/Diario.Musical.md` | 0 | 0 | `0ed223bf546345fa5886df371a4d142d98e3e2b9` |
| `src/Roleta.md` | 0 | 0 | `a1d9efa1d2e9f7f801811c8eb36374ccca5133b5` |
| `manifest.json` | 22 | 11 | `09d2430bf956c912e33cbb7319e99cb9b0f05efa` |
| `src/MusicBrainz.js` | 219 | 0 | Ausente (404 na consulta direta) |

As versões locais desta revisão são enviadas por commit à branch `dev`, por
autorização do mantenedor, sem merge para main ou publicação de release.
