# 🎵 Note to Note

**Um ecossistema de organização, catalogação e acompanhamento musical dentro do Obsidian.**

O Note to Note reúne notas interativas em **DataviewJS**, um serviço compartilhado de metadados e um plugin complementar para transformar um cofre do [Obsidian](https://obsidian.md/) em um espaço para catalogar álbuns, explorar o próprio acervo, acompanhar audições e visualizar estatísticas pessoais.

A partir da v1.4.0, o histórico de audições utiliza o **ListenBrainz**. O sistema integra **MusicBrainz**, **Cover Art Archive**, **Spotify**, **Deezer** e **MediaDB**, conforme as necessidades de cada módulo. As configurações pessoais ficam no próprio cofre e não fazem parte dos arquivos distribuídos.

**[Instalador inicial](Instalador.md) · [Última release estável](https://github.com/heitormiguelviana/note-to-note/releases/latest) · [Histórico de versões](https://github.com/heitormiguelviana/note-to-note/releases)**

> **Atualizando da v1.3.1?** Execute primeiro o Instalador para atualizar a Central de Configurações. O gerenciador antigo não reconhece o novo formato de distribuição. Consulte as instruções de atualização abaixo.

## ✨ Funcionalidades

| Módulo | O que faz |
| --- | --- |
| **Central de Configurações** | Gerencia módulos, atualizações, serviços compartilhados, integrações, temas, diretórios, backups, diagnósticos e ferramentas de migração. |
| **Diário Musical** | Organiza os álbuns catalogados, com estatísticas, último álbum catalogado, quatro álbuns mais bem avaliados, busca, filtros, ordenação e visualizações em lista e capas. Permite cadastro manual ou pelo MediaDB. |
| **Roleta Musical** | Sorteia álbuns nos modos Aleatório e Surpresa, com filtros de catálogo, tipo, artista e intervalo personalizado de duração. |
| **Monitor Musical** | Acompanha audições do ListenBrainz, identifica sessões de álbuns e mantém uma fila de catalogação com integração ao MediaDB. |
| **Relatório Musical** | Analisa períodos, artistas, faixas, álbuns e padrões de escuta, com rankings, gráficos e exportações PNG, incluindo Wrapped e Topster. |
| **MusicBrainz.js** | Serviço compartilhado de identificação e consulta de metadados musicais, capas e durações, com cache, controle de requisições e recuperação coletiva de gravações. |
| **CataloguedAt** | Plugin complementar que registra a data `cataloguedAt` na criação de novas notas Markdown na pasta configurada. |

A **Central de Descoberta** está temporariamente suspensa e não integra a distribuição da v1.4.0. Seu código permanece no histórico do projeto, e notas existentes não são removidas automaticamente durante a atualização.

### Versões atuais

As versões individuais dos módulos são mantidas no `manifest.json` da release, evitando duplicação de informações neste README. Consulte a [última release estável](https://github.com/heitormiguelviana/note-to-note/releases/latest) para conhecer as versões, mudanças e arquivos distribuídos.

## 🎨 Aparência e personalização

Os cinco módulos compartilham uma identidade visual editorial, com títulos serifados, controles compactos, capas de álbuns em destaque e layouts adaptáveis à largura disponível.

Na seção **Aparência** da Central de Configurações, é possível escolher entre seis temas globais:

- **Padrão do Obsidian** — acompanha o tema nativo, claro ou escuro, e as cores do Obsidian.
- **Azul** — identidade clássica do Note to Note e padrão inicial.
- **Laranja** — paleta quente e editorial.
- **Verde** — tons naturais e discretos.
- **Roxo** — tons violetas.
- **Monocromático** — superfícies e destaques em escala de cinza.

A preferência é salva nas configurações do cofre e aplicada aos módulos. Ela pode acompanhar a sincronização desse arquivo entre dispositivos. A aparência das exportações do Wrapped pode ser escolhida separadamente.

## 🧩 Requisitos

- [Obsidian](https://obsidian.md/), no computador ou celular, com plugins da comunidade habilitados.
- [Dataview](https://github.com/blacksmithgu/obsidian-dataview), com execução de consultas JavaScript habilitada.
- Uma conta no [ListenBrainz](https://listenbrainz.org/) para os recursos de acompanhamento e análise de audições. Configure o nome de usuário na Central de Configurações; o token é opcional para a consulta de histórico público.
- Plugin **Spotify API** e integração configurada para os recursos que dependem do Spotify.
- **MediaDB** para catalogação integrada; o Diário também oferece cadastro manual.
- Conexão à internet para instalação, atualizações e consultas aos serviços externos.

O MusicBrainz.js é distribuído pelo próprio Note to Note e instalado pela Central de Configurações. Não é necessário instalar um plugin separado de MusicBrainz.

Algumas funcionalidades operam parcialmente sem determinadas integrações; outras exigem configuração prévia. O CataloguedAt é complementar e pode ser instalado pela Central de Configurações.

## 🚀 Instalação pelo bootstrap (recomendada)

O **[Instalador.md](Instalador.md)** é o ponto de entrada para novas instalações. Ele consulta a última release estável no GitHub e instala a Central de Configurações, responsável pelos demais componentes.

1. Instale e ative o Dataview no Obsidian e habilite as consultas JavaScript nas configurações do plugin.
2. Abra o [Instalador.md](Instalador.md), copie seu conteúdo integral para uma nota no cofre e abra-a no modo de leitura.
3. Clique em **Verificar release** e instale a Central de Configurações.
4. Abra a nota instalada em `Musicas/Sistema/Configurações.md`.
5. Em **Módulos e atualizações**, verifique a release e instale os módulos desejados.
6. Confira a instalação do MusicBrainz no cartão **Serviços compartilhados**. Se necessário, instale-o por esse cartão. O serviço é disponibilizado automaticamente na instalação inicial; reabra notas que já estavam abertas.
7. Em **Contas**, configure ListenBrainz, Spotify e MediaDB conforme os recursos utilizados. Instale o CataloguedAt pela seção de plugins, se necessário.
8. Escolha seu tema em **Aparência** e comece a utilizar os módulos.

**[Abrir instalador →](Instalador.md) · [Ver última release →](https://github.com/heitormiguelviana/note-to-note/releases/latest)**

> O bootstrap instala apenas a Central de Configurações. Os demais módulos e o serviço compartilhado são gerenciados por ela. Mantenha um backup do cofre e revise o código antes de executá-lo.

### Estrutura de instalação

```text
SeuCofre/
├── Musicas/
│   ├── Sistema/
│   │   ├── Configurações.md
│   │   ├── Configuracoes.json           # configurações locais; não distribuir
│   │   ├── NoteToNote-Instalacao.json   # registro local de instalação
│   │   └── Backups/
│   │       └── Note to Note/
│   └── [notas dos álbuns].md
├── Diário Musical.md
├── Monitor.md
├── Relatório.md
└── Roleta.md
```

A Central de Configurações fica em `Musicas/Sistema/` e os quatro módulos musicais são instalados na raiz do cofre. O nome do arquivo anexado à release pode ser diferente do nome da nota instalada: essa correspondência é definida no `manifest.json`.

O MusicBrainz.js é armazenado localmente no ambiente JavaScript do Obsidian (`localStorage`), não como uma nota adicional no cofre. Em cada dispositivo, verifique sua instalação pela Central de Configurações, mesmo que as notas e preferências estejam sincronizadas.

## 🔄 Atualizações e integridade

### Migrando da v1.3.1

A v1.4.0 altera a estrutura de distribuição e substitui o Last.fm pelo ListenBrainz como fonte do histórico de audições. A Central de Configurações antiga exige seis módulos e não consegue interpretar o novo manifesto.

1. Faça um backup do cofre.
2. Execute o [Instalador.md](Instalador.md) para atualizar a Central de Configurações e confirme o backup da nota anterior.
3. Abra a nova Central e acesse **Módulos e atualizações**.
4. Verifique a release e atualize os módulos. Confira a instalação do MusicBrainz em **Serviços compartilhados**.
5. Habilite e configure o ListenBrainz antes de utilizar o Monitor e o Relatório.

O catálogo, as avaliações e as configurações pessoais são preservados pelo fluxo de atualização. A troca de integração não importa automaticamente o histórico do Last.fm para o ListenBrainz; o histórico disponível nos módulos depende dos dados existentes na conta ListenBrainz configurada.

### Migrando de versões experimentais

Se estiver utilizando uma Central de Configurações experimental, execute primeiro o Instalador, mesmo que ela apresente o mesmo número de versão da distribuição oficial.

O gerenciador oficial reconhece as transições específicas do Monitor 1.31.0 para 1.4.0 e do MusicBrainz experimental 1.5.0 para 1.0.0. Essas mudanças são regularizações de versionamento, não regressões funcionais. Arquivos experimentais com a mesma versão podem ser identificados por diferenças de hash.

Se uma instância anterior do MusicBrainz estiver ativa, reinicie o Obsidian quando solicitado para carregar a nova fonte com segurança.

### Atualizações posteriores

A Central de Configurações consulta a [última release estável](https://github.com/heitormiguelviana/note-to-note/releases/latest), identifica componentes instalados, ausentes ou modificados e permite instalar ou atualizar os módulos e o serviço compartilhado.

O processo utiliza o `manifest.json` para verificar **tamanho e SHA-256**, registra as versões instaladas e cria backups antes de substituir notas existentes. A fonte anterior do MusicBrainz é preservada quando a instalação da nova fonte falha. O arquivo `Configuracoes.json` e as notas pessoais de álbuns não fazem parte dos arquivos distribuídos.

O fluxo oficial consulta releases estáveis; publicações marcadas como pré-release não são selecionadas pelo endpoint `releases/latest`.

## 📊 Relatório e exportação de imagens

O Relatório Musical oferece períodos predefinidos e personalizados, estatísticas de escuta, rankings de artistas, músicas e álbuns, gráficos de atividade e Topster. A identificação de álbum completo depende de uma lista de faixas validada e da audição de pelo menos 90% das faixas em uma única sessão.

### Tempo ouvido

O Relatório utiliza durações disponíveis no histórico e nos metadados musicais, reaproveita informações em cache e consulta fontes complementares quando necessário. O serviço MusicBrainz permite recuperar durações de até dez gravações por consulta coletiva, validando cada resultado pelo MBID.

A etapa de enriquecimento remoto de durações possui um orçamento de 30 segundos. Esse limite não corresponde ao tempo total de geração do relatório, que também inclui a coleta do histórico e o processamento local.

Quando não é possível identificar todas as durações, o cálculo utiliza a seguinte metodologia, considerando a cobertura por reprodução:

| Cobertura de durações | Metodologia |
| --- | --- |
| 100% | Soma das durações conhecidas. |
| De 50% a menos de 100% | As reproduções sem duração recebem a média das reproduções com duração conhecida no período. |
| Abaixo de 50% | As reproduções sem duração recebem uma estimativa de três minutos cada. |

O total é apresentado em minutos. O resultado pode conter estimativas, e a cobertura depende dos metadados disponíveis, do cache e das condições dos serviços externos.

### Wrapped e Topster

O Wrapped gera uma imagem vertical em **1080 × 1920 pixels**, com destaque para o álbum mais ouvido, artistas e músicas mais ouvidos e métricas do período. Sua paleta pode ser selecionada independentemente do tema global, incluindo uma opção clara exclusiva da exportação.

O Topster apresenta uma composição visual de capas de álbuns. Wrapped e Topster podem ser exportados em PNG. No computador, há download convencional; no Android, conforme o ambiente, podem estar disponíveis opções para copiar a imagem ou abri-la em outro aplicativo. Os arquivos PNG temporários podem ser removidos pela opção de limpeza do Relatório.

## 🔐 Privacidade e segurança

As credenciais e preferências locais são mantidas no arquivo:

```text
Musicas/Sistema/Configuracoes.json
```

**Não publique esse arquivo preenchido.** Ele pode conter o nome de usuário e o token do ListenBrainz. Também não publique credenciais do Spotify, backups, históricos pessoais, caches ou notas privadas do cofre.

O Note to Note executa JavaScript no Obsidian, realiza requisições a serviços externos e pode criar ou modificar arquivos do cofre. As consultas podem enviar identificadores e metadados musicais aos provedores utilizados. Revise códigos de terceiros e mantenha backups independentes antes de operações de instalação, atualização ou migração.

## 🗂️ Campos usados nas notas

O sistema trabalha com notas de álbuns, geralmente do tipo `musicRelease`, e pode utilizar propriedades como:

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
cataloguedAt: "13-10-2026"
---
```

Esse bloco é apenas um exemplo ilustrativo. O template e os campos efetivos podem variar conforme o MediaDB e o fluxo de catalogação. O campo `cataloguedAt` registra a data de catalogação de forma persistente, independentemente das datas de criação e modificação do arquivo.

## 📱 Compatibilidade

O projeto foi desenvolvido para Obsidian Desktop e Mobile com DataviewJS. A disponibilidade de funções específicas depende da versão do Obsidian, dos plugins instalados, das permissões do dispositivo e das APIs externas. A instalação do serviço compartilhado e os caches locais são específicos de cada ambiente.

## ⚠️ Observações

- Projeto independente, sem afiliação oficial com Obsidian, ListenBrainz, MusicBrainz, Cover Art Archive, Spotify, Deezer ou MediaDB.
- APIs e serviços externos podem mudar suas condições de acesso e funcionamento.
- Antes de migrar um cofre existente, faça uma cópia de segurança.

## 👤 Autoria

**Heitor**

## Código e desenvolvimento

Os cinco módulos da v1.4.0 e o serviço compartilhado `MusicBrainz.js` estão em `src/`. A fonte histórica da Central de Descoberta está em `src/Central.md` no commit `7ba5c72`.

Consulte o [CHANGELOG.md](docs/CHANGELOG.md), o [design system](docs/design-system.md), o [contexto técnico](contexto.md) e o [manifest.json](manifest.json). Cada nota mantém seu CSS isolado; a documentação visual descreve os componentes, tokens, temas e convenções compartilhados.

### Validação e empacotamento

Execute na raiz do repositório:

```bash
node --test tests/*.test.cjs
node tools/release.cjs --write-manifest
node tools/release.cjs
node tools/release.cjs --output <diretório>
```

A distribuição oficial contém sete anexos individuais:

```text
Configuracoes.md
Diario.Musical.md
Roleta.md
Monitor.md
Relatorio.md
MusicBrainz.js
manifest.json
```

O manifesto registra os cinco módulos em `components` e o serviço compartilhado em `sharedAssets`. Os nomes, tamanhos em bytes e hashes SHA-256 precisam corresponder exatamente aos anexos publicados. Até mesmo uma alteração de quebra de linha modifica o hash. Regenere o manifesto após qualquer alteração nos assets. Um ZIP adicional é opcional e não substitui os anexos individuais.

A publicação é feita após revisão e integração à branch main, com tag geral e anexos oficiais. O Instalador.md permanece no repositório como ponto de entrada para a última release estável.
