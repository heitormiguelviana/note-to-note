## Revisão local de documentação e manutenção — 08/12/2026

- Documenta no contexto a arquitetura vigente apenas dos módulos alterados e do serviço MusicBrainz, preservando as seções dos módulos não modificados.
- Adiciona [Changelog.md](../Changelog.md) com o diff main × dev local e o motivo da adaptação: mudanças na API do Last.fm relatadas pelo mantenedor.
- Configurações 2.7.0 remove o card de preparo/importação manual MusicBrainz e a rotina de mover módulos antigos para a raiz.
- Preserva distribuição/validação automática do serviço compartilhado junto dos módulos, inicialização da fonte já armazenada e diagnóstico.
- Atualiza tamanho/hash das Configurações no manifesto; não publica uma release nem altera outras branches.
- Validação: 108 testes aprovados, integridade dos assets e diff sem erros de whitespace. Não substitui validação no Obsidian.

## Versões locais concluídas — 08/12/2026

- Relatório Musical 4.0.0 e Configurações 2.7.0 considerados finalizados pelo mantenedor.
- Monitor 1.4.0 registra a etapa anterior aprovada de catalogação/capas e os ajustes locais de compatibilidade. A consulta mais recente mostrada terminou em OK, sem novas audições.
- MusicBrainz.js 1.3.0 acompanha a arquitetura local, com instalação por dispositivo.
- Última revisão funcional validada por 108 testes automatizados. A cobertura simulada e os pontos de validação manual permanecem documentados em Contexto.md.
- Revisões locais posteriores ao commit 5c50fe3 continuam pendentes de commit e publicação. O Relatório remoto na dev ainda é 3.8.0.
- Análise da Roleta 1.3.0 confirma Last.fm para gêneros, similaridade e fallback de duração. O código da Roleta permanece intacto.

## Relatório 4.0.0 — artistas e navegação

- Separa artistas colaboradores no ranking, mantendo um registro por reprodução e distribuição proporcional dos gêneros.
- Preserva nomes oficiais com vírgulas quando identificados nos créditos estruturados.
- Oculta o link textual Spotify e mantém o acesso ao artista pela imagem quando sua fotografia vier do serviço.
- Remove as abas Acervo e Insights. Dia e horário de maior atividade passam a um quadro Padrões de escuta na Visão geral.
- Preferências que apontavam para as abas removidas passam para Visão geral.

## Relatório 4.0.0 — cobertura de imagens e gêneros

- Busca fotografias Spotify pelos créditos das faixas, por vínculos MusicBrainz ou por uma busca exata sem homônimos.
- Reutiliza os gêneros retornados pelo Spotify como complemento opcional.
- Consulta gêneros para até 60 artistas e prioriza as capas das faixas visíveis no ranking.
- Recupera imagens de faixas sem álbum e créditos colaborativos quando a correspondência é confiável.
- Identifica a capa de álbum usada como fallback de artista e tenta outra fonte quando uma imagem falha no dispositivo.

## Instalação manual do serviço compartilhado — etapa anterior, removida

Esta interface temporária foi retirada na revisão de 08/12/2026 acima. A instalação automática permanece.

- Configurações permite selecionar o MusicBrainz.js baixado para testar uma versão de desenvolvimento neste dispositivo.
- Importação local e atualização de release reutilizam a validação e a gravação do serviço, preservando a API e fonte anteriores em caso de falha.

## Relatório Musical 4.0.0 — desenvolvimento na dev

- Migra histórico e atribuição de exportações para ListenBrainz, sem credenciais obrigatórias de outro provedor.
- Adiciona paginação temporal sobreposta, retries controlados, aviso de coleta incompleta e atualização manual.
- Preserva estatísticas, acervo, sessões, períodos, Wrapped, Topster, prévias, PNG e compartilhamento.
- Mantém as preferências existentes e introduz cache de histórico em IndexedDB, com fallback em memória, validade curta e limites explícitos.
- Estima duração usando metadados das reproduções, MusicBrainz, Spotify/Deezer e 180 segundos como último recurso.
- Valida tracklists de edições e multidiscos, conservando o limiar de 90% por sessão e estados desconhecidos.
- Distribui gêneros proporcionalmente, incluindo reproduções sem classificação conhecida.
- Carrega imagens e metadados progressivamente, respeitando os controles de integração das Configurações.
- Amplia MusicBrainz.js para 1.3.0 com gêneros/tags e deduplicação de requisições simultâneas. O Monitor aceita a expansão compatível e coordena chamadas ListenBrainz com o Relatório.
- Cobertura automatizada inclui mocks de transporte, persistência, exportações e canvas mobile. Execução no Obsidian requer validação manual.

## Configurações 2.7.0 — revisão na dev

- Spotify apresenta estado de conexão e uma ação principal, com credenciais e instruções em seção recolhível.
- Inicializa a camada MusicBrainz já instalada ao abrir a nota e unifica a resolução do transporte Obsidian.
- Mostra a versão e falhas da camada no diagnóstico e sincroniza o serviço da release estável pelo fluxo de atualização dos módulos.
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
