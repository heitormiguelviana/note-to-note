# 🎵 Note to Note v1.4.0 — Uma nova experiência musical

A v1.4.0 inaugura uma nova etapa do Note to Note, com uma identidade visual renovada, personalização global de temas e uma infraestrutura musical baseada no ListenBrainz e no MusicBrainz.

## 🌐 Nova infraestrutura musical

- Migração do histórico de audições do Last.fm para o ListenBrainz.
- MusicBrainz como serviço compartilhado de identificação e recuperação de metadados musicais.
- Integração com Cover Art Archive para capas de álbuns.
- Spotify e Deezer como fontes complementares de informações musicais.
- Preservação da integração com MediaDB para catalogação.

## 🎨 Nova identidade visual

Os cinco módulos ativos receberam uma linguagem visual editorial, com títulos serifados, superfícies mais abertas, controles compactos e layouts responsivos.

A aparência pode ser personalizada globalmente pela Central de Configurações com seis temas:

- Padrão do Obsidian
- Azul
- Laranja
- Verde
- Roxo
- Monocromático

A preferência é armazenada nas configurações do cofre e aplicada aos módulos abertos. O tema padrão acompanha a aparência nativa do Obsidian.

## ⚙️ Central de Configurações — V2.6.0 → V2.7.0

- Nova seção de aparência, com seleção e prévia dos temas.
- Configuração da integração com ListenBrainz.
- Controles das integrações Spotify e MediaDB.
- Gerenciamento da instalação e atualização do MusicBrainz.js.
- Verificação de integridade dos recursos compartilhados por tamanho e SHA-256.
- Identificação de arquivos modificados mesmo quando possuem a mesma versão declarada.
- Compatibilidade com manifestos sem a Central de Descoberta.
- Preservação das configurações pessoais, caminhos, backups e ferramentas de migração.

## 📚 Diário Musical — V1.5.0 → V1.6.0

- Nova composição editorial das estatísticas e dos destaques do acervo.
- Destaque para o último álbum catalogado.
- Exibição dos quatro álbuns mais bem avaliados.
- Biblioteca completa com visualizações em lista e capas.
- Organização mais compacta da busca, ordenação e filtros.
- Preservação das avaliações, audições, catalogação manual e propriedade `cataloguedAt`.

## 🎲 Roleta Musical — V1.3.0 → V1.4.0

- Preservação dos modos Aleatório e Surpresa.
- Organização dos filtros de catálogo, tipo e artista.
- Intervalo personalizado de duração, com limites mínimo e máximo opcionais.
- Recuperação de durações por Spotify e MusicBrainz, com reaproveitamento de cache.
- Remoção dos filtros de gênero e do sistema de sorteio adaptativo.
- Interface renovada e responsiva.

## 🎧 Monitor Musical — V1.31.0 → V1.4.0

- Migração do monitoramento de audições para o ListenBrainz.
- Identificação de sessões e lançamentos com MusicBrainz.
- Recuperação de capas por Cover Art Archive e fontes complementares.
- Sessões catalogadas agrupadas pela nota correspondente do acervo.
- Preservação da fila de catalogação e da integração com MediaDB.
- Tratamento de respostas inválidas e falhas temporárias, com recuperação das consultas e preservação do estado.
- Nova apresentação visual e correções de contraste dos botões.

A transição de V1.31.0 para V1.4.0 regulariza a numeração do módulo e não representa um downgrade funcional.

## 📊 Relatório Musical — V3.8.0 → V4.0.0

### Interface e estatísticas

- Nova visão geral com métricas, destaques e gráficos de atividade musical.
- Abas de Visão geral, Artistas, Músicas, Álbuns e Topster.
- Rankings compactos com capas, contagens e detalhes expansíveis.
- Seletor unificado de períodos e calendário para intervalos personalizados.
- Remoção das estatísticas de gêneros.

### Tempo ouvido e desempenho

- Recuperação coletiva de durações pelo MusicBrainz, em lotes de até dez gravações.
- Reaproveitamento do histórico e de caches persistentes.
- Priorização das gravações mais ouvidas.
- Orçamento de até 30 segundos para a fase de enriquecimento remoto de durações, separado da coleta inicial do histórico e do processamento local.
- Tratamento de falhas temporárias e preservação do relatório válido anterior em caso de falha na atualização.
- Exibição do tempo ouvido em minutos, com estimativa adaptativa para reproduções sem duração conhecida.

A estimativa utiliza a média ponderada pelas reproduções com duração conhecida quando a cobertura é de pelo menos 50%. Abaixo desse limite, utiliza três minutos por reprodução desconhecida. Com cobertura integral, nenhuma estimativa é necessária.

### Novo Wrapped

- Exportação em uma única imagem PNG vertical de 1080 × 1920 pixels.
- Destaque para a capa do álbum mais ouvido.
- Top 5 artistas e músicas, tempo ouvido e total de reproduções.
- Seis paletas independentes da aparência global, incluindo um tema claro exclusivo da exportação.
- Prévia da imagem antes da exportação.
- Preservação do Topster, das opções de cópia de imagem e da limpeza de arquivos temporários.

## 🔧 MusicBrainz — V1.0.0

Primeira versão pública do serviço compartilhado `MusicBrainz.js`.

- Identificação de artistas, gravações e lançamentos.
- Recuperação coletiva de durações com validação por MBID.
- Cache persistente de metadados.
- Fila compartilhada e controle centralizado da frequência de requisições.
- Deduplicação de consultas e tratamento de indisponibilidade temporária.
- Instalação e atualização pela Central de Configurações.

A versão pública V1.0.0 preserva as funcionalidades da versão experimental V1.5.0.

## ⏸️ Central de Descoberta

O desenvolvimento da Central de Descoberta foi temporariamente suspenso. O módulo não integra os assets da v1.4.0, mas seu código permanece preservado no repositório. Notas existentes nos cofres não são excluídas automaticamente.

## 📦 Versões dos componentes

| Componente | Versão |
| --- | --- |
| Central de Configurações | 2.7.0 |
| Diário Musical | 1.6.0 |
| Roleta Musical | 1.4.0 |
| Monitor Musical | 1.4.0 |
| Relatório Musical | 4.0.0 |
| MusicBrainz.js | 1.0.0 |

## 🚀 Instalação e atualização

### Novas instalações

1. Instale o Dataview e habilite as consultas JavaScript no Obsidian.
2. Utilize o [Instalador.md](../Instalador.md) para instalar a Central de Configurações.
3. Abra a seção **Módulos e atualizações** e instale os módulos desejados e o serviço MusicBrainz, disponível também em **Serviços compartilhados**.
4. Configure o ListenBrainz e as demais integrações conforme necessário.
5. Reabra notas que já estavam abertas antes da instalação do serviço.

### Atualização da v1.3.1

**Execute primeiro o Instalador.md.** O gerenciador da versão anterior exige seis módulos e não consegue interpretar diretamente o novo manifesto.

1. Execute o instalador e confirme o backup da Central de Configurações anterior.
2. Abra a Central de Configurações V2.7.0 instalada.
3. Instale ou atualize os módulos e o MusicBrainz.js pelo gerenciador.
4. Configure o ListenBrainz para os recursos de histórico de audições.

Para instalações experimentais, execute também o instalador primeiro, mesmo que a Central já exiba V2.7.0. Caso uma instância anterior do MusicBrainz esteja ativa, reinicie o Obsidian quando solicitado para concluir a substituição do serviço.

As notas do acervo e as configurações pessoais são preservadas pelo fluxo de atualização. Recomenda-se manter um backup independente do cofre.

## 🔐 Distribuição e compatibilidade

A release contém cinco módulos Markdown, o serviço `MusicBrainz.js` e o `manifest.json`. O manifesto registra as versões, os nomes dos arquivos, seus tamanhos e hashes SHA-256.

O instalador e o gerenciador utilizam a última release estável do GitHub; publicações marcadas como pré-release não são selecionadas por esse fluxo.

O projeto é destinado ao Obsidian Desktop e Mobile com DataviewJS habilitado. A disponibilidade das funcionalidades depende das integrações configuradas e dos serviços externos. O tempo ouvido pode incluir estimativas, e o desempenho das consultas varia conforme o histórico, o cache e a disponibilidade das APIs.

---

**Versão do sistema:** v1.4.0  
**Canal:** stable  
**Versão anterior:** v1.3.1

*Sua história através da música.*
