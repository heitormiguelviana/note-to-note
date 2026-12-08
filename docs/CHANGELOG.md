## Configurações 2.7.0 — revisão na dev

- Spotify apresenta estado de conexão e uma ação principal, com credenciais e instruções em seção recolhível.
- Inicializa a camada MusicBrainz já instalada ao abrir a nota e unifica a resolução do transporte Obsidian.
- Mostra a versão e falhas da camada no diagnóstico e permite preparar o serviço da release estável no dispositivo.
- Valida a API e a versão do serviço antes de confirmar a instalação, restaurando a fonte e a API anteriores em caso de falha.
- Novas instalações começam com ListenBrainz desativado e usuário vazio. Adiciona teste do perfil público e remoção explícita do token.
- Impede salvar sobre um arquivo de configuração cuja leitura falhou.

## Monitor 1.4.0 — revisão na dev

- Agrupa a aba de catalogados por nota do MediaDB, preservando as sessões e os identificadores de cada lançamento no estado.
- Soma scrobbles e conta faixas distintas entre sessões quando seus títulos estão disponíveis. Registros legados sem a lista de faixas não geram uma soma de faixas distintas.
- Integra Deezer e Spotify como alternativas automáticas de capas após ListenBrainz e MusicBrainz/Cover Art Archive, com validação de título, artista e edição.
- Remove o botão de teste de fontes.
- Preserva a chave de estado do Monitor e migra os novos campos de forma aditiva.
- Usa a versão 1.4.0 solicitada pelo mantenedor. A numeração anterior na main era 1.31.0 e na dev era 1.32.0.

# Note to Note — v1.3.2

## Infraestrutura compartilhada MusicBrainz

- Distribui o serviço MusicBrainz como recurso oficial do manifesto e o sincroniza automaticamente com as atualizações dos módulos.
- Armazena o código compartilhado no armazenamento local, sem criar arquivo adicional no cofre ou duplicar sua implementação nos módulos.
- O Monitor carrega a API compartilhada antes do enriquecimento por MusicBrainz e Cover Art Archive.
- Atualiza a Central de Configurações para 2.7.0 e o Monitor para 1.32.0.

# Note to Note — v1.3.1

## Roleta Musical 1.3.0

- O filtro por nota troca o slider por campos numéricos para os valores mínimo e máximo, entre 1 e 10, em passos de 0,5.
- Os valores digitados são limitados à faixa e à escala permitidas; limites inconsistentes são ajustados.

## Diário Musical 1.5.0

- Adiciona destaque do álbum catalogado mais recentemente e uma seção com até cinco álbuns mais bem avaliados.
- Adiciona alternância da biblioteca entre visualização em lista e em capas.
- Integra as estatísticas ao cabeçalho e ajusta o layout para telas estreitas.

## Relatório Musical 3.8.0

- Atualiza a identificação interna de 3.7.0 para 3.8.0.
- Ajusta a interface do relatório e os controles para telas estreitas.
- O período personalizado inicia no primeiro dia do mês atual e termina no dia atual.
- Apresenta o tempo estimado de audição em minutos.
- Reúne a normalização de títulos de álbum em uma função compartilhada, evitando lógica duplicada.
