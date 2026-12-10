# Note to Note — sistema visual

A composição editorial usa o Diário Musical em Azul como referência. Tipografia serifada dá hierarquia ao título e a alguns destaques. Controles, rótulos, descrições e dados auxiliares usam a fonte de interface do Obsidian, com fallback para system-ui. Capas têm prioridade visual quando ajudam a identificar um álbum.

## Estrutura, componentes e temas

| Camada | Responsabilidade |
| --- | --- |
| Estrutura | Composição do módulo, grids, responsividade, dimensões e espaçamentos. |
| Componentes | Tipografia, botões, campos, filtros, métricas, cards, foco e estados interativos. |
| Temas | Cores das superfícies, bordas, textos, destaques, seleção e estados semânticos. |

A troca de tema mantém as dimensões e o conteúdo da interface. Prefira superfícies abertas para grupos de controles e relatórios. Use cards para destacar conteúdo independente, como uma métrica, uma escolha de tema ou um álbum. Use bordas suaves para separar áreas com funções diferentes. Reserve gradientes discretos para superfícies amplas. O gradiente pode partir da superfície e terminar no fundo. A composição do Diário permanece a do Azul aprovado.

## Paletas oficiais

Todos os papéis abaixo correspondem a `--ntn-ui-<papel>`.

| Papel | Azul `blue` | Laranja `orange` | Verde `green` | Monocromático `mono` | Roxo `purple` |
| --- | --- | --- | --- | --- | --- |
| `bg` | `#191d23` | `#211c18` | `#181e1b` | `#151515` | `#1d1924` |
| `surface` | `#22272e` | `#2b251f` | `#222b26` | `#222222` | `#292331` |
| `raised` | `#292f38` | `#373029` | `#2b3630` | `#2c2c2c` | `#342c40` |
| `border` | `#3b4652` | `#51453a` | `#35463c` | `#363636` | `#41364e` |
| `text` | `#e9edf0` | `#f3ece3` | `#e5ede7` | `#eeeeee` | `#eee8f5` |
| `muted` | `#a6b2bf` | `#c2b5a8` | `#a4b5a9` | `#a3a3a3` | `#b2a5c2` |
| `accent` | `#9bb6ce` | `#efb76d` | `#91b89e` | `#dedede` | `#b49bd8` |
| `selected` | `#2c3b4a` | `#833e30` | `#304638` | `#393939` | `#443453` |

Azul é o tema inicial e o fallback. Laranja preserva os oito valores da paleta original. Também conserva o início original do gradiente `wash` (`#2b241e`) e o tratamento da ação editorial do Diário com `action` (`#964936`), `action-border` (`#b66b52`) e `action-text` (`#fff4e9`). Os outros temas usam os tokens gerais nos mesmos componentes.

Todas as cinco paletas fixas usam `success` (`#8fc5ad`), `warning` (`#d9bb82`) e `error` (`#e3a0a0`). Status críticos também têm texto. As paletas de gráficos, categorias e exportações continuam próprias dessas funcionalidades.

### Padrão do Obsidian

| Papel | Variável do Obsidian |
| --- | --- |
| `bg` | `--background-primary` |
| `surface` | `--background-secondary` |
| `raised` | `--background-modifier-hover` |
| `border` | `--background-modifier-border` |
| `text` / `muted` | `--text-normal` / `--text-muted` |
| `accent` | `--text-accent`, com fallback para `--interactive-accent` |
| `selected` | `--background-modifier-active-hover`, com fallback para `--background-modifier-hover` |
| `success` / `warning` / `error` | `--text-success` / `--text-warning` / `--text-error`, com fallback para as cores semânticas do Obsidian |

O identificador é `default`. Como os tokens retêm as referências CSS nativas, o modo claro ou escuro, o tema comunitário e sua cor de destaque entram pela cascata do Obsidian. Esse tema herda o esquema de cores do aplicativo. As cinco paletas fixas usam controles compatíveis com seus fundos escuros.

## Tipografia, espaçamento e componentes

- Use Georgia, Times New Roman e serif nos títulos editoriais principais. Use um título fluido na faixa de 25 a 38 px como referência, preservando o tamanho aprovado no Diário. Títulos de seção ficam na faixa de 16 a 18 px.
- Use os espaçamentos existentes de 4, 8, 12, 16 e 24 px. Controles usam raio de 6 px e altura de 38 px em condições normais. Cards usam o raio de 8 px como padrão. Composições aprovadas podem conservar raios específicos.
- Botões ativos usam fundo selecionado, borda de destaque e texto legível. Para ações primárias, use `--ntn-ui-action` com fallback para `--ntn-ui-selected`, `--ntn-ui-action-border` com fallback para `--ntn-ui-accent` e `--ntn-ui-action-text` com fallback para `--ntn-ui-text`. Não use o destaque claro como fundo com texto igualmente claro. No hover, preserve a legibilidade e não aplique o estado de hover a botões desativados. A seleção de tema também tem marca de seleção e `aria-pressed`. O foco dos controles da nota usa 2 px com offset de 3 px.
- Preserve caixas de seleção e campos com semântica nativa, rótulos claros e navegação por teclado. Estados desativados usam opacidade próxima de 0,5. Métricas numéricas usam algarismos tabulares onde apropriado.
- Use `max-width:1100px`, largura fluida e `min-width:0` nas colunas. Para campos em painéis estreitos, preserve a altura de 42 px. Botões têm pelo menos 44 px no mobile. Combine `@container` para o espaço do painel com regras de janela para margens e áreas que ficam fora do contêiner.
- Preserve movimento reduzido. Para a Roleta, mantenha também a checagem de movimento reduzido do JavaScript e a ação de pular.

## Composição dos módulos da v1.4.0

### Central de Configurações

A nota organiza preferências, contas, sistema, plugins, aparência e distribuição em páginas com navegação local. O cabeçalho serifado se distingue dos campos, rótulos e cartões de configuração. A seção Aparência mostra amostras da paleta, marca a escolha vigente com `aria-pressed` e reflete a mudança nos outros módulos abertos. Os painéis de integrações, verificação e backups usam os mesmos estados de foco e aviso do restante do sistema.

### Diário Musical

A visão inicial reúne estatísticas compactas, o último álbum catalogado e até quatro álbuns com as maiores avaliações válidas. A capa do álbum recente forma o destaque editorial. Os blocos se reorganizam em painéis estreitos. A Biblioteca completa agrupa Lista/Capas junto do título, seguida de pesquisa e ordenação em proporção 1,7:1 quando há espaço. A linha de Filtros do acervo e Limpar filtros fica acima dos controles expandidos e do total de resultados. A lista usa linhas com capa e metadados. Em Capas, a grade usa miniaturas quadradas e duas colunas em painéis estreitos. A pesquisa e a ordenação se empilham até 600 px. Até 420 px, os rótulos podem quebrar linha. Em painéis de até 250 px, Limpar filtros ocupa uma linha própria.

### Roleta Musical

O painel apresenta Aleatório e Surpresa em controles de seleção com descrição. Os filtros existentes e o intervalo personalizado de duração permanecem junto da configuração do sorteio. A área do resultado usa capa, título, artista e ações, com regras próprias para o cartão e a sequência de animação. Em painéis estreitos, o resultado empilha capa e texto e os controles ganham espaço para toque. O modo de movimento reduzido e a ação de pular mantêm o sorteio utilizável sem a animação completa.

### Monitor Musical

O painel ListenBrainz organiza status, controles de monitoramento, sessões, fila de catalogação e sessões catalogadas. Os botões Iniciar e Adicionar ao MediaDB usam os tokens de ação. O tema Laranja conserva o tratamento editorial específico. Indisponibilidade temporária usa borda e título em `--ntn-ui-warning`, com fundo tingido a 7% e texto sobre recuperação e fila preservada. Os erros permanentes usam o estado de erro. A apresentação preserva as diferenças entre fila pendente, sessão em andamento e sessão catalogada por meio de rótulos e ações.

### Relatório Musical

O cabeçalho oferece ações de atualização e exportação, seletor de Semana, Mês, Três meses, Ano e Personalizado, datas com calendário e indicação do período exibido. A composição usa as abas Visão geral, Artistas, Músicas, Álbuns e Topster. A navegação marca a aba corrente e conserva os dados já disponíveis durante a recuperação complementar.

- A Visão geral reúne scrobbles, tempo, artistas e músicas, seguidos dos destaques do período. Artista e música dividem um bloco. O álbum mais ouvido recebe uma capa em uma área própria. Os álbuns em destaque têm ação para abrir a lista completa.
- A atividade semanal usa barras escaladas pelo dia de maior contagem, com dia e horário de pico destacados. A evolução no período aparece na área de cobertura e metodologia. A duração indica processamento, cobertura e eventuais estimativas.
- As abas de ranking mantêm ordem por escutas, capas quando disponíveis, contagens e detalhes expansíveis. O Topster reúne prévia, personalização e exportação em seu próprio painel.
- As regras de largura do contêiner adaptam métricas, grades, navegação, ações e detalhes. Os calendários combinam entrada de data nativa com um botão de abertura no desktop. O layout e a exibição tátil do calendário devem ser conferidos em dispositivos reais.

### Wrapped e Topster

O Wrapped renderiza um PNG vertical de **1080 × 1920**. O pôster traz título serifado do período, ano e capa do álbum mais ouvido. A faixa de identificação antecede os rankings de cinco artistas e cinco músicas. Tempo ouvido, scrobbles e intervalo fecham a peça. O total é o mesmo do relatório consolidado. A ação de exportação aguarda a consolidação.

O diálogo mostra a prévia do próprio canvas, amostras de cor e ações de copiar e salvar. Ele inicia com o tema global corrente. Azul, Laranja, Verde, Roxo e Monocromático reutilizam os papéis de cor correspondentes, mas a escolha no diálogo vale apenas para a imagem. O tema **Claro** do Wrapped usa fundo `#f2efe8`, superfície `#e7dfd3`, texto `#252525`, texto secundário `#51483e` e destaque `#77664f`. Com Padrão do Obsidian, a prévia inicial herda os tokens resolvidos da interface, inclusive claro ou escuro.

O Topster organiza capas de álbuns, artistas ou faixas em uma grade. Suas opções de tamanho, detalhes e cores afetam a prévia e o PNG. O canvas oferece paletas Escuro, Preto e Claro com fundos `#121214`, `#000000` e `#f3f1ec`. Essas opções são próprias do Topster. O painel mantém o tema global da nota, enquanto o exportador usa a paleta escolhida.

## Persistência e isolamento

Configurações lê e grava `appearance.theme` no arquivo `Musicas/Sistema/Configuracoes.json`. A seção Aparência atualiza apenas esse campo e mantém as demais propriedades, inclusive as desconhecidas. Arquivos legados sem aparência assumem Azul. IDs inválidos também usam Azul. Um erro de leitura transitório mantém a última aparência válida. Uma edição do JSON durante a sincronização reaplica a aparência quando o Obsidian registra a mudança do arquivo.

Cada nota contém o mesmo bloco de aparência delimitado por `NTN APARÊNCIA`. A primeira nota aberta cria uma instância compartilhada por cofre no contexto JavaScript atual. As demais reaproveitam a instância. Há um conjunto de listeners para criação, alteração, exclusão e renomeação do arquivo de configuração. O runtime atualiza atributos e tokens dos nós montados, sem recriar a interface. Os documentos são referenciados fracamente e o runtime não guarda referências às notas renderizadas. O bloco não faz polling, não usa a rede e não depende de um arquivo ou plugin de temas adicional.

As raízes `ntn-experiment-*` e os seletores históricos delimitam o CSS de cada nota. O diálogo de exportação do Relatório usa `ntn-exp-export-overlay` como raiz independente e recebe os mesmos tokens de interface. Os aliases `--nt-*`, `--ntn-*` e `--nr-*` remapeiam papéis locais. Restrinja estilos à raiz de cada módulo e valide contraste de texto, bordas, foco e seleção em todos os estados, inclusive nas composições nativas do Obsidian.

## Manutenção

1. Edite o contrato de temas no bloco compartilhado da nota Configurações e atualize esta tabela. Mantenha o mesmo bloco, byte a byte, nos cinco módulos. Não distribua a paleta como cinco definições independentes.
2. Para um novo tema, registre um ID estável nas paletas, acrescente nome e descrição a Aparência e valide os estados de seleção. As amostras, o esquema e a aplicação aos módulos reutilizam os mesmos tokens.
3. Para um novo módulo, incorpore o bloco de aparência, aplique `ntnAppearance.mount(raiz)` e delimite o CSS com um namespace próprio. Trate cores de gráficos, imagens e exportações conforme sua função.
4. Valide todos os temas em pelo menos 320, 420, 650 e 1100 px de painel, inclusive dentro de janela larga. Confira foco, zoom, alvos táteis, estados desabilitados, capa, rótulos longos, configurações antigas, sincronização, claro/escuro e coexistência com as notas oficiais. Use a leitura de contraste e a observação visual em conjunto.
