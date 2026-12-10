# Note to Note — Contexto técnico e arquitetura

**Referência de implementação: v1.4.0 — consolidação para publicação (10/12/2026).**

Este documento é a memória técnica do projeto. Destina-se ao mantenedor e às ferramentas de desenvolvimento assistido (Codex, ChatGPT, Claude, Gemini etc.). Deve permitir compreender a arquitetura e trabalhar no sistema sem depender do histórico das conversas. Para instalação pelo usuário, consultar [README.md](README.md); para mudanças de versão, [docs/CHANGELOG.md](docs/CHANGELOG.md); para interface, [docs/design-system.md](docs/design-system.md).

## 1. Fonte de verdade e situação da revisão

A v1.4.0 promove cinco módulos aprovados e a primeira distribuição pública do serviço MusicBrainz. A Central de Descoberta foi suspensa. Este documento foi elaborado comparando a documentação e os arquivos auxiliares da branch `main` anterior à promoção com as seis fontes aprovadas do arquivo `listenbrainz.zip`, o design system de preparação e o relatório de consolidação de 10/12/2026. Os detalhes de implementação descritos foram examinados nas fontes aprovadas; as mudanças finais de integração, manifesto, instalação, testes e versões são registradas conforme o relatório de consolidação. Os bytes finais da cópia local consolidada não estavam disponíveis nesta revisão documental. Conferir o código consolidado em caso de divergência, especialmente nos carregadores e gerenciador de instalação.

A versão de distribuição é **1.4.0**; a referência anterior é **1.3.1**. Esta revisão não comprova que a release já esteja publicada. A publicação e sua descoberta pela API GitHub exigem validação separada. Diferenciar:

- versão geral da release (tag `v1.4.0`);
- versão individual do módulo/serviço (manifesto e cabeçalho);
- versão de schemas, chaves de armazenamento e caches (contratos de persistência);
- estado de desenvolvimento de uma beta ou snapshot;
- release efetivamente disponível remotamente.

Não renomear chaves ou alterar schemas apenas para igualar a versão pública. O código ativo e o manifesto final prevalecem sobre a documentação desatualizada. O manifesto de uma release publicada é a referência de seus assets; o checkout é a referência do código em desenvolvimento.

## 2. Finalidade e ambiente

O Note to Note é um ecossistema musical pessoal executado dentro de um cofre do **Obsidian**. Organiza álbuns, avaliações, datas de catalogação, sorteios, sessões de audição e relatórios. Não é um aplicativo independente, uma aplicação web hospedada ou um plugin monolítico.

Os cinco módulos oficiais são notas Markdown autossuficientes com bloco `dataviewjs`. O Dataview executa JavaScript que consulta o cofre, monta interfaces no DOM e usa APIs do Obsidian (`dv`, `dv.app`, `app`, Vault, comandos de plugins, `requestUrl` e recursos de armazenamento do ambiente). O serviço MusicBrainz é JavaScript compartilhado, não uma nota DataviewJS nem plugin comunitário. CataloguedAt é um plugin complementar separado, distribuído pela Central de Configurações. Não existe servidor próprio obrigatório.

Requisitos de execução: Obsidian Desktop ou Mobile, plugins comunitários habilitados, Dataview com consultas JavaScript habilitadas. Integrações externas dependem da função: não exigir todas para tarefas locais. Visualizar Markdown em navegador ou compilar JavaScript em Node não reproduz a execução em Obsidian. Testes Node são úteis para contratos, sintaxe e lógica com mocks, não substituem testes reais de DOM, rede, plugins e plataforma.

### 2.1. Visão das dependências

```text
GitHub Releases (estável)
  └─ Instalador.md → Central de Configurações
                         ├─ instala/atualiza notas e MusicBrainz.js
                         ├─ Configuracoes.json (contas, caminhos, aparência)
                         ├─ integrações Spotify API / MediaDB / CataloguedAt
                         └─ backups e registro de instalação

Cofre / notas de álbuns ──┬─ Diário Musical (catálogo e avaliação)
                         ├─ Roleta Musical (sorteio + biblioteca Spotify)
                         ├─ Monitor Musical (reconciliação e catalogação)
                         └─ Relatório Musical (cruzamento com audições)

ListenBrainz ─────────────┬─ Monitor Musical (coleta incremental)
                         └─ Relatório Musical (coleta por período)

MusicBrainz.js ───────────┬─ Roleta (identidade e duração)
                         ├─ Monitor (identidade, metadados, capas)
                         └─ Relatório (identidade, duração, tracklists, capas)
                         └─ MusicBrainz WS/2 + Cover Art Archive

Spotify API ────────────── Roleta / integrações e enriquecimento onde utilizado
Deezer ─────────────────── Complemento de metadados e imagens, sobretudo no Relatório
MediaDB ────────────────── Cadastro assistido a partir dos módulos compatíveis
CataloguedAt ───────────── Registro da data de criação das notas de álbuns
```

Não confundir coleta de audições, catálogo pessoal, biblioteca salva no Spotify, banco público de metadados e coleção de feedback. São fontes com significados diferentes.

## 3. Estrutura do repositório e distribuição

```text
note-to-note/
├── README.md
├── contexto.md
├── Instalador.md
├── manifest.json
├── src/
│   ├── Configuracoes.md
│   ├── Diario.Musical.md
│   ├── Roleta.md
│   ├── Monitor.md
│   ├── Relatorio.md
│   └── MusicBrainz.js
├── docs/
│   ├── CHANGELOG.md
│   └── design-system.md
├── tests/                         # testes atuais e de compatibilidade
└── tools/                         # validação e preparo da release
```

### 3.1. Contrato público v1.4.0

| ID | Asset / fonte em `src/` | Versão | Destino padrão |
|---|---|---|---|
| `configuracoes` | `Configuracoes.md` | 2.7.0 | `Musicas/Sistema/Configurações.md` |
| `diario` | `Diario.Musical.md` | 1.6.0 | `Diário Musical.md` |
| `roleta` | `Roleta.md` | 1.4.0 | `Roleta.md` |
| `monitor` | `Monitor.md` | 1.4.0 | `Monitor.md` |
| `relatorio` | `Relatorio.md` | 4.0.0 | `Relatório.md` |
| `musicbrainz` | `MusicBrainz.js` | 1.0.0 | Fonte JS em `localStorage`, não nota do cofre |

O manifesto (`schemaVersion: 1`) contém cinco entradas em `components` e o recurso compartilhado em `sharedAssets`. As cinco entradas de módulo compõem o contrato obrigatório do manifesto novo; isso não significa que o usuário tenha de instalar todos os módulos. A Central de Configurações é o ponto de entrada. A Central de Descoberta não é uma sexta entrada obrigatória. O serviço não deve ser interpretado como uma nota Markdown. Confirmar campos e destinos exatos do manifesto consolidado antes de modificar o contrato.

Assets individuais da distribuição: os cinco Markdown, `MusicBrainz.js` e `manifest.json` (**sete arquivos**). Os nomes de anexos, inclusive caixa, ponto e ausência de acentos, são diferentes de alguns nomes de notas instaladas. O README, changelog, contexto, instalador e design system pertencem à documentação do repositório; não fazem parte dos sete assets definidos na consolidação. O changelog pode ser publicado como texto da release. ZIP adicional não substitui os assets individuais.

`src/` não é uma fonte remota consumida automaticamente pelos cofres. O bootstrap e o gerenciador consultam os anexos do GitHub Releases. Alterar a branch não atualiza instalações existentes.

### 3.2. Transições intencionais de versão

- Monitor: a versão anterior `1.31.0` passa a `1.4.0`. É regularização de numeração, não retorno a uma implementação antiga. O gerenciador oficial permite a transição específica.
- MusicBrainz: a versão de desenvolvimento `1.5.0` passa a **`1.0.0` pública**. O contrato de funções e as otimizações da versão experimental aprovada são preservados. A versão pública 1.0.0 não implica ausência das capacidades introduzidas durante os experimentos.
- Instalações experimentais podem conter a mesma versão individual da oficial com bytes diferentes. Comparar hash real, não apenas número. Evitar desabilitar genericamente a proteção contra downgrade; preservar exceções específicas, backups e confirmação.

## 4. Dados e configuração compartilhada

### 4.1. Configuração do cofre

Caminho: `Musicas/Sistema/Configuracoes.json`. Schema 1. Exemplo ilustrativo de configuração nova, com valores fictícios/vazios:

```json
{
  "schemaVersion": 1,
  "paths": {
    "musicRoot": "Musicas",
    "central": "Musicas/Central",
    "feedback": "Musicas/Central/Feedback.md"
  },
  "listenbrainz": {
    "enabled": false,
    "username": "",
    "token": ""
  },
  "integrations": {
    "spotifyEnabled": true,
    "mediaDbEnabled": true
  },
  "preferences": {"language": "pt-BR"},
  "appearance": {"theme": "blue"}
}
```

O caminho de configuração é fixo nas fontes examinadas; o caminho da biblioteca pode ser personalizado. Não presumir que alterar `musicRoot` migra automaticamente notas existentes, plugin CataloguedAt, destinos oficiais do manifesto, backups ou referências históricas. Cada consumidor valida/lê os campos de maneira própria. A ausência de config tem comportamentos diferentes por módulo: Diário mantém fallback local, enquanto Monitor e Relatório exigem configuração utilizável do ListenBrainz.

ListenBrainz substitui Last.fm na coleta ativa. O perfil público é consultável pelo nome do usuário. O token é opcional; a Central permite preservá-lo ao salvar, substituí-lo ou removê-lo explicitamente. O teste de perfil público não autentica o token. Na base examinada, Monitor lê o token opcional, enquanto o Relatório consulta o histórico público pelo usuário. Não prometer importação automática do histórico Last.fm nem conversão da API Key em token ListenBrainz. Credenciais legadas eventualmente presentes no JSON não significam integração ativa.

### 4.2. Notas de álbuns

```yaml
---
type: musicRelease
title: "Nome do álbum"
year: 2026
artists:
  - "Nome do artista"
image: ""
personalRating: 0
scrobbles: 1
cataloguedAt: "10-12-2026"
---
```

Exemplo, não schema universal obrigatório. MediaDB pode acrescentar `dataSource`, `id`, URL, propriedades adicionais etc. Identificadores externos devem ser interpretados conforme a entidade e a fonte: MBID de gravação, release e release-group não são intercambiáveis; ID Spotify não é MBID. Não inventar identificadores a partir do título. `cataloguedAt` é data persistida em `DD-MM-YYYY`, não `ctime`/`mtime`, que podem mudar com sincronização/restauração. Preservar dados existentes, inclusive notas sem data válida; não preencher datas históricas fictícias.

`personalRating` é avaliação do usuário. `scrobbles` no frontmatter é uma propriedade local; não equivale automaticamente ao número de reproduções remotas. O Monitor não lê nem altera esse campo; o Relatório calcula contagens a partir do histórico; o Diário e a Roleta podem usar o campo local em filtros. Não sincronizar contagens entre essas fontes implicitamente.

Cada módulo tem seu próprio predicado de catálogo. O Diário usa `type: musicRelease` OU tag `mediaDB/music/Album`, dentro de `musicRoot`, excluindo arquivos com `template` no nome. Roleta e Monitor têm outras regras de identificação/exclusão de pastas, tipos e metadados. Não impor a um módulo a regra de outro sem verificar seus consumidores e testar o efeito.

## 5. Integrações e identidade musical

| Serviço | Função | Limites de interpretação |
|---|---|---|
| ListenBrainz | Histórico de listens, timestamps, metadados fornecidos e mapeamentos MBID | Histórico e metadados podem ser incompletos; reprodução não prova que toda a música foi ouvida |
| MusicBrainz | Identidade de artista, gravação, release e release-group; metadados, relações e listas de faixas | Não é fonte do histórico pessoal; resultado textual não garante identidade |
| Cover Art Archive | Imagens associadas a releases ou grupos | Ausência de imagem não invalida identidade nem catálogo |
| Spotify API | Biblioteca salva, buscas e metadados/durações onde disponíveis | Depende do plugin, autenticação, configuração, disponibilidade e cotas |
| Deezer | Busca complementar, capas e duração individual no Relatório | Confirmar identidade antes de aceitar duração/metadados |
| MediaDB | Criação assistida de notas e templates | Não é requisito para leitura de notas existentes nem cadastro manual do Diário |
| Meta Bind | Interface de campos interativos, como slider de avaliação | Ausência não invalida frontmatter existente |
| CataloguedAt | Grava data de catalogação ao criar notas na pasta monitorada | Não recupera automaticamente datas históricas perdidas |

Usar MBIDs válidos quando disponíveis. Identidade por nome normalizado é fallback, não equivalência certa. Não fundir edições distintas indiscriminadamente. Distinguir gravação (recording), edição (release), família de edições (release-group) e crédito de artista. Tratar homônimos, deluxe/remaster, participações, singles, compilações e metadados ausentes. Uma faixa de mesmo nome em álbuns diferentes pode ser gravação diferente. Uma edição regional pode compartilhar gravações sem possuir tracklist idêntica. Metadados de duração não são análise acústica ou tempo efetivo de escuta.

## 6. Central de Configurações — V2.7.0

Arquivo: `src/Configuracoes.md`. Interface administrativa e ponto de manutenção depois do bootstrap. Responsabilidades:

- Ler, mesclar e gravar configurações compartilhadas; manter campos e preferências existentes.
- Habilitar/desabilitar ListenBrainz, configurar usuário/token opcional e testar perfil público.
- Configurar Spotify API (SDK exposto pelo plugin, fluxo de autenticação e redirecionamento `obsidian://spotify/auth`); proteger dados e credenciais anteriores.
- Configurar caminhos e opções de integração Spotify/MediaDB; preparar template de álbum.
- Exibir diagnóstico de plugins; instalar/atualizar CataloguedAt.
- Selecionar tema global com prévia e persistência no JSON.
- Consultar releases estáveis, identificar módulos por versão/hash, baixar, validar, instalar e atualizar, com backups.
- Gerenciar instalação e atualização de `MusicBrainz.js` no contexto do Obsidian.
- Oferecer ferramentas de migração/manutenção; examinar cada migrador antes de executar sobre dados pessoais.

A Central não é o instalador inicial, não é a Central de Descoberta e não executa automaticamente todas as funções musicais. O plugin CataloguedAt é distribuído no payload embutido da Central (`cataloguedFiles`), com seus próprios arquivos de plugin. Não adicionar um asset separado sem alteração deliberada do contrato. Verificar o payload e a pasta monitorada antes de alterar a implementação do plugin. Backups de configurações de plugins são distintos dos backups de notas de módulos.

### 6.1. Gerenciamento do serviço compartilhado

Segundo a consolidação, a Central oficial usa o asset da mesma release selecionada, verifica tamanho e SHA-256, valida compilação, versão e funções exportadas e grava a fonte na chave existente. Na instalação inicial, a instância fica disponível no contexto JavaScript. Notas abertas antes da instalação podem precisar ser reabertas.

Se já houver uma instância ativa com bytes diferentes, instalar a fonte nova e solicitar reinício do Obsidian, mantendo a fila da instância anterior até o reinício. Não trocar o singleton no meio de consultas nem criar filas concorrentes para contornar o limite. Falhas de download, integridade, validação ou gravação devem preservar a fonte anterior. O cache conserva chave e formato. Esta política substitui o comportamento experimental de troca imediata; conferir o carregador consolidado para detalhes. A instalação não requer console nem seleção manual de arquivo JS pelo usuário final.

## 7. MusicBrainz.js — V1.0.0 pública

Arquivo: `src/MusicBrainz.js`. É o núcleo comum para identificação e enriquecimento, carregado por módulos compatíveis a partir de `localStorage["ntn-musicbrainz-source-v1"]`. Na base aprovada, os carregadores executam a fonte com `new Function("requestUrl", source)` e fornecem o transporte do Obsidian. O serviço disponibiliza `globalThis.NoteToNoteMusicBrainz`. O singleton é compartilhado dentro do mesmo contexto JS, não entre máquinas. A Central valida a fonte de distribuição antes da instalação.

### 7.1. API pública e responsabilidades

| Grupo | Funções da base aprovada preservadas na consolidação |
|---|---|
| Busca | `searchArtists`, `searchReleases`, `searchReleaseGroups`, `searchRecordings`, `searchTags`, `searchByTags` |
| Consulta | `lookupArtist`, `lookupRelease`, `lookupReleaseGroup`, `lookupRecording` |
| Identidade | `validMbid`, `identifyAlbum`, `matchRelease`, `resolveRelease`, `resolveListen`, `resolveArtistIdentity`, `resolveRecordingIdentity` |
| Relações | `artistReleaseGroups`, `artistRecordings`, `artistCreditIds`, `entityTags`, `artistCredits` |
| Utilidades | `normalizeName`, `coverArt`, `supportsTracklistOnly` |
| Duração e observabilidade | `searchRecordingDurations`, `getCachedRecordingDurations`, `getRequestMetrics` |

`supportsTracklistOnly` sinaliza consulta de release com foco na lista de faixas; não usar a resposta reduzida como cache de uma resposta completa. `lookupRecording` mantém o contrato de consulta individual, com opções de sinal, métricas, retry e cooldown na base aprovada. Não remover funções de descoberta só porque a Central está suspensa. Consumidores devem verificar as capacidades efetivamente necessárias, sem exigir a numeração experimental 1.5.0 ou inferir suporte apenas por versão numérica. Preservar compatibilidade dos carregadores oficiais.

### 7.2. Transporte, cache e concorrência

- API MusicBrainz: `https://musicbrainz.org/ws/2/`; imagens por `https://coverartarchive.org/`.
- Fila compartilhada com intervalo mínimo de 1.000 ms entre requisições efetivas na implementação aprovada; User-Agent identificando o projeto. A fila, deduplicação em voo e rate limiting devem ser comuns a todos os consumidores do mesmo contexto.
- Cache `ntn-musicbrainz-cache-v1` com TTL de 30 dias para dados usuais, cache de ausência de capa de 15 minutos e limite de 300 entradas na base aprovada. Chave de controle de frequência `ntn-musicbrainz-last-request-v1`.
- Cache em memória e persistente; chamadas iguais podem compartilhar promessa. Respostas inválidas não devem alimentar cache positivo. Consultas reduzidas e completas usam contratos/chaves compatíveis, sem envenenar o cache.
- Tratar 429/503, respeitar `Retry-After` quando aplicável, aplicar limites de espera e distinguir cancelamento, cooldown e erro. A base do serviço usa teto de espera de 10 s para retry; consumidores podem impor limites mais curtos. Não contornar o limitador com clientes paralelos independentes.
- Cancelar operações ainda não enviadas quando a execução é invalidada; uma operação já enviada pode terminar e armazenar resultado válido sem atualizar uma interface vencida. Não confundir cancelamento de UI com cancelamento garantido de transporte.

### 7.3. Busca coletiva de durações

`searchRecordingDurations(ids, options)` recebe MBIDs de gravação, valida e normaliza, deduplica, ordena e aceita até dez IDs válidos distintos por chamada. Usa pesquisa WS/2 `recording` com consulta Lucene `rid:ID_1 OR rid:ID_2 ...`. Não usar release-group ou título no lugar de recording MBID.

Retorna um objeto com `durations` (Map de MBID para milissegundos) e contadores de MBIDs inválidos, resultados inesperados, duplicados e durações inválidas. Conferir ID exato, rejeitar resultados inesperados e duplicados e aceitar apenas duração positiva válida. Resposta parcial pode beneficiar as gravações identificadas; não preencher demais posições por proximidade ou pela ordem de retorno. O cache de resposta coletiva completa é separado do cache de lookup completo; apenas resultados completos e sem inesperados são persistidos como resposta coletiva válida. O Relatório pode salvar durações individuais válidas de respostas parciais no seu próprio cache.

`getCachedRecordingDurations(ids)` aproveita consultas de gravação completas já armazenadas sem nova requisição. `getRequestMetrics()` auxilia distinguir HTTP real, cache, fila, limitador, retry e deduplicação; interpretar métricas compartilhadas de acordo com seu escopo.

O lote de dez foi adotado por experimento anterior com 80 MBIDs, em condições de indisponibilidade parcial do provedor. Resultados bem-sucedidos apresentaram durações coincidentes com as consultas individuais; lotes maiores foram menos confiáveis naquela execução. Isso justifica o limite aprovado, não demonstra garantia de desempenho universal. Alterar tamanho de lote exige evidência, não uma suposição de que maior é sempre melhor.

## 8. Diário Musical — V1.6.0

Arquivo: `src/Diario.Musical.md`. É o catálogo local e não depende de ListenBrainz ou Spotify para sua função principal. Usa o diretório de músicas configurado, com fallback local. Seleciona páginas Dataview segundo o predicado descrito em 4.2, ordenadas inicialmente por data de catalogação válida, e calcula estatísticas da biblioteca.

- Cabeçalho editorial, métricas, destaque do álbum catalogado mais recentemente e até quatro álbuns com maior avaliação numérica válida de 0 a 10. Os destaques partem da biblioteca, não da lista filtrada. O código aprovado ordena o catálogo por data antes da ordenação estável por avaliação; não inventar critério adicional de desempate sem verificar a implementação.
- Biblioteca em lista ou capas, busca por álbum/artista/ano e ordenação, filtros de avaliação, audições locais e tempo de catalogação. Layout responsivo; filtros recolhíveis, limpar filtros e contagem dos resultados.
- `cataloguedAt` é parseado e validado; notas sem data válida ficam fora do filtro temporal, não devem ser apagadas ou receber data inferida.
- Cadastro via MediaDB ou manual. Na criação manual, título e artista obrigatórios, ano/imagem opcionais; verifica conflito de nome de arquivo, cria pasta quando necessário e inicializa `personalRating: 0`, `scrobbles: 1`. O plugin CataloguedAt normalmente acrescenta a data na criação; não duplicar automaticamente esse escritor.
- Frontmatter, links de notas e avaliações pertencem ao usuário. Alteração visual não pode mudar silenciosamente o catálogo, o cálculo de média ou os critérios de filtro.

## 9. Roleta Musical — V1.4.0

Arquivo: `src/Roleta.md`. Sorteia álbuns elegíveis a partir do acervo local, da biblioteca Spotify e do modo de catálogo selecionado. Não é mecanismo de recomendação da Central de Descoberta. O modo local continua disponível sem Spotify, mas carregar a biblioteca remota depende de SDK e autenticação. Respeitar `integrations.spotifyEnabled`.

### 9.1. Catálogo e filtros

A Roleta extrai campos de artista, título, avaliação, imagem, data, audições e identificadores em formatos compatíveis com notas existentes; exclui Central/templates e tipos explicitamente não compatíveis. Combina entradas locais e Spotify por identidade/vínculos validados; guarda cache de vínculos. A base limita paginação da biblioteca Spotify a 100 páginas de 50 entradas. Não declarar biblioteca completa quando a carga falhou ou foi truncada.

Filtros incluem modo de catálogo, tipo, artista, nota (1–10 em passos de 0,5), tempo de catalogação, audições locais quando aplicáveis e duração personalizada. Duração usa campos mínimo/máximo em minutos inteiros, opcionais, com critério inclusivo; quando nenhum limite efetivo é imposto, desconhecidos não são excluídos apenas por desconhecer duração. Não disparar consulta externa a cada edição do campo. A interface coloca Catálogo/Tipo/Artista juntos e duração na linha seguinte.

Os filtros por gêneros e os ajustes adaptativos pós-sorteio foram **removidos deliberadamente**. Não restaurá-los como correção. A migração preserva as preferências relevantes da chave `roleta-albuns-v03` e limpa apenas caches privativos de gênero descontinuados.

### 9.2. Duração e sorteio

Aproveitar duração válida já disponível, cache positivo e consultas deduplicadas. Fonte remota principal: Spotify quando habilitado e acessível, com fallback MusicBrainz por identificadores e correspondência validada. Duração de álbum deve representar a edição correspondente, usando suas faixas; não tratar duração de uma faixa ou outra edição como total confirmado. Falhas e ausência de duração não são zero minutos. O cache `roleta-albuns-duration-v14` armazena `ms` e fonte; `roleta-albuns-links-v04` mantém vínculos. Na base aprovada, enriquecimento usa até quatro workers e interrompe após seis falhas consecutivas. Respeitar a fila do serviço MusicBrainz.

Modo **Aleatório**: escolha uniforme no pool elegível. **Surpresa**: pondera a raridade de artistas dentro do pool, não gêneros ou atributos acústicos. Para cada artista, conta ocorrências; para o álbum calcula média de `1/sqrt(frequência)` entre artistas distintos; peso `1 + 2 × raridade` (fallback 0,5 de raridade quando não há nomes). Todos os candidatos continuam elegíveis. Preservar histórico de sessão e mecanismos de evitar repetição conforme código. O vencedor é escolhido antes da animação; pular giro, som e movimento reduzido não devem alterar o resultado. Não confundir alterações de apresentação com alteração do algoritmo.

## 10. Monitor Musical — V1.4.0

Arquivo: `src/Monitor.md`. Acompanha listens recentes do ListenBrainz, agrupa audições por lançamento, cruza com as notas do catálogo e mantém fila de álbuns pendentes. Não é serviço de background independente do Obsidian. Não grava histórico de escuta no frontmatter nem cria silenciosamente todas as notas da fila.

### 10.1. Coleta e sessões

A base aprovada usa intervalo de polling de 45 s, janela inicial de 72 h, páginas de até 1.000 listens, limite local de 6.000 faixas recentes e 1.000 sessões catalogadas. Consultas têm intervalo de 1 s e controle de execução/cursor. Configuração deve habilitar ListenBrainz e informar usuário; token opcional. Valida caminhos de música/Central. Normaliza listens e identificadores, deduplica eventos e preserva fronteiras de coleta para não ignorar audições novas.

O agrupador ordena faixas válidas por timestamp, mantém sessões ativas por identidade de álbum e fecha sessões cujo intervalo desde a última faixa supera 45 minutos. Uma sessão precisa de pelo menos duas **faixas distintas** para entrar nos fluxos de catalogação; duas reproduções da mesma faixa não bastam. Não pressupor que a sessão é sempre uma sequência estritamente contígua de um único álbum: o código admite sessões ativas de identidades distintas. O intervalo não é limite da duração total da sessão. Sessão detectada não prova audição do álbum completo.

### 10.2. Identidade, fila e catalogação

Compara release/release-group MBIDs e nomes/créditos quando necessário, usa serviço MusicBrainz para resolução, Cover Art Archive e alternativas de capa (inclusive Deezer na base aprovada). Não travar fila por ausência de capa. Mantém estado de pendentes, processados, ignorados e sessões catalogadas; reconcilia catálogo e remove da fila itens já catalogados. O agrupamento de sessões catalogadas por álbum é apresentação e acompanhamento, não altera o histórico remoto.

A ação MediaDB auxilia catalogar um item específico com contexto de álbum/artista. A criação depende de ação/confirmacão do usuário no fluxo do plugin. Preservar chaves `central-scrobble-monitor-v126-stable` e `__centralScrobbleMonitorV126Stable` e compatibilidade dos estados já armazenados. Garantir que reabrir a nota não crie múltiplos controladores de polling ativos. A fonte aprovada contém a chave do serviço MusicBrainz; a consolidação mudou sua checagem de compatibilidade para reconhecer a versão pública e as funções utilizadas.

### 10.3. Resiliência ListenBrainz

A proteção M02 trata rede, 429, 408, 5xx e respostas 2xx sem JSON/lista de listens válidos como falhas transitórias. Status 401/403/404 têm diagnósticos específicos e não são retentativas indiscriminadas. A base tem `listenBrainzRetries: 3` (até três novas tentativas após a inicial), espera progressiva inicial de 1,5 s, teto de espera de 15 s e respeito a indicações de retry/cooldown. Se a espera exigida exceder o orçamento de retry, encerrar a tentativa e preservar intervalo indicado. Não confundir HTML HTTP 200 com lista vazia válida. Manter a fila e histórico anteriormente consolidados quando a consulta falha, permitir recuperação nos polls seguintes e apresentar diagnósticos sem credenciais. A correção visual M01 garante contraste das ações primárias nos temas, inclusive monocromático.

## 11. Relatório Musical — V4.0.0

Arquivo: `src/Relatorio.md`. Analisa histórico real de listens, relaciona com o acervo e produz rankings, estatísticas, hábitos, gráficos, Wrapped e Topster. O motor aprovado é a R13, promovida sem novo ciclo de otimização. `globalThis.__ntnReportV4` é o alias público de diagnóstico segundo a consolidação; a referência `__ntnReportR13` foi preservada por compatibilidade. Chaves internas de execução não são nomes de release.

### 11.1. Coleta de período

Requer JSON legível, ListenBrainz habilitado e usuário informado. Períodos: semana, mês, três meses, ano e personalizado. Seletores de datas e botão Aplicar, com layout responsivo. A coleta usa `/1/user/{username}/listens`, páginas de 1.000, cursor `max_ts`, até 250 páginas. Valida timestamps, nomes, IDs, duração e mapeamentos. Sobreposição de fronteiras e deduplicação por identidade de listen evitam perda/duplicação; limite no mesmo segundo e metadados inválidos produzem aviso de incompletude. Não tratar coleta incompleta como período completo.

Recuperação de falhas transitórias de transporte/HTTP/JSON, respeitando indicações de espera. Uma coleta nova inválida não deve destruir o último relatório completo válido; preservar o período efetivamente exibido e distinguir período solicitado de dados disponíveis. Trocas de período invalidam execuções anteriores. Não exportar conteúdo incongruente durante enriquecimento de duração.

### 11.2. Histórico e armazenamento

Snapshots de histórico em IndexedDB `note-to-note-report-v4`, store `history`, com fallback em memória: até quatro snapshots completos, 20.000 listens por snapshot e validade de cinco minutos. Seleção por usuário e intervalo, reaproveitamento de período idêntico ou extensão do intervalo com nova consulta da sobreposição de duas horas. Revalidar histórico pois importações, correções e exclusões podem modificar períodos antigos. Só armazenar snapshots completos; não converter cache histórico em arquivo permanente do usuário nem supor sincronização entre dispositivos.

### 11.3. Análise de audições

Normalização e agrupamento por gravação/release com prioridade de identificadores válidos e fallback de identidade textual. Métricas contabilizam listens, artistas, gravações/faixas, lançamentos e cruzamento de catálogo, não necessariamente entidades idênticas entre fornecedores. Exibir limites de cobertura e identidade. A análise de sessões usa parâmetros de duas faixas e intervalo de 45 minutos. Classificação de álbum completo exige lista de faixas oficial utilizável e pelo menos 90% das faixas distintas reconhecidas em uma única sessão. Sem evidência suficiente, não declarar álbum completo; não somar sessões separadas para satisfazer a regra. Tipos de lançamento não são inferidos da quantidade de faixas ouvidas.

Interface: Visão geral, Artistas, Músicas, Álbuns, Topster. Métricas e gráficos de atividade, rankings compactos com contagem e detalhes, capas, dados de acervo, metodologia recolhível. Gêneros foram removidos; não voltar a consultar tags ou criar abas/gráficos de gênero implicitamente. Contagens podem aparecer antes da duração estar pronta; o tempo deve permanecer em estado de cálculo até sua consolidação. Rankings e exportações usam a mesma base final de duração.

### 11.4. Pipeline de duração

A unidade de armazenamento interno é milissegundo; o tempo agregado é apresentado em minutos. O cálculo representa soma de durações de gravações associadas aos listens, não cronômetro do tempo de escuta efetiva.

Ordem de resolução (R13 aprovada):

1. Duração válida já recebida no ListenBrainz (`duration_ms` ou `duration` convertido), agrupamento por identidade de gravação e reaproveitamento entre listens da mesma identidade.
2. Cache positivo local do Relatório e duração em metadados/listas de faixas já disponíveis; aproveitar também lookup completo no cache do serviço MusicBrainz.
3. Busca coletiva por MBID exato, priorizando gravações com mais reproduções pendentes. Até 120 gravações por fase coletiva, lotes de dez; apenas durações validadas são aceitas.
4. Fallback individual para até 120 identidades pendentes, priorizadas pela quantidade de listens, com MusicBrainz, Spotify quando habilitado/compatível e Deezer. Deduplicar chamadas e manter controle de frequência; Deezer tem fila serial separada na fase individual.
5. Consolidar ao terminar ou atingir orçamento remoto, estimando apenas durações ainda desconhecidas. Trabalhos opcionais de imagens/metadados podem continuar para enriquecer visual/cache de próxima execução, sem reabrir a duração consolidada.

Cache positivo `relatorio-duration-v4`, limite de 5.000 identidades, versão/formato preservados; sem expiração global indiscriminada. Cache negativo `relatorio-duration-misses-v4`, limite de 1.200 e TTL de 6 h para ausência conclusiva; falha transitória usa cooldown e não vira ausência permanente. `relatorio-release-tracklists-v4` guarda listas de faixas. Persistir resultados positivos em lotes e reaproveitar respostas válidas tardias sem contaminar relatório já consolidado. Particionamento e formato dos caches devem ser examinados antes de mudança; identidade incompatível não pode ser preenchida somente por título.

### 11.5. Orçamento de tempo e indisponibilidade

O orçamento de **30.000 ms** se aplica ao enriquecimento remoto crítico de duração, depois de coleta de histórico e etapas locais. Não é promessa de relatório integral em 30 s. A fase coletiva dispõe de até 20 s, ou 16 s se a maioria dos listens pendentes não tiver MBID utilizável. O orçamento restante é destinado a fallback individual. Até duas retentativas coletivas no total, no máximo uma por lote na R13; pausas longas ou falhas consecutivas suspendem fonte improdutiva. Limites e condições devem ser lidos nas funções de enriquecimento, não alterados arbitrariamente.

Classificar falhas de Spotify (autenticação, acesso, limite/cota quando demonstrado, indisponibilidade, ausência e incompatibilidade), incluindo falhas opacas do SDK. Não afirmar que toda falha Spotify é cota. Preservar o avanço de outras fontes quando um fornecedor falha. Pedidos em voo podem exceder prazo físico do transporte; ao expirar, a interface deve consolidar com os resultados válidos obtidos, sem aceitar alteração tardia de período antigo. Não confundir chamadas SDK com contagem de HTTP real. Não aumentar automaticamente concorrência ou contornar cooldown.

### 11.6. Estimativa adaptativa

Sejam `N` o total de listens válidos no período, `K` os listens com duração conhecida, `U=N-K` e `S` a soma em segundos das durações conhecidas. Cobertura = `K/N` (por reprodução, não por gravação distinta). A duração desconhecida por listen é:

- cobertura de pelo menos 50% e `K>0`: `S/K` segundos;
- cobertura inferior a 50%: 180 segundos (3 min);
- `U=0`: não há reproduções estimadas.

Total estimado em segundos = `S + U × duração estimada`. Dividir por 60 para minutos. Se não houver listens, o total é zero. A média pondera naturalmente gravações repetidas, porque soma durações por reprodução. Exibir quantidade conhecida, estimada, cobertura e método; não rotular o total como medida exata de tempo de reprodução efetiva. A fórmula é a aprovada e não deve mudar para melhorar artificialmente cobertura ou tempo.

### 11.7. Exportações

Wrapped: PNG único vertical de 1080 × 1920, período selecionado, capa dominante do álbum mais ouvido, métricas de tempo e reproduções, top cinco artistas e músicas. Sem gêneros. Paleta independente com prévia; Azul, Laranja, Verde, Roxo, Monocromático e Claro (somente exportação), inicializada segundo aparência atual do sistema. A prévia e escolha de paleta não devem provocar novas consultas de audições/duração. Exportar o resultado consolidado; falhas de imagem não podem trocar o período ou as contagens.

Topster: grades de álbuns, artistas ou faixas, opções de tamanho, legenda, contagem, espaçamento e fundos Escuro/Preto/Claro; não confundir opções com tema global ou paletas do Wrapped. Preservar limites de rasterização Desktop/Mobile e recursos disponíveis de salvar/copiar/abrir PNG. Pasta padrão `Exportacoes` quando há arquivos temporários. Limpeza temporária é ação explícita; não apagar exportações pessoais automaticamente. A disponibilidade de clipboard/download varia por plataforma.

### 11.8. Diagnósticos e referência de desempenho

A execução anual anterior da R13 em Obsidian, com cache aquecido, reuniu 6.251 listens e 1.985 gravações em cerca de 38,5 s, com cobertura final de 95,26%. O enriquecimento remoto utilizou cerca de 29,87 s de 30 s. São dados de uma execução aprovada, não benchmark independente da versão consolidada nem garantia para outros cofres, períodos ou caches. Registrar `totalMs`, coleta, cache, lote, individual, cobertura, contadores por fonte, cooldown, requisições efetivas e razão de encerramento ao investigar regressão. Contadores de etapas podem se sobrepor; não somar indiscriminadamente ou concluir cobertura a partir de número de chamadas. Não iniciar uma R14 ou nova otimização sem problema demonstrado e autorização.

## 12. Central de Descoberta — suspensa

A última fonte oficial histórica pode ser lida com `git show 7ba5c72:src/Central.md`. Pode continuar presente em cofres antigos; a atualização não a remove nem garante compatibilidade com as novas integrações. Não sugerir sua instalação como módulo atual.

Historicamente recomendava artistas, álbuns e faixas usando catálogo, referências, preferências, feedback, conhecidos, curtidos, Last.fm e Spotify. Os experimentos posteriores de migração/descoberta avaliaram MusicBrainz, similaridades e expansão por discografias. O desenvolvimento foi interrompido deliberadamente após a triagem de familiaridade da Fase 3, antes de completar a avaliação de audição dos candidatos desconhecidos. Reconhecer gosto e descobrir interesses novos não são a mesma tarefa; resultados exploratórios não autorizam calibração definitiva de algoritmo. Preservar protótipos, relatórios, testes e respostas que o mantenedor possui; não supor que todos estão neste repositório. Retomar somente com autorização e revisão própria, sem restaurar Last.fm como dependência ativa dos outros módulos.

## 13. Aparência e sistema visual

Consultar [docs/design-system.md](docs/design-system.md) para tokens, regras e composição visual exatos da implementação consolidada. A v1.4.0 compartilha o mesmo bloco `NTN APARÊNCIA` nos cinco módulos, mas cada nota permanece autossuficiente e com CSS isolado; não existe arquivo CSS externo obrigatório. Não mudar apenas um dos blocos compartilhados em uma alteração global.

| Valor persistido | Tema |
|---|---|
| `default` | Padrão Obsidian (claro/escuro e tema comunitário) |
| `blue` | Azul (fallback/padrão de configuração nova) |
| `orange` | Laranja |
| `green` | Verde |
| `purple` | Roxo |
| `mono` | Monocromático |

O valor fica em `appearance.theme` no JSON compartilhado. A base aprovada usa `Symbol.for("note-to-note.appearance.experimental")`, registro compartilhado com `WeakMap` por Vault, referências fracas a documentos e eventos de criação/modificação/exclusão/renomeação do arquivo de configuração. Atualiza notas abertas no mesmo cofre e preserva a aparência válida durante leitura parcial/falha de sincronização. Não há polling ou API musical necessária para trocar tema. O identificador técnico pode conter `experimental` por compatibilidade, sem implicar que a versão oficial seja beta. A sincronização do JSON entre dispositivos permite aplicar a preferência quando o arquivo for recebido; não comprova sincronização de localStorage ou cache.

Tokens `--ntn-ui-*` (bg, surface, raised, border, text, muted, accent, selected, cores semânticas), aliases locais legados, contraste, foco visível, responsividade por largura de janela/painel, estados desabilitados/loading/erro/vazio e movimento reduzido. Hierarquia editorial e métricas com serifadas conforme design system. Cada módulo mantém layout adequado à função; não impor a todos uma mesma navegação. Paletas de exportação são contratos separados. Testar tema nativo claro e escuro, temas fixos, telas estreitas, zoom, controles táteis, legibilidade de ações e modais.

## 14. Persistência, sincronização e privacidade

| Local ou chave | Finalidade |
|---|---|
| `Musicas/Sistema/Configuracoes.json` | Preferências, caminhos, contas e aparência; não distribuir preenchido |
| `Musicas/Sistema/NoteToNote-Instalacao.json` | Registro local de instalação; não substitui manifesto remoto nem hash dos bytes |
| `Musicas/Sistema/Template Album Musical.md` | Template de catalogação |
| `Musicas/Sistema/Backups/Note to Note/` | Backups de notas de módulos |
| `<configDir>/plugins/<id>/data.json` | Dados privados de plugins, incluindo tokens Spotify e configurações MediaDB/CataloguedAt |
| `ntn-musicbrainz-source-v1` | Fonte do serviço compartilhado no localStorage |
| `ntn-musicbrainz-cache-v1` / `ntn-musicbrainz-last-request-v1` | Cache e controle de frequência do serviço |
| `roleta-albuns-v03` | Preferências e estado compatível da Roleta |
| `roleta-albuns-duration-v14` / `roleta-albuns-links-v04` | Cache de duração e vínculos da Roleta |
| `central-scrobble-monitor-v126-stable` | Fila, sessões, preferências e diagnósticos do Monitor |
| `relatorio-musical-v30:*` | Período, aba, datas e preferências históricas do Relatório |
| `relatorio-musical-artists-v40` / `relatorio-musical-covers-v40` | Caches de artistas e capas |
| `relatorio-duration-v4` / `relatorio-duration-misses-v4` / `relatorio-release-tracklists-v4` | Durações, ausências conclusivas e tracklists |
| IndexedDB `note-to-note-report-v4` | Snapshots temporários de listens |
| `Musicas/Sistema/NoteToNote-Curtidos.json`, `Musicas/Central/Feedback.md` e chaves `central-descoberta-*` | Dados históricos da Central; preservar sem interpretar como integração ativa |

Lista de contratos relevantes, não inventário exaustivo de todos os caches. Confirmar leitores/escritores e eventual particionamento por usuário antes de migrar ou limpar qualquer chave. O Vault contém arquivos sincronizáveis; localStorage, IndexedDB e memória não são automaticamente sincronizados com Markdown/JSON do cofre. O serviço deve ser preparado em cada ambiente onde a fonte local não estiver instalada. Não copiar tokens entre aparelhos implicitamente. Nunca distribuir JSON pessoal, credenciais, chaves Last.fm legadas, tokens ListenBrainz/Spotify, segredos, backups privados, listas de audição ou dados de preferências. Diagnósticos públicos devem remover credenciais, headers, URLs com segredo e dados pessoais não necessários.

## 15. Instalação, atualização e integridade

### 15.1. Instalação limpa

1. Habilitar DataviewJS e abrir `Instalador.md` como nota no Obsidian.
2. O bootstrap consulta `releases/latest` do GitHub, baixa `manifest.json`, seleciona `configuracoes` e verifica contrato e asset (tamanho/hash e conteúdo utilizável).
3. Solicitar confirmação, criar backup se a nota de destino existir e instalar Central de Configurações em `Musicas/Sistema/Configurações.md`.
4. Abrir a Central, seção **Módulos e atualizações**, verificar a release e instalar módulos desejados; preparar MusicBrainz no fluxo de serviço compartilhado.
5. Configurar ListenBrainz e integrações opcionais; reabrir módulos já abertos antes da instalação do serviço; reiniciar quando indicado.

O bootstrap instala apenas a Central. A Central gerencia módulos/serviço, não instala notas pessoais de álbuns como parte da release. SHA-256 verifica correspondência com os bytes declarados no manifesto; não é assinatura digital independente. Backup de módulo não substitui backup do cofre.

### 15.2. Migração de v1.3.1 e instalações experimentais

O gerenciador v1.3.1 exige seis componentes e rejeita o novo manifesto. O procedimento obrigatório é **executar o Instalador primeiro**, confirmar backup da Central antiga, instalar V2.7.0, abrir a nova Central e só então atualizar os demais módulos/serviço. A consolidação relata teste simulado bem-sucedido do instalador v1.3.1 com o manifesto novo, porque ele seleciona apenas Configurações. A versão consolidada do instalador acrescenta fallback de transporte Obsidian e correção de checagem de plataforma no fallback SHA-256. Não alterar destino, backups ou seleção estável sem necessidade.

Instalações experimentais: executar igualmente o Instalador primeiro se a Central ainda for experimental, mesmo exibindo 2.7.0. O bootstrap pode substituir conteúdo da mesma versão mediante confirmação/backup; a oficial reconhece as exceções Monitor 1.31.0 → 1.4.0 e MusicBrainz 1.5.0 → 1.0.0, e diferenças de bytes com a mesma versão. Reiniciar Obsidian quando a instância antiga do serviço estiver ativa. Manter JSON, notas, avaliações e dados locais. Não documentar o processo de múltiplos arquivos como transação atômica de rollback integral sem prova; rollback de fonte do serviço e backups de notas são garantias distintas.

O novo gerenciador aceita manifestos antigos contendo Central de Descoberta, mas o manifesto oficial v1.4.0 não a exige. A atualização não exclui notas antigas. Não restaurar dependência Last.fm para manter uma nota legada em funcionamento.

### 15.3. Empacotamento e publicação

Após alterações autorizadas, a partir da raiz do repositório consolidado:

```sh
node --test tests/*.test.cjs
node tools/release.cjs --write-manifest
node tools/release.cjs
node tools/release.cjs --output <diretorio-de-release>
```

Comandos registrados pelo relatório de consolidação (verificar CLI final antes de uso). Gerar tamanho e SHA-256 a partir dos bytes finais de `src/`, após toda alteração de código. O empacotador deve selecionar somente os sete arquivos públicos, com os mesmos bytes do repositório. Não incluir Central.md, backups, betas, dados privados, changelog ou outros arquivos na pasta oficial de distribuição. A edição de documentação fora dos assets não exige alterar hash de um módulo. Mudanças em quebra de linha dos assets exigem regeneração. Conferir nomes e hashes antes do upload.

`releases/latest` ignora releases marcadas como pré-release. Publicação de teste não será automaticamente encontrada pelo fluxo oficial. Para testar sem expor a usuários estáveis, usar mocks/cofre isolado e um mecanismo de teste explícito; não alterar o endpoint de produção para apontar a betas. Após publicação estável autorizada, confirmar descoberta do manifesto e download dos sete anexos pelo endpoint oficial. Preservar histórico Git, tags e referências; não realizar commit, push, merge ou publicação sem autorização explícita.

## 16. Auditoria dos arquivos auxiliares e política de histórico

Os caminhos históricos abaixo são relativos ao commit `7ba5c72`. Consulte-os com `git show 7ba5c72:<caminho>`.

| Referência histórica | Conteúdo |
|---|---|
| `betas/` | Fontes, snapshots e backups de releases anteriores. |
| `src/Central.md` | Última fonte oficial da Central de Descoberta anterior à suspensão. |
| `docs/central-beta-validacao.md` e `docs/promocao-e-padronizacao.md` | Validação da Central antiga e auditoria da promoção visual anterior. |
| `docs/references/manifest-v1.2.1.json` | Manifesto histórico. O empacotador usa o contrato da v1.4.0. |
| `tools/release-source.cjs` | Transformações da promoção anterior. |
| `tests/central-*.cjs`, `tests/fixtures/` e `tests/roleta-beta.test.cjs` | Suítes e fixtures de funcionalidades antigas. A suíte atual verifica no código oficial os comportamentos da Roleta que continuam válidos. |

Na árvore consultada não havia `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/README.md` ou workflows de publicação. Não criar documentação redundante sem necessidade. `contexto.md` é a orientação principal de manutenção. Consultar os READMEs históricos pelo Git.

## 17. Validação e pendências

O relatório de consolidação registra cinco notas DataviewJS, instalador, JavaScript do serviço e JSON validados; igualdade dos cinco runtimes de aparência; 68 testes locais aprovados; 17 cenários simulados de regressão da R13 aprovados; verificação dos sete assets por tamanho e SHA-256; e preservação do histórico Git. Não houve validação independente desses resultados nesta revisão documental, nem execução real nova das APIs no Obsidian. Os números da R13 são evidência anterior à consolidação.

Checklist antes da publicação (cofre de teste, sem credenciais nos logs):

- Instalação limpa e migração real da v1.3.1 pelo Instalador; preservação de JSON, notas, avaliações e caminhos personalizados.
- Migração de instalação experimental com mesma versão/bytes diferentes, serviço anterior ativo e reinício; integridade, backups e recuperação diante de falha.
- Ativação do MusicBrainz em cada contexto Desktop/Mobile; checar funções, fila, cache e ausência de instâncias concorrentes indevidas.
- Catálogo, filtros, cadastro manual/MediaDB e CataloguedAt; sorteio local/Spotify, duração com limites ausentes/parciais e animação; Monitor, agrupamento, fila e respostas inválidas.
- Relatório em períodos curtos/longos, cache frio/quente, troca de período, cobertura e estimativa, falhas de fornecedor, rankings consistentes, Wrapped/Topster e exportações.
- Temas em painéis estreitos, tema nativo claro/escuro, contraste, controles táteis e sincronização da configuração.
- Usar o empacotador atual e conferir as referências aos arquivos históricos no Git.
- Verificar manifesto e bytes finais, revisar Git diff/status, não incluir dados privados, publicar somente com autorização. Após release estável, testar descoberta e download oficiais.

## 18. Regras de manutenção e orientações para IAs

1. Ler este contexto e o código relevante antes de alterações; consultar README, manifesto e design system quando aplicáveis. Não depender apenas de conversas anteriores.
2. Preservar funcionalidades aprovadas, dados, chaves e contratos. Não restaurar Central, gêneros ou ajustes adaptativos por engano; não criar novo redesign ou otimização sem solicitação.
3. Identificar causa antes de corrigir. Distinguir erro de autenticação, cota, rede, dados inválidos, incompatibilidade de metadados e ausência legítima. Não ocultar falhas atrás de listas vazias ou duração inventada.
4. Preferir a menor alteração suficiente. Não reescrever módulos completos ou adicionar dependências sem justificativa. Não modificar outros módulos incidentalmente.
5. Em identidade musical, validar IDs e metadados; não inventar correspondências, áudio, datas ou resultados. Em duração, manter metodologia e cobertura explícitas.
6. Respeitar limites de provedores, fila, cache, cancelamento, deduplicação e cooldown. Não contornar rate limiting com chamadas independentes.
7. Não renomear estados legados apenas por estética ou número de versão. Antes de migração, examinar leitores/escritores, backups, usuários e compatibilidade.
8. Em aparência, manter escopo CSS, blocos compartilhados consistentes, acessibilidade, estados de erro e responsividade. Preservar regras funcionais e paletas de exportação separadas.
9. Testar regressões e casos de falha com mocks quando apropriado. Identificar claramente testes simulados, estáticos e reais. Não apresentar benchmark de outra execução como garantia.
10. Preservar snapshots, documentação histórica e arquivos pessoais. Não alterar hashes históricos; regenerar somente manifesto atual quando assets mudarem.
11. Informar diagnóstico, arquivos alterados, testes, limites e pendências. Se não houver evidência suficiente, documentar incerteza e solicitar logs sem segredos quando necessário.
12. Não publicar credenciais, histórico privado ou configurações preenchidas. Não executar migrações destrutivas sem autorização e backup.
13. Não fazer commit, push, merge, tag ou release sem autorização explícita do mantenedor. Não promover experimentos automaticamente. Antes de distribuir, confirmar versão, integridade e os sete assets oficiais.

**Princípio central:** conservar o ecossistema funcional, coerente e fácil de manter. A v1.4.0 é uma consolidação aprovada, não ponto de partida para novas alterações de comportamento sem uma necessidade concreta.
