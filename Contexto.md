# Contexto técnico do Note To Note

## 1. Finalidade e fontes de referência

Este documento orienta manutenção e desenvolvimento sem depender do histórico
de conversas. Leia-o antes de alterações significativas. O código local da
branch `dev` é a referência desta revisão de **08/12/2026**. Para instalação,
consulte também o [README](README.md); suas instruções da distribuição oficial
não significam que as alterações locais já tenham sido publicadas.

A adaptação foi motivada pelas mudanças na API do Last.fm relatadas pelo
mantenedor. A migração implementada abrange Configurações, Monitor e Relatório,
com um serviço compartilhado MusicBrainz. Não atribua ao projeto uma migração
completa: Central de Descoberta e Roleta ainda mantêm suas integrações anteriores.
Este registro não verifica nem especifica quais alterações externas do Last.fm
ocorreram; descreve o motivo informado e as mudanças comprovadas no código.

| Componente alterado | Versão local | Estado |
| --- | --- | --- |
| Configurações | 2.7.0 | Considerada finalizada pelo mantenedor; revisão atual remove controles manuais MusicBrainz e movimentação de módulos antigos. |
| Monitor | 1.4.0 | Catalogação/capas aprovadas na etapa anterior; novas audições reais ainda são necessárias para confirmar a detecção no dispositivo. |
| Relatório | 4.0.0 | Considerado finalizado pelo mantenedor após ajustes de artistas, imagens, gêneros e navegação. |
| MusicBrainz compartilhado | 1.3.0 | Serviço complementar utilizado por Monitor e Relatório. |

A comparação com a `main` está em [Changelog.md](Changelog.md). Na consulta desta
revisão, seu manifesto identifica a distribuição 1.3.1. O manifesto local mantém
1.3.2 durante a preparação; seu campo `channel: stable` é contrato da ferramenta,
não evidência de publicação. Versão geral, versão de módulo e chave de estado
persistido são conceitos diferentes. Consulte também [docs/CHANGELOG.md](docs/CHANGELOG.md).

Trabalhe exclusivamente em `dev` nesta etapa. Não altere `main`, crie branches,
faça merge ou publique releases sem autorização. Revisões locais não atualizam
os anexos de uma release nem os cofres dos usuários.

## 2. Visão geral e ambiente de execução

Note To Note é um ecossistema musical dentro de um cofre do **Obsidian**. Organiza
notas de álbuns, avaliações, descobertas, sorteios, histórico de audições e
relatórios. Não é um aplicativo independente nem um plugin monolítico.

Os seis módulos são notas Markdown com blocos `dataviewjs`: o Dataview executa
JavaScript que lê o cofre e monta interfaces no DOM. O código utiliza objetos
como `dv`, `dv.app`, `app`, APIs do Vault, comandos de plugins e APIs do ambiente
Obsidian. Abrir os arquivos em um visualizador Markdown comum ou executar o
conteúdo diretamente em Node.js não reproduz o ambiente funcional.

Obsidian e Dataview com consultas JavaScript habilitadas são requisitos de
execução. ListenBrainz, MusicBrainz/Cover Art Archive, Last.fm, Spotify API,
MediaDB, Deezer, Meta Bind e CataloguedAt têm papéis distintos; não devem ser classificados coletivamente como obrigatórios
para todas as funções. O projeto atende Desktop e Mobile, sujeito às versões
dos plugins, às permissões e às APIs disponíveis em cada dispositivo.

Na arquitetura adaptada, ListenBrainz fornece o histórico; MusicBrainz identifica
e enriquece entidades; Cover Art Archive fornece capas ligadas a MBIDs. Spotify
e Deezer complementam imagens e metadados; o cofre/MediaDB mantém o catálogo.
Esses provedores secundários não são requisitos para as estatísticas básicas
do Relatório. Falha externa e histórico vazio são estados distintos.

## 3. Estrutura do repositório e distribuição

```text
note-to-note/
├── README.md, Contexto.md, Changelog.md
├── Instalador.md, manifest.json
├── src/
│   ├── Central.md, Configuracoes.md, Diario.Musical.md
│   ├── Monitor.md, Relatorio.md, Roleta.md
│   └── MusicBrainz.js        # recurso compartilhado, não um sétimo módulo
├── betas/                  # duas Betas ativas, snapshots e backups imutáveis
├── tests/                  # lógica, sintaxe e contratos com mocks
├── tools/                  # preparo e validação da distribuição
└── docs/                   # CHANGELOG.md, design system, validação e referências
```

`src/` representa o código-fonte versionado. Sua inclusão não muda a origem dos
downloads: o bootstrap e o gerenciador continuam consumindo **anexos de GitHub
Releases**, sem ler `src/`. Alterar um arquivo nessa pasta não atualiza
automaticamente os cofres dos usuários nem publica uma release.

### Mapeamento do manifesto local na dev

| Arquivo distribuído e versionado em `src/` | Módulo | Versão | Nota instalada, relativa ao cofre |
| --- | --- | --- | --- |
| `Configuracoes.md` | Central de Configurações | 2.7.0 | `Musicas/Sistema/Configurações.md` |
| `Central.md` | Central de Descoberta Musical | 1.9.0 | `Central.md` |
| `Diario.Musical.md` | Diário Musical | 1.5.0 | `Diário Musical.md` |
| `Monitor.md` | Monitor ListenBrainz → MediaDB | 1.4.0 | `Monitor.md` |
| `Roleta.md` | Roleta Musical | 1.3.0 | `Roleta.md` |
| `Relatorio.md` | Relatório Musical | 4.0.0 | `Relatório.md` |

O manifesto também possui `sharedAssets`: `MusicBrainz.js` 1.3.0, com tamanho,
SHA-256 e `storageKey: ntn-musicbrainz-source-v1`. Seu destino é o armazenamento
local do dispositivo, sem uma nota ou arquivo JavaScript obrigatório no cofre.

Preserve os nomes dos anexos, inclusive pontos, ausência de acentos e caixa.
Os nomes das notas instaladas são outro contrato. No manifesto, apenas
`configuracoes` tem `required: true`; isso não significa que os outros módulos
não tenham requisitos próprios quando executados.

## 4. Arquitetura e responsabilidades

### 4.1. Central de Configurações — `src/Configuracoes.md`

A versão 2.7.0 lê e salva `Musicas/Sistema/Configuracoes.json`, mantendo
`schemaVersion: 1`. O contrato atual é:

```json
{
  "schemaVersion": 1,
  "paths": {
    "musicRoot": "Musicas",
    "central": "Musicas/Central",
    "feedback": "Musicas/Central/Feedback.md"
  },
  "listenbrainz": {"enabled": false, "username": "", "token": ""},
  "integrations": {"spotifyEnabled": true, "mediaDbEnabled": true},
  "preferences": {"language": "pt-BR"}
}
```

Novas instalações começam com ListenBrainz desativado e usuário vazio. O teste
usa o perfil público, sem exigir token. O token salvo não é exibido: campo vazio
preserva o valor e existe remoção explícita. Campos legados/desconhecidos, inclusive
`lastfm`, são preservados ao carregar/salvar, mas não há mais formulário Last.fm.
Isso não migra automaticamente os consumidores antigos. JSON inválido bloqueia
a gravação para evitar sobrescrever a configuração que não pôde ser lida.

Spotify reutiliza o plugin `spotify-api` e `window.spotifysdk`, sem outro OAuth.
A interface mostra o estado real e uma ação principal; credenciais/instruções
ficam recolhidas. Ter tokens salvos não equivale a conexão validada.
Permanecem preparação do MediaDB/template, CataloguedAt, diagnóstico e backups
de configuração de plugins. Meta Bind continua necessário ao slider do template.

O gerenciador consulta anexos da release estável, valida manifesto, UTF-8,
tamanhos e SHA-256, compara versões/conteúdos e confirma alterações com o usuário.
Módulos existentes recebem backup. Uma falha de escrita interrompe os seguintes;
não há rollback integral de todos os módulos já gravados.

O serviço MusicBrainz é sincronizado pelo mesmo fluxo de instalação/atualização,
com validação de contrato/versão e restauração da fonte/API anteriores se sua
instalação falhar. A interface não possui card, botão de preparo nem importador
manual MusicBrainz. O diagnóstico ainda informa disponibilidade/versão.
Foi removida a rotina de mover módulos antigos para a raiz. A leitura de destinos
legados no manifesto permanece para compatibilidade, sem movimentar notas.

### 4.2. Central de Descoberta — `src/Central.md`

Combina fontes musicais, catálogo, preferências e feedback para recomendar
artistas, álbuns e faixas. O pipeline explícito é: fontes → candidatos →
normalização → exclusões → pontuação → diversidade → Spotify → resultados.
Há descoberta personalizada, busca manual, curtidos e itens conhecidos.

O código usa Last.fm para buscas, similares, tags, álbuns e enriquecimento de
perfil, e `window.spotifysdk`, fornecido pela integração Spotify, para buscas,
resolução de resultados e operações da biblioteca. A chave Last.fm é necessária
para as chamadas `lastfm`; operações Spotify exigem SDK e autenticação. Não
prometa descoberta integral offline ou sem essas integrações. Ler preferências
e coleções locais é uma capacidade diferente de obter novas recomendações.

O catálogo e a biblioteca Spotify são utilizados para excluir itens já possuídos,
com normalização de edições equivalentes em partes do pipeline. Feedback em
Markdown participa das preferências; curtidos são uma coleção própria em JSON.

Desde a 1.8, **Já conheço** registra familiaridade com artistas, álbuns e faixas, pode
ser pesquisado e desfeito e evita novas recomendações correspondentes, incluindo
tratamento de edições equivalentes de álbuns. Não exige catalogação no MediaDB
nem salvamento no Spotify. Não é curtida, feedback negativo ou bloqueio de
artistas semelhantes. `knownItems` pertence ao estado em `localStorage`, separado
da coleção de curtidos e do arquivo de feedback. A release informa expressamente
que não há sincronização automática dessas marcações entre dispositivos.

Na 1.9.0, configuração/resultados são etapas separadas e os modos Familiar,
Equilibrado e Exploratório possuem prioridades distintas. Referências homogêneas
na busca manual retornam o mesmo tipo; mistas admitem complemento. O perfil usa
avaliações regularizadas por artista e sinais por álbum, Curtidos e feedback efetivo.
Tags úteis/Last.fm são aproximações, não descritores de áudio verificados. O histórico
exclui repetições; posse e bloqueios continuam regras independentes do modo.
Feedback repetido não acumula preferências; nota do Diário domina feedback fraco.
Resolução Spotify valida artista/título/edição e rejeita ambiguidades, separando
rejeição normal de falha de API. Pode haver menos de seis resultados com evidência.
DEBUG vem desativado e expõe contadores/proveniência sem credenciais. Estado usa
`central-descoberta-v19-beta3-ui`, lê o legado beta e `central-descoberta-v12` como
fallback, sem apagar a chave antiga. JSON de Curtidos e feedback Markdown não mudam.

### 4.3. Diário Musical — `src/Diario.Musical.md`

Consulta e organiza os álbuns com busca por álbum/artista/ano, ordenação,
estatísticas e filtros, incluindo nota, scrobbles e tempo de catalogação.
Lê o diretório de músicas do JSON compartilhado; sem configuração utilizável,
mantém `Musicas` e registra aviso em caso de erro de leitura.

A seleção inicial usa `dv.pages()`, restringe o caminho ao diretório de músicas,
aceita `type === "musicRelease"` **ou** a tag `mediaDB/music/Album` e exclui
arquivos com `template` no nome. Essa regra não deve ser generalizada como a
regra de catálogo de todos os módulos.

Permite acionar catalogação pelo MediaDB e também criar notas manualmente sem
ele. No cadastro manual, título e artista são obrigatórios no formulário;
ano e imagem são opcionais. Isso não estabelece obrigatoriedade universal de
todos os campos das notas existentes. A criação manual inicializa
`personalRating: 0` e `scrobbles: 1`, mas não grava `cataloguedAt`: espera o
plugin complementar para esse campo. A consulta local e o cadastro manual não
fazem do Last.fm ou Spotify um requisito universal do Diário.
Na v1.5.0, o cabeçalho mostra estatísticas e a interface pode destacar o álbum
catalogado mais recentemente e até cinco notas válidas com maior avaliação.
A biblioteca alterna entre lista e capas; busca, filtros e ordenação continuam
operando sobre o mesmo catálogo, sem salvar o modo de visualização ou os destaques.

### 4.4. Monitor Musical — `src/Monitor.md`

A versão 1.4.0 consulta `GET /1/user/{username}/listens` do ListenBrainz, usando
a integração habilitada e o usuário das Configurações. Consultas públicas não
enviam o token opcional. Respeita os caminhos e controles de integração existentes.
Não lê nem altera `scrobbles` das notas do catálogo.

A consulta automática ocorre a cada 45 segundos. A primeira coleta considera
72 horas; as seguintes preservam cursor e IDs processados com sobreposição para
deduplicação. Páginas têm até 1.000 reproduções. Retentativas são limitadas e
falhas de HTTP/rede/JSON são distintas de uma resposta válida vazia. O diagnóstico
conserva a última falha com sua data; isso pode coexistir com a consulta atual OK.
Zero novos listens, com consulta OK, pode significar que os dados já foram lidos.

Sessões exigem duas faixas distintas e intervalo máximo de 45 minutos. Um buffer
persistido de audições recentes permite combinar faixas de consultas diferentes,
inclusive as ainda inelegíveis. Limites: 72 horas e até 6.000 faixas no buffer.
A fila não é reconstruída apenas com os scrobbles inéditos da última consulta.

A reconciliação procura a nota no catálogo mesmo sem novos listens. Transfere o
item da fila para sessões catalogadas persistidas, preservando capa, MBIDs,
contagens, datas e caminho. A migração é aditiva e idempotente, mantendo a chave
`central-scrobble-monitor-v126-stable`, cursor, IDs e fila legados. Sessões
catalogadas recentes têm retenção de 72 horas e limite de 1.000 registros; uma
transferência legada recebe essa janela a partir de sua transferência. A fila
pendente não é eliminada por esse prazo.

A visualização de catalogados agrupa por nota do MediaDB, sem apagar as sessões
individuais. Soma scrobbles e conta faixas distintas conhecidas; não soma como
faixas distintas contagens legadas sem títulos. O casamento considera MBID de
release/release-group e título/artista/convenção de nome, preservando conflitos
entre identificadores e diferenças de edição. Capas locais podem ser reutilizadas.

O enriquecimento reutiliza MusicBrainz/Cover Art Archive, depois Deezer e Spotify
quando aplicável, com conferência de identidade/edição. Dados melhores atualizam
itens existentes sem duplicá-los nem descartar capa válida. Capas pendentes são
retentadas mesmo sem novas audições, com intervalo de 15 minutos. Há diagnósticos
distintos para serviço indisponível, MBID ausente, falta de capa frontal, URL
inválida, HTTP/rede e imagem inacessível no dispositivo. Não há botão de teste
de provedores.

A ação de catalogar abre o comando Music Release do MediaDB e tenta preencher
a busca. O usuário confirma a nota; falhas de comando/modal/campo são informadas.
Monitor e Relatório compartilham a fila ListenBrainz em memória no dispositivo
(`__ntnListenBrainzRequests`) para espaçar requisições concorrentes.

### 4.5. Roleta Musical — `src/Roleta.md`

Sorteia álbuns com filtros combináveis e modos **Aleatório** e **Surpresa**.
Cruza o catálogo local com a biblioteca Spotify conforme o modo de catálogo;
fora do modo catalogado, o código exige carregar a biblioteca Spotify.
Last.fm é usado para tags de gêneros e fallback de duração; não classifique
essa dependência como necessária para qualquer sorteio local sem esses recursos.
Filtros incluem metadados como notas, gêneros, tempo de catalogação e duração;
confira `applyFilters` para a combinação exata de cada tarefa.

A 1.1 adiciona animação de prévias, desaceleração, revelação e efeitos sonoros.
O vencedor é escolhido antes de `animateDraw`; a sequência de capas é visual.
Pular a animação não deve alterar o resultado. O código também considera
movimento reduzido e quantidade de candidatos. O modo Surpresa usa ponderação
moderada por raridade de artista/gênero sem excluir candidatos nessa etapa;
gênero desconhecido não deve ser transformado em gênero raro. Preserve seleção,
filtros e estados de erro ao alterar apresentação.

Na 1.2.0, a Roleta separa configuração/resultado, mantém histórico consultável
apenas na sessão e oferece ajustes para o próximo sorteio concluído. Mais parecido,
Outro gênero, Outra sonoridade e Mudar ambos usam relações de tags com dimensões
separadas e ponderação probabilística; nenhum ajuste é ignorado por exploração
aleatória. Evidências parciais/desconhecidas recebem prioridade menor, mas continuam
elegíveis. Diagnóstico usa categorias de afinidade, sem alegar medição objetiva de
áudio. IDs/edições equivalentes ajudam a evitar repetição até esgotar os elegíveis.
Reiniciar sessão não altera o catálogo ou preferências persistidas. Filtros, Surpresa,
áudio, animação, pular, caches e a chave `roleta-albuns-v03` permanecem compatíveis.
Na 1.3.0, o limite de nota é informado em campos numéricos mínimo/máximo, na escala
de 1 a 10 em passos de 0,5. A ativação segue pelo checkbox; o intervalo e o critério
inclusivo de `applyFilters` não mudam.

### 4.6. Relatório Musical — `src/Relatorio.md`

A versão 4.0.0 elimina a dependência do Last.fm para histórico, metadados e
imagens. Usa ListenBrainz público com a configuração compartilhada; integração
desativada ou usuário ausente direciona às Configurações. Não pede credenciais
nem envia token nas consultas públicas. Spotify e MediaDB respeitam as preferências;
MusicBrainz e Deezer são complementares. Estatísticas básicas funcionam sem eles.

O formato interno normaliza `artist`, `album`, `name`, `uts`, `image`,
`durationMs`, `durationSource`, `listenId`, MBIDs de recording/release/release-group,
`artistMbids` e `spotifyId`. O motor estatístico não depende do formato bruto da API.
A coleta respeita períodos personalizados, `max_ts` exclusivo, sobreposição de um
segundo e deduplicação por identidade, preservando repetições legítimas. Há até
250 páginas de 1.000 itens. Mais de 1.000 eventos no mesmo segundo, paginação sem
avanço ou interrupção geram aviso de incompletude; dados parciais não são cacheados
como definitivos. HTTP 429/5xx têm retentativas controladas; falha não vira histórico vazio.

O carregamento renderiza os dados principais antes do enriquecimento. Respostas
assíncronas antigas não substituem o período atual. As consultas complementares
priorizam até 24 tracklists, 120 identidades de duração, 60 capas, 60 artistas para
gêneros e 30 fotografias. Esses limites e falhas externas podem deixar dados ausentes.

Sessões mantêm duas faixas e intervalo de 45 minutos. Uma sessão completa exige
90% de uma tracklist confiável na mesma sessão, sem somar sessões diferentes.
Release, release-group e recording são distintos; deluxe, remasterizações e
multidiscos não recebem automaticamente a tracklist padrão. Sem identificação
suficiente, a cobertura fica desconhecida. Posições com títulos/gravações repetidos
são tratadas conservadoramente.

O tempo de escuta é sempre estimado: duração ListenBrainz válida, MusicBrainz,
Spotify/Deezer e, por último, 180 segundos. Cache por identidade evita consulta
por reprodução. A interface/exportação distingue duração conhecida e estimada
e informa cobertura; uma faixa registrada não comprova execução integral.

O ranking separa colaboradores em participações individuais, preservando o texto
original nas faixas/álbuns e nomes oficiais identificados nos créditos estruturados.
Uma reprodução continua sendo um evento. Gêneros dividem seu peso entre os
colaboradores/categorias válidas; Sem gênero identificado permanece no denominador.
MusicBrainz fornece gêneros/tags e Spotify pode complementar quando esses campos
existirem. Não inventar gêneros nem ocultar a parcela desconhecida.

Capas combinam acervo, Spotify, Deezer e CAA conforme identidade/disponibilidade;
URLs inválidas ou que falham permitem tentar outra fonte. Fotografias Spotify
usam créditos identificados, relações MusicBrainz ou busca exata e única. URLs
são obtidas do SDK, não construídas por hash. Sem fotografia, a capa do álbum
mais ouvido pode aparecer como fallback identificado. O link textual Spotify
não aparece abaixo dos artistas; a fotografia pode manter o acesso ao perfil.

Permanecem Visão geral, Evolução musical, rankings, gêneros, períodos, sessões,
Wrapped, Topster, prévias, personalizações, PNG, cópia e compartilhamento.
A pedido do mantenedor, Acervo e Insights deixaram de ser abas; análise local
continua nos cálculos/exportações. Dia e horário de maior atividade ficam no
quadro Padrões de escuta da Visão geral. Preferências antigas dessas abas passam
para `overview`; opções Topster são preservadas na chave `relatorio-musical-v30`.
Exportações identificam ListenBrainz como fonte e mantêm alta resolução/limites
mobile. Arquivos temporários em `Exportacoes` têm limpeza explícita.

### 4.7. Plugin complementar CataloguedAt

Registra `cataloguedAt` na criação de novas notas Markdown na pasta monitorada.
É um plugin separado das seis notas, identificado como
`catalogued-at-system-date`. O manifesto de distribuição dos módulos não contém
um sétimo componente CataloguedAt.

`Configuracoes.md` inclui os arquivos do instalador desse plugin codificados
em base64 (`cataloguedFiles`), com manifesto do plugin 3.1.0. Esse conteúdo
**já faz parte dos bytes oficiais da Central** e permanece intacto. Não foi
extraído nem adicionado um plugin independente a `src/`. Para alterar sua lógica
ou afirmar detalhes sobre suporte a pastas configuráveis, examine separadamente
o payload efetivamente instalado e suas configurações; não deduza que mudar
`paths.musicRoot` atualiza automaticamente o plugin.

### 4.8. Serviço compartilhado — `src/MusicBrainz.js`

O asset 1.3.0 expõe `globalThis.NoteToNoteMusicBrainz`. Não é uma nota DataviewJS,
um plugin novo ou um sétimo módulo. Configurações armazena seu código validado em
`localStorage["ntn-musicbrainz-source-v1"]`; Monitor e Relatório podem inicializá-lo
diretamente dessa fonte com o transporte `requestUrl` do Obsidian, sem abrir
Configurações após cada reinicialização. A preparação continua necessária em cada
dispositivo, pelo instalador de módulos e por uma release que distribua o asset.
Somente baixar ou copiar o arquivo no cofre não registra sua fonte nesse armazenamento.

Contrato: `version`, `searchArtists`, `searchReleases`, `searchReleaseGroups`,
`searchRecordings`, `lookupArtist`, `lookupRelease`, `lookupReleaseGroup`,
`lookupRecording`, `identifyAlbum`, `matchRelease`, `resolveRelease`, `resolveListen`,
`coverArt`, `normalizeName` e `artistCredits`. `resolveListen` retorna gravação,
resolução de lançamento e identificação do álbum; `coverArt(mbid, kind)` distingue
release/release-group e retorna `available`, `front` e `images`, incluindo thumbnails.
Ausência de frente aprovada/404 não equivale a falha HTTP/rede. Não confundir MBIDs
de artistas, gravações, lançamentos e grupos de lançamento.

A expansão 1.3.0 acrescenta gêneros/tags aos lookups e deduplica requisições
simultâneas por URL, preservando os métodos anteriores. O Monitor aceita 1.x
compatível desde 1.2.1; o Relatório requer os métodos de enriquecimento esperados.
A camada concentra o espaçamento de pelo menos um segundo entre chamadas e o
cache por URL, limitado a 300 entradas/30 dias. Ausência de capa expira em 15 minutos.
Falhas de escrita de cache não interrompem os consumidores. Não duplique esse
serviço dentro de cada módulo nem crie outro instalador/OAuth para o Relatório.

## 5. Dados, persistência e privacidade

### Notas de álbuns

O cofre é o armazenamento principal do catálogo. As notas podem conter `type`,
`title`, `artists`, `year`, `image`, `personalRating`, `scrobbles` e
`cataloguedAt`, além de metadados trazidos pelo MediaDB. Campos ausentes são
tratados de forma diferente por cada consumidor. No Diário, `cataloguedAt`
espera `DD-MM-YYYY` e valida a data; notas sem data válida ficam fora do filtro
temporal. A Roleta também reconhece variantes de nomes de campos. Consulte as
funções de leitura antes de migrar propriedades ou impor um schema universal.

O significado de `scrobbles` no frontmatter não equivale automaticamente ao
histórico remoto de reproduções. O Monitor não o mantém atualizado. Uma rotina de
relatório que conta audições e um filtro do Diário que lê a propriedade local
podem usar fontes diferentes.

### Arquivos e estado local confirmados

| Local/chave padrão | Responsabilidade e cuidado |
| --- | --- |
| `Musicas/Sistema/Configuracoes.json` | Configuração compartilhada, caminhos, perfil ListenBrainz/token opcional e preferências; pode preservar campos Last.fm legados. Não distribuir preenchido. |
| `Musicas/Sistema/NoteToNote-Instalacao.json` | Registro local com versão, hash, release e caminho de módulos; não é o manifesto remoto. |
| `Musicas/Sistema/NoteToNote-Curtidos.json` | Coleção de curtidos da Descoberta; formato atual tem `version: 2`, `items` e `albums` para compatibilidade. |
| `Musicas/Central/Feedback.md` | Eventos de feedback usados pela Descoberta; caminho configurável. |
| `Musicas/Sistema/Template Album Musical.md` | Template preparado pela Central para o fluxo de catalogação. |
| `Musicas/Sistema/Backups/Note to Note/` | Backups das notas de módulos antes de substituição. |
| `<configDir>/plugins/<id>/data.json` e backups | Dados dos plugins, incluindo configuração e tokens Spotify; `configDir` costuma ser `.obsidian`. |
| `localStorage["central-descoberta-v12"]` | Preferências de interface, recomendações/históricos limitados e `knownItems`; não confundir com curtidos em JSON. |
| `localStorage["central-scrobble-monitor-v126-stable"]` | Fila, cursor, IDs processados, buffer de faixas, sessões catalogadas/ignoradas, preferências e diagnósticos do Monitor. |
| `localStorage["roleta-albuns-v03"]` | Escolhas da Roleta; há caches separados de duração, vínculos e gêneros. |
| `localStorage["relatorio-musical-v30"]` | Período, aba, datas e opções Topster preservados. |
| IndexedDB `note-to-note-report-v4` | Histórico normalizado por usuário/período: quatro snapshots completos, até 20.000 reproduções cada, validade de cinco minutos; fallback em memória. |
| Caches de metadados do Relatório, versão 4 | Separados por usuário e preferência Spotify; até 300 entradas, validade de sete dias. Caches antigos não são promovidos. |
| `localStorage["ntn-musicbrainz-source-v1"]` | Código compartilhado validado, específico do dispositivo. |
| `localStorage["ntn-musicbrainz-cache-v1"]` e `ntn-musicbrainz-last-request-v1` | Metadados compartilhados e controle de espaçamento de requisições. |

O cache de histórico do Relatório aceita somente coletas completas. Reutilização
incremental revalida duas horas; expiração ou Atualizar dados refazem o intervalo,
permitindo refletir importações/correções/exclusões antigas. Históricos extensos
não são persistidos em localStorage. Cache não é fonte imutável de audições.

Chaves antigas são mantidas deliberadamente para preservar estado; não as
renomeie só para acompanhar a versão exibida. Dados em `localStorage` não são
arquivos Markdown do Vault: sincronizar o cofre não comprova sincronização
dessas chaves. Caches em memória também existem e não são persistência durável.

Estrutura básica de um cofre, com os destinos oficiais atuais:

```text
SeuCofre/
├── Musicas/
│   ├── [notas de álbuns].md
│   ├── Central/Feedback.md
│   └── Sistema/
│       ├── Configurações.md
│       ├── Configuracoes.json
│       ├── NoteToNote-Instalacao.json
│       ├── NoteToNote-Curtidos.json
│       ├── Template Album Musical.md
│       └── Backups/Note to Note/
├── Central.md
├── Diário Musical.md
├── Monitor.md
├── Relatório.md
├── Roleta.md
└── Exportacoes/             # quando utilizada pela exportação
```

Os caminhos de dados podem ser configuráveis, mas os destinos oficiais dos seis
módulos são explicitamente validados pelo gerenciador. Não suponha que todos
os caminhos mudem ao editar a pasta de músicas.

Nunca publique configurações preenchidas, tokens ListenBrainz, chaves Last.fm, Client Secret/tokens
Spotify, dados pessoais de plugins, backups privados, notas de álbuns pessoais,
feedback, curtidos, filas, histórico ou exportações pessoais. Esses dados de
usuário não pertencem à distribuição do código. Exemplos devem usar apenas
valores fictícios e não conter credenciais reais.

## 6. Instalação, atualização e publicação

### Bootstrap e integridade

1. O usuário habilita DataviewJS e abre `Instalador.md` como nota no Obsidian.
2. O bootstrap consulta a última release estável pela API GitHub.
3. Obtém `manifest.json`, valida projeto/schema/versão e seleciona o componente
   `configuracoes`, conferindo origem, destino, tamanho e formato do hash.
4. Ao instalar, reconsulta release/manifesto e detecta mudanças relevantes.
5. Baixa a Central e compara tamanho e SHA-256 dos bytes com o manifesto;
   valida UTF-8 e o início de nota DataviewJS.
6. Solicita confirmação para instalar/substituir. Se o destino existir, cria
   backup e verifica sua leitura antes da substituição.
7. Grava `Musicas/Sistema/Configurações.md`; o usuário abre essa Central para
   instalar os outros cinco módulos e configurar integrações.

O bootstrap não instala todos os módulos, não é a Central e não passa a usar
`src/`. Sua versão interna atual é 1.0.2. Hash e tamanho detectam divergência em
relação ao manifesto obtido; não devem ser descritos como assinatura digital
independente ou garantia de autenticidade além da origem consultada.

### Gerenciamento posterior

A Central valida os seis IDs, os nomes dos anexos e os destinos permitidos.
O registro local ajuda a reconhecer o conteúdo instalado, sem substituir o hash
do arquivo real. Downloads passam por tamanho/SHA-256; backups de módulos são
copiados em binário e têm hashes comparados. Configurações pessoais e notas de
álbuns não são substituídas pelo gerenciador de módulos. Isso não elimina a
necessidade de backup independente antes de atualização ou migração.

### Procedimento de distribuição conhecido

Na arquitetura local, a futura distribuição inclui **seis Markdown, `manifest.json`
e `MusicBrainz.js` como anexos individuais**, com nomes exatos e tamanho/SHA-256
calculados dos bytes finais. O changelog também acompanha o preparo.
ZIP é opcional e não os substitui. Mudanças de quebras de linha alteram hashes.

O preparo é reproduzível com `node tools/release.cjs --output <diretório>`.
Valida nomes/destinos no contrato histórico, versões e bytes finais, copiando apenas
os seis oficiais, recurso compartilhado, manifesto e changelog. `tools/release-source.cjs` registra a
transformação de apresentação/versionamento das betas aprovadas. Os testes rodam
com `node --test tests/*.test.cjs`, sem dependências novas. Testes com mocks não
validam Obsidian real. Publicar continua sendo operação explícita autorizada,
após PR/merge; não existe atualização automática do cofre a partir do Git.

## 7. Estado local, referências estáveis e validação

O código adaptado local não é uma release estável publicada. A comparação da
main identifica Configurações 2.6.0, Monitor 1.31.0 e Relatório 3.8.0; os módulos
Central 1.9.0, Diário 1.5.0 e Roleta 1.3.0 permanecem idênticos byte a byte.
Seus textos de arquitetura em 4.2, 4.3 e 4.5 foram preservados nesta revisão.

A aprovação do mantenedor refere-se aos fluxos/telas que testou, sem equivaler a
validação universal de todas as integrações. A revisão funcional automatizada
possui 108 testes com fixtures/mocks, além da verificação de integridade dos
assets. Não demonstra autenticação real, IndexedDB nativo, imagens em todos os
dispositivos, PNG rasterizado nem compartilhamento no Obsidian Desktop/Mobile.

Os hashes históricos abaixo registram a origem da v1.2.1, não os assets locais
atuais. O manifesto da raiz informa bytes/hashes da preparação local. Comentários
históricos no código não definem isoladamente a versão vigente.

Limites confirmados incluem estado local sem sincronização automática de
conhecidos, dependência de metadados para álbum completo, limites de paginação,
estimativas por tags e diferenças de exportação entre plataformas. Chamadas
externas podem falhar. Por exemplo, embora o wrapper Last.fm da Descoberta
lance erros HTTP/API, alguns consumidores capturam falhas e retornam listas
vazias. Investigue o caminho da chamada antes de concluir que não há resultados;
este documento não afirma que toda falha de toda integração é exibida na UI.

Na inclusão inicial em `src/`, cada anexo foi baixado da release, validado contra
`sizeBytes` e `sha256` do manifesto e comparado byte a byte com a cópia. Os
valores de referência são:

| Anexo | Bytes | SHA-256 |
| --- | ---: | --- |
| `Central.md` | 97258 | `89f4acba84b863832568d68fd6524bb9fe9a6a5267312706c802fa558c0f2f9a` |
| `Configuracoes.md` | 62949 | `3647f0a8d23824d9092011b357b4e48ac0c7aa4a72750d754782f84a4b2c52f6` |
| `Diario.Musical.md` | 42660 | `905f5daa72f67f854a5c6ade6ee9817c9822f935d52ea8a955a6d57c73817e4a` |
| `Monitor.md` | 58491 | `d1e58edc211421a73085a05ca9056ec07c5f34ff53f50e3e81cc14374aab41e0` |
| `Relatorio.md` | 112621 | `d45719f1a609c6836cbd3f5cea545d2533f9d63c66c49b1a976c346bcacad476` |
| `Roleta.md` | 108774 | `df8c6ae99cd6f02133ac573867fec40946fc0fdb14112bdb8b17e852646ccdc3` |

Esses hashes registram a origem desta cópia; após futuras alterações autorizadas
de código, a divergência pode ser esperada e deve ser explicada. Preserve a
release como referência de distribuição estável. A verificação de integridade
não demonstra execução funcional no Obsidian. Esta organização não incluiu
teste funcional em Desktop/Mobile nem autenticação nas APIs musicais.

## 8. Regras de desenvolvimento

1. Preserve todas as funcionalidades existentes que estejam funcionando.
2. Não modifique módulos ou algoritmos fora do escopo solicitado.
3. Não adicione dependências sem justificar sua necessidade.
4. Identifique a causa do problema antes de propor correções.
5. Diferencie fatos observados de hipóteses.
6. Não trate erros de API, limites de requisição, falhas de autenticação ou
   problemas de rede como ausência legítima de resultados.
7. Não crie uma nova Beta apenas com base em hipóteses.
8. Proponha a menor alteração possível.
9. Execute testes automatizados quando viável, incluindo casos de erro.
10. Compare o comportamento novo com o original para detectar regressões.
11. Não apresente testes simulados como validação em ambiente real.
12. Informe claramente o que não pôde ser testado.
13. Não substitua versões estáveis por experimentais sem aprovação.
14. Mantenha compatibilidade com Desktop e Mobile quando aplicável.
15. Não exponha tokens, chaves de API ou dados pessoais.
16. Para alterações de código, apresente diagnóstico, mudanças realizadas,
    testes e limitações.
17. Não faça merge nem publique releases sem autorização explícita.

## 9. Orientações para futuras IAs

Leia `Contexto.md` antes de alterações significativas e consulte `README.md`
quando necessário. Examine apenas os arquivos relevantes à tarefa e siga as
chamadas envolvidas para verificar contratos, persistência e efeitos colaterais.
Trate o código versionado como fonte de implementação e a release selecionada
como referência estável de distribuição; documente divergências futuras.

Não dependa de informações não verificadas de conversas anteriores. Quando um
erro não puder ser reproduzido ou diagnosticado, solicite evidências adicionais
como passos, versão, plataforma, mensagem e logs sem credenciais. Separe
hipóteses de conclusões confirmadas e não transforme planos em funcionalidades
implementadas.

Evite reescrever módulos inteiros quando uma correção localizada for suficiente.
Antes de alterar dados, examine os leitores e escritores, as chaves antigas e
as rotinas de migração. Em mudanças visuais, preserve a seleção de candidatos,
os filtros, os efeitos de persistência e o tratamento de erros.

Para alterações de organização como esta, tamanho, SHA-256, comparação binária
e inspeção do diff comprovam o escopo sem exigir Obsidian. Para mudanças
funcionais, estabeleça cenários representativos e de erro, compare com a base e
teste no Obsidian Desktop/Mobile quando necessário. Mocks ou análise estática
devem ser identificados como tais, e limitações de validação sempre declaradas.

## 10. Visual, organização e versionamento atuais

A padronização visual aprovada na v1.3.0 segue nos seis oficiais. A v1.3.1 altera
localmente o filtro de nota da Roleta e a apresentação/navegação do Diário Musical;
tokens, foco e responsividade continuam documentados em `docs/design-system.md`.
Cada módulo contém seu CSS isolado, sem dependência global. A Central/Roleta mantêm
etapas; Diário é catálogo, Monitor é diagnóstico, Relatório é análise e Configurações
é administração. Nesta etapa, Configurações, Monitor e Relatório adaptam suas
integrações conforme a seção 4; os outros módulos mantêm sua implementação.
O prefixo técnico `ntn-visual-beta` e IDs de CSS herdados permanecem intencionalmente
mesmo no oficial para não alterar o visual aprovado; não são rótulos exibidos.

As duas betas ativas em `betas/` mantêm os nomes canônicos acrescidos de `-Beta.md`:
`Roleta-Beta.md` e `Diario.Musical-Beta.md`. Betas promovidas sem diferenças próprias
foram retiradas após a v1.3.1; seus backups e snapshots históricos permanecem intactos.
Snapshots/versões antigas ficam em `betas/central-musical` e `betas/roleta-musical`.
Backups `pre-padronizacao` preservam os módulos da v1.2.1 publicada; backups
`pre-release-v1.3.0` preservam os oficiais locais anteriores a esta promoção visual.
Todos têm índices de integridade. Não editar snapshots antigos. Nesta transição,
`dev` é a branch obrigatória de desenvolvimento. Uma tag geral `vMAJOR.MINOR.PATCH`
identifica a release; versões dos módulos são independentes no manifesto/changelog.

A evolução visual significativa justifica incrementos MINOR compatíveis. Estado,
cache e formatos não mudam só para acompanhar versão. A aprovação visual do
mantenedor não transforma testes automatizados em testes de execução no Obsidian.
A validação automatizada usa dados simulados, sem credenciais musicais pessoais.
