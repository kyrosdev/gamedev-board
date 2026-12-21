# Ideias de recursos (QoL) para o Gamedev Board

Gerado em 2026-12-21 por pesquisa com agentes. Nada disso foi implementado ainda.

## Ordem sugerida

1. Lista de concluídos (definir o que conta como pronto)
2. Updates do jogo: entidade por workspace + campo Update no card
3. Foco no update: filtro global em todos os boards
4. Página do update: só o que entra nele, de todos os boards
5. Ações em massa
6. Minhas tarefas (fila pessoal)
7. Planejamento de updates: colunas por update + timeline
8. Lançar update e levar pendências (carry-over)
9. Checklist de publicação do update
10. Patch notes gerado a partir do update
11. Quick add com tokens
12. Disciplinas do workspace (Script, Build, Modelagem, Animação, VFX, UI, Som)
13. Templates de card e de checklist
14. Bug de playtest com formulário estruturado
15. Assets Roblox no card (IDs, tipo, dono, permissão) + página 'Assets do jogo'
16. Notificações in-app: menções, atribuição e lembretes de prazo
17. Dependências entre cards (bloqueado por)
18. Notificações no Discord por webhook (com menção pelo discord_id)

## Essencial

### Updates do jogo: entidade por workspace + campo Update no card (esforço M)

**Problema:** Hoje a única forma de separar o que entra na v1.4 é criar um workspace ou board por update, ou usar labels. Labels são por board: precisam ser recriadas em cada board e o trigger private.cards_after_board_change (migration 120200, linha 460) apaga as labels quando o card muda de board. Com 5 a 10 boards, ninguém sabe o que entra em cada update.

**Como funciona:** Aba 'Updates' no WorkspaceHeader (#/w/:wsId/updates). Admin do workspace cria o update: nome ('Natal'), versão ('v1.4'), cor, data alvo, status (Planejando, Em desenvolvimento, Testando, Lançado, Arquivado). No CardModal entra o SideButton 'Update' com picker: updates abertos ordenados por position/data, depois 'Sem update'. Lançados e arquivados ficam escondidos no picker (a não ser o atual do card). O CardTile mostra um chip pequeno com cor + versão. A troca gera atividade 'release_changed' (de v1.4 para v1.5). O card mantém o update ao mudar de board no mesmo workspace. Apagar um update só desvincula os cards. Um card pertence a no máximo um update (sem tabela de junção: YAGNI).

**Banco:** Migration nova depois de 20261221150000. public.releases: id, workspace_id FK on delete cascade, name 1-80, version text <=20 null, color (palette key ou #rrggbb, mesma regra da 150000), status text check in ('planning','active','testing','released','archived') default 'planning', target_date date null, position text collate "C", released_at timestamptz null, created_by default auth.uid(), created_at; unique (workspace_id, version) where version is not null. cards.release_id uuid null references releases on delete set null + índice parcial cards_release_idx (release_id) where archived_at is null. cards_before_write: se release_id muda, exige releases.workspace_id = private.board_workspace(new.board_id). RLS: select para private.is_workspace_member; insert/update/delete para private.is_workspace_admin (membro comum só atribui no card, pela policy de cards que já existe). GRANT a authenticated, nada para anon. Realtime: em private.broadcast_change um case 'releases' para workspace:<id>; o case 'cards' passa a enviar também para release:<old.release_id> e release:<new.release_id>; o ramo padrão (card_members, card_labels, checklists, comments, attachments) e checklist_items enviam também para release:<id> via helper novo private.card_release(card_id); private.can_access_realtime_topic aceita '^release:' checando membership pelo workspace do release. log_card_activity: tipo 'release_changed' {from,to}, texto em activityText.ts e i18n pt/en. CARD_SELECT (src/api/board.ts) e BoardCard (src/lib/types.ts) incluem release_id; releases do workspace vêm numa query própria com key ['w', wsId, 'releases'] em lib/keys.ts.

**Depende de:** nada

**Riscos:** Base de todo o resto: errar aqui custa migration de dados depois. Custo de banco desprezível (dezenas de linhas). O fan-out para release:<id> adiciona uma consulta por escrita de tabela filha, aceitável nessa escala. Mudança de lists.is_done não chega ao tópico release (refetch ao focar a janela resolve). Antes de criar a migration, confirmar se a 150000 já foi aplicada no projeto remoto (o scout não conseguiu verificar). O outro agente está editando CardModal, api/board.ts e pickers: coordenar para não pisar nos mesmos arquivos.

### Lista de concluídos (definir o que conta como pronto) (esforço S)

**Problema:** O único status hoje é a lista onde o card está, e cada board nomeia a lista final de um jeito (Feito, Done, Pronto, No live). Sem um conceito de 'pronto', não existe progresso de update, carry-over, patch notes, dependência nem 'concluídos' em Minhas tarefas.

**Como funciona:** Menu da lista: 'Marcar como lista de concluídos'. O cabeçalho mostra um ícone de check. Um card conta como feito se está numa lista marcada OU tem due_done = true. Um board pode ter mais de uma lista de concluídos ('Testado', 'No live'). Na criação de board, nenhuma lista vem marcada (o time decide).

**Banco:** lists.is_done boolean not null default false. Broadcast de lists e policy de update já cobrem. Incluir is_done no select de listas e no join list(name,is_done) das queries cross-board. Regra 'feito' centralizada num helper de cliente (src/lib) e, para RPCs, numa função SQL private.card_is_done(card_id) para não divergir.

**Depende de:** nada

**Riscos:** Se o time esquecer de marcar a lista, o progresso do update fica zerado: mostrar um aviso na página do update quando um board com cards no update não tem nenhuma lista de concluídos.

### Página do update: só o que entra nele, de todos os boards (esforço M)

**Problema:** O lead precisa responder 'o update sai na sexta?' sem abrir board por board. Builders e animadores precisam ver o que falta no update, venha de qual board vier. É exatamente o pedido do usuário: ver só aquilo que vai ter num update.

**Como funciona:** Rota #/w/:wsId/updates/:releaseId. Cabeçalho: nome, versão, status, data alvo com contagem ('faltam 6 dias' / 'atrasado 2 dias' em vermelho) e barra feito/total. Corpo: cards de todos os boards com o CardTile atual, agrupados por board > lista; alternância de agrupamento para 'por pessoa' e 'feito/pendente'. Blocos laterais: 'Sem responsável', 'Atrasados', 'Por pessoa (feito/total)'. Clique abre o CardModal pelo deep link #/b/<board>/c/<card>. Filtros de membro, prazo e texto reaproveitam src/board/filters.ts. Aviso de board sem lista de concluídos. Tudo ao vivo.

**Banco:** Sem tabela nova. Query: cards where release_id = X and archived_at is null, com board(id,name,archived_at), list(name,is_done,archived_at), card_members e as contagens do CARD_SELECT; descartar cards de board ou lista arquivados. Key ['r', releaseId] em lib/keys.ts. Assina release:<id> (cards e filhos) e workspace:<id> (o release em si).

**Depende de:** Updates do jogo: entidade por workspace + campo Update no card, Lista de concluídos (definir o que conta como pronto)

**Riscos:** Centenas de cards por update cabem numa query; sem paginação no início. Reusar CardTile exige que ele não dependa de contexto de board (labels por board): verificar antes. Rota nova no HashRouter de src/App.tsx.

### Foco no update: filtro global em todos os boards (esforço S)

**Problema:** As pessoas trabalham nos boards de sempre (Combate, Mapa, UI) e querem ver só o que vai no update atual sem trocar de tela nem refazer o filtro em cada board. Também não dá para mandar um link com o recorte certo.

**Como funciona:** Seletor no topo do workspace e do board: 'Update: Todos | v1.4 | v1.5 | Sem update (backlog)'. Com um update escolhido, todo board do workspace esconde os cards de outros updates (toggle para só esmaecer) e mostra '12 de 40 cards'. Atalho 'u' abre o seletor (conferir conflito em useHotkeys.ts). A escolha fica salva por workspace no localStorage, então a pessoa abre o site já no update atual. Enquanto o foco está ativo, card criado pelo quick add já nasce com aquele update (economiza um clique por card). O FilterPopover ganha o grupo 'Update', combinável com membro e prazo. O filtro ativo vai para a URL (#/b/:id?f=...), então o link compartilhado mostra o mesmo recorte.

**Banco:** Nada no banco. BoardFilter em filters.ts ganha releaseIds (com 'none' para backlog). Persistência por workspace no localStorage. Serialização curta do BoardFilter na query string do hash. Strings em i18n pt/en.

**Depende de:** Updates do jogo: entidade por workspace + campo Update no card

**Riscos:** Filtro esquecido ativo esconde cards e confunde: mostrar o chip do foco sempre visível no BoardHeader com 'x' para limpar. Views salvas em tabela ficam de fora (YAGNI): URL + foco + 'só meus' cobrem o caso.

### Minhas tarefas (fila pessoal) (esforço M)

**Problema:** Num time de 20 pessoas, cada um abre board por board para achar o que é dele, e cards atrasados de outros boards passam despercebidos.

**Como funciona:** Rota #/me (atalho G M e item no AppShell). Lista os cards em que sou membro, em todos os workspaces, agrupados em Atrasado / Hoje / Esta semana / Sem data / Concluídos nos últimos 7 dias. Cada linha mostra board, lista, update, labels e prazo. Clique abre o CardModal. Marcar prazo como feito na própria linha. Filtro por update (reusa o foco). No board, a tecla Q liga 'só meus cards' (BoardFilter.mine).

**Banco:** Sem tabela nova. Query em card_members (user_id = auth.uid()) com join em cards, lists(is_done), boards (archived_at null), protegida pela RLS atual. Key ['me','cards']. private.broadcast_change passa a enviar também para user:<user_id> em insert/delete de card_members. Mudanças de título/prazo chegam por refetch ao focar a janela e pelos tópicos board:* dos boards listados (poucos por pessoa).

**Depende de:** Lista de concluídos (definir o que conta como pronto)

**Riscos:** Assinar vários board:* por pessoa conta conexões de realtime do plano free; limitar aos boards com cards abertos e cair para refetch on focus se passar de ~10.

## Forte

### Planejamento de updates: colunas por update + timeline (esforço M)

**Problema:** Distribuir o backlog entre v1.4, v1.5 e 'Geladeira' abrindo card por card é lento. O lead quer ver e decidir o escopo de todos os updates num lugar só, com as datas.

**Como funciona:** Em #/w/:wsId/updates, cada update aberto vira uma coluna (ordem por position), com 'Backlog (sem update)' à esquerda. Cada coluna mostra data alvo, barra de progresso e contagem. Arrastar card entre colunas troca o update (Pragmatic DnD, como no board). Arrastar coluna reordena updates. 'Geladeira' é só um update sem data. No topo, uma timeline simples com data alvo de cada update e o 'hoje'. Aba 'Lançados' com histórico somente leitura.

**Banco:** Reusa releases.position e cards.release_id. Sem ordem de card por coluna (ordena por board/lista ou prazo; YAGNI). Backlog paginado: release_id is null and archived_at is null nos boards do workspace, order by updated_at desc limit 50, com busca. Realtime: workspace:<id> para releases, release:<id> por coluna aberta; backlog refaz a busca em evento release:* e no foco da janela.

**Depende de:** Updates do jogo: entidade por workspace + campo Update no card, Lista de concluídos (definir o que conta como pronto)

**Riscos:** Muitas colunas abertas = muitos tópicos release:*; na prática 2 a 4 updates abertos. A timeline fica simples (marcos), sem Gantt.

### Ações em massa (esforço M)

**Problema:** Depois de uma reunião de escopo ou triagem, colocar 30 cards num update, trocar o dono ou arquivar é um a um, e ninguém faz. Sem isso, popular os updates no começo é penoso.

**Como funciona:** Ctrl/Shift+clique seleciona cards no board e na página do update; Ctrl+A seleciona todos os visíveis com o filtro atual. Barra flutuante: definir Update, mover para lista/board, adicionar/remover label, adicionar/remover membro, definir prazo, marcar prazo feito, arquivar. Esc limpa.

**Banco:** RPC public.bulk_update_cards(p_card_ids uuid[], p_patch jsonb), SECURITY INVOKER (respeita RLS), numa transação; aceita release_id, list_id/board_id com positions calculadas no cliente (lib/position.ts), add/remove label_ids e member_ids, due_at, due_done, archived. Limite de 200 ids. Triggers de activity e broadcast continuam por linha. Nenhuma tabela nova.

**Depende de:** Updates do jogo: entidade por workspace + campo Update no card

**Riscos:** Triggers por linha geram N broadcasts; com 200 cards são 200 eventos e cada cliente refaz a query várias vezes. Debounce de invalidação no cliente (ex.: 300 ms) em src/lib/live.ts resolve.

### Lançar update e levar pendências (carry-over) (esforço M)

**Problema:** Todo update atrasa algo. Sem um fechamento, alguém arrasta dezenas de cards na mão ou o update fica com lixo, e o registro do que realmente saiu fica errado. Quando o lançamento quebra o jogo, ninguém anotou a versão do place para voltar.

**Como funciona:** Na página do update, admin clica 'Lançar update'. Diálogo: X feitos, Y pendentes (todos marcados). Destino dos pendentes: próximo update (padrão, por position), backlog ou um update novo. Campos 'versão do place antes' e 'versão publicada' (números do Version History) para rollback rápido. Ao confirmar: status Lançado, released_at, pendentes mudam de update, feitos ficam. Card adiado ganha 'adiado 2x' (laranja em 2, vermelho em 3), o que deixa o scope creep visível. Se houver checklist de publicação aberto, avisa e pede justificativa.

**Banco:** RPC public.close_release(p_release uuid, p_target uuid null, p_card_ids uuid[], p_place_before int null, p_place_published int null, p_override_note text null), SECURITY DEFINER, checa private.is_workspace_admin, transação única; grant execute a authenticated, revoke de anon. Colunas em releases: place_version_before int, place_version_published int, launch_override_note text, summary jsonb pequeno {total,done,carried}. cards.carry_count smallint not null default 0, incrementado pela RPC. Atividade release_changed já registra cada card.

**Depende de:** Updates do jogo: entidade por workspace + campo Update no card, Lista de concluídos (definir o que conta como pronto), Página do update: só o que entra nele, de todos os boards

**Riscos:** A RPC é SECURITY DEFINER: precisa validar que todos os p_card_ids pertencem ao release e ao workspace. Sem 'reabrir update' no início; um admin pode só editar o status.

### Checklist de publicação do update (esforço S)

**Problema:** Os bugs clássicos de update Roblox passam porque o checklist está na cabeça de quem publica: UI quebrada no celular, animação ou áudio da conta pessoal que não toca no jogo do grupo, DataStore sem migração, ID ou preço de gamepass errado, erro no Output.

**Como funciona:** Em configurações do workspace, o admin edita o checklist padrão (vem preenchido: testado em PC/celular fraco/tablet, Output sem erros client/server, migração de DataStore conferida, animações/áudios do grupo com permissão, IDs e preços de gamepass conferidos, versão do place anotada). Todo update novo nasce com uma cópia. Na página do update, aba 'Publicação': itens com responsável opcional, marcados ao vivo, mostrando quem marcou. 'Lançar update' com itens abertos exige justificativa, que fica no release.

**Banco:** workspaces.release_checklist jsonb (array de até 30 strings de até 200 caracteres, check por função), editável pela policy de update de workspace admins. public.release_checks: id, release_id FK cascade, text 1-200, done bool, assignee uuid null refs profiles, done_by, done_at, position text collate "C". Helper private.release_workspace(release_id); RLS select/update por is_workspace_member, insert/delete por admin. Trigger after insert on releases copia o template. Broadcast para release:<id>.

**Depende de:** Updates do jogo: entidade por workspace + campo Update no card, Página do update: só o que entra nele, de todos os boards

**Riscos:** Bloqueio duro irrita; por isso é aviso + justificativa, não proibição. A regra fica na RPC close_release, não só no cliente.

### Patch notes gerado a partir do update (esforço M)

**Problema:** As patch notes do Discord e do UpdateLog do jogo são escritas no fim, de memória: sempre esquecem algo ou vazam trabalho interno, e ninguém lembra de creditar quem fez.

**Como funciona:** Card ganha 'Nota para jogadores' (uma linha, até 280) e tipo (Novo, Mudança, Correção, Balanceamento, Evento). Só cards com nota entram, então trabalho interno fica fora. Na página do update, 'Patch notes' monta o texto com os cards feitos, agrupados por tipo, mais uma seção opcional de créditos gerada dos membros dos cards feitos. Editor para ajustar; o texto salvo não é sobrescrito sem pedir. Botões 'Copiar para Discord' (markdown) e 'Copiar texto puro' (TextLabel do jogo). Aviso '5 cards feitos sem nota' com link para eles.

**Banco:** cards.player_note text check (char_length <= 280), cards.note_kind text null check in ('new','change','fix','balance','event'), releases.patch_notes text check (<= 20000). Geração no cliente, sem Edge Function. Créditos sem tabela nova (card_members dos cards feitos). Seção própria no CardModal; CardTile não muda.

**Depende de:** Updates do jogo: entidade por workspace + campo Update no card, Lista de concluídos (definir o que conta como pronto), Página do update: só o que entra nele, de todos os boards

**Riscos:** Só vale se o time preencher a nota no card; o aviso de 'feitos sem nota' é o que segura o hábito. Créditos manuais de externos ficam de fora (o editor de texto resolve).

### Disciplinas do workspace (Script, Build, Modelagem, Animação, VFX, UI, Som) (esforço M)

**Problema:** Labels são por board e somem quando o card muda de board, então 'isso precisa de animação' não é confiável. O animador precisa varrer todos os boards para achar o que é da área dele.

**Como funciona:** Workspace nasce com 7 disciplinas (cor + nome), editáveis e reordenáveis pelo admin. No card, seletor 'Disciplinas' ao lado de Labels/Membros; CardTile mostra chips pequenos. Cada membro marca as próprias disciplinas na página de membros. FilterPopover ganha 'Disciplina' e o atalho 'Minha disciplina'. Página #/w/:wsId/queue ('Fila da minha disciplina'): cards de todos os boards que pedem minha disciplina e estão sem responsável, com botão 'Pegar' (insere card_members). Combina com o foco no update.

**Banco:** public.workspace_disciplines (id, workspace_id FK cascade, name 1-40, color key/#hex, position text collate "C"), seed por trigger after insert em workspaces (e backfill para os existentes). public.card_disciplines (PK card_id, discipline_id), trigger exige mesmo workspace; sobrevive à troca de board. public.member_disciplines (PK workspace_id, user_id, discipline_id): o próprio usuário edita as suas, admin edita todas. RLS via is_workspace_member / can_access_card. Broadcast: workspace_disciplines e member_disciplines para workspace:<id>; card_disciplines no ramo padrão (board + release). CARD_SELECT e filters.ts atualizados.

**Depende de:** nada

**Riscos:** private.cleanup_departed_member precisa apagar member_disciplines de quem sai. Três tabelas para um conceito: aceitável porque substitui o uso errado de labels, mas não criar 'labels de workspace' genéricas além disso.

### Templates de card e de checklist (esforço M)

**Problema:** Todo card de 'Nova arma', 'Novo mob' ou 'Animação' precisa das mesmas etapas (enviado pelo grupo, permissão dada à experiência, testado em mobile). Cada um escreve de um jeito e esquece etapas. Também cobre o caso de pipeline (modelo > rig > anim > VFX) sem criar entidade nova.

**Como funciona:** Cada workspace pode ter um board marcado como 'Templates'. Os cards dele são os modelos e são editados com a UI normal de board. No quick add de qualquer lista, 'Do template' lista esses cards e cria uma cópia com título, descrição, labels (casadas por nome+cor), disciplinas, checklists e capa. 'Adicionar checklist' oferece 'Do modelo' com checklists salvos do workspace ('Publicar animação', 'Checklist de bug').

**Banco:** boards.is_templates boolean default false (no máximo um por workspace via índice único parcial). Cards desse board saem de Minhas tarefas, página do update, busca e contagens filtrando pelo board. RPC public.create_card_from_template(p_template uuid, p_list uuid, p_position text), SECURITY INVOKER, copia card, checklists, checklist_items, card_labels por nome+cor e card_disciplines. public.checklist_templates (id, workspace_id, name 1-80, items text[] com até 50, created_by, created_at), RLS is_workspace_member, broadcast workspace:<id>.

**Depende de:** nada

**Riscos:** Um board de templates é mais simples que cards.is_template, que exigiria excluir templates de todas as queries. Attachments não são copiados (storage limitado a 1 GB); só a capa por cor.

### Quick add com tokens (esforço S)

**Problema:** Depois de uma reunião ou playtest, criar 15 cards exige abrir cada um para pôr dono, label e prazo.

**Como funciona:** No quick add (que já continua aberto com Enter): @kyoru atribui, #bug aplica a label do board com esse nome, !amanhã / !sexta / !25/12 define prazo, ^v1.4 define o update. Tokens viram chips enquanto digita e saem do título. Colar várias linhas oferece criar um card por linha. Com o foco no update ativo, o update já vem preenchido.

**Banco:** Sem schema. Parser novo em src/lib (datas relativas pt-BR e en via lib/dates.ts) e inserts que já existem em cards, card_members e card_labels.

**Depende de:** nada

**Riscos:** Títulos com '#' ou '@' legítimos: token só vale se casar com label/usuário existente; senão fica no título. O token ^ só funciona depois dos Updates.

### Bug de playtest com formulário estruturado (esforço M)

**Problema:** Bugs de playtest chegam pelo Discord como 'tá bugado', sem dispositivo, sem lado (client/server) e sem versão do place. Ninguém reproduz, e não se sabe em qual update o bug entrou ou foi corrigido. Bugs de celular fraco passam batido.

**Como funciona:** Botão 'Reportar bug' no header do board (atalho b): título, passos, esperado x obtido, frequência, dispositivos (PC, celular, tablet, console, VR), lado (client/server/ambos), versão do place, severidade, link de vídeo (YouTube/Medal/Streamable, sem upload) e log do Output. O card nasce na lista escolhida com selo de severidade no tile. CardModal mostra os campos num bloco editável. Filtros: severidade, dispositivo, 'só bugs'. 'Encontrado no update' liga ao release lançado; a correção vai para o update aberto (hotfix ou próximo).

**Banco:** cards.kind text not null default 'task' check in ('task','bug'). public.card_bug_details (card_id PK FK cascade, severity check in ('critical','high','medium','low'), frequency text check, devices text[], side text check, place_version int null, steps text <=4000, expected text <=1000, actual text <=1000, video_url text check '^https://' , output_log text <=8000, found_in_release_id uuid null refs releases on delete set null). RLS via can_access_card. Broadcast no ramo padrão. Activity 'bug_reported'. Sem papel 'tester' (YAGNI).

**Depende de:** Updates do jogo: entidade por workspace + campo Update no card

**Riscos:** Texto curto, custo de banco desprezível. 'Duplicado de' fica de fora no início (arquivar + comentário resolve).

### Assets Roblox no card (IDs, tipo, dono, permissão) + página 'Assets do jogo' (esforço M)

**Problema:** A dor mais repetida em time Roblox: animação ou áudio enviado pela conta pessoal que não toca no jogo do grupo, permissão por experiência esquecida, e ID perdido em mensagem do Discord, com o scripter colando o ID errado.

**Como funciona:** Seção 'Assets Roblox' no CardModal: colar ID ou link (create.roblox.com / roblox.com/library); o app extrai o número. Tipo (Animação, Áudio, Mesh, Imagem, Package, Model, Gamepass, Dev Product com preço), dono (grupo/usuário), status (enviado, em moderação, aprovado, permissão dada). Botão copiar 'rbxassetid://123' e link para o dashboard. Dono 'usuário' mostra alerta amarelo no card e no tile. Página #/w/:wsId/assets: busca por ID ou nome, filtro por tipo e por alerta, link para o card. Sem thumbnails (API Roblox sem CORS exigiria proxy).

**Banco:** public.card_assets (id, card_id FK cascade, roblox_id bigint, kind text check, name text <=80, owner_kind check in ('group','user'), status text check, price_robux int null, created_by, created_at), índice em roblox_id. Colunas em workspaces: roblox_group_id bigint, roblox_universe_id bigint, live_place_id bigint, test_place_id bigint (editáveis por admin em WorkspaceSettingsPage; também servem de link para o Version History no lançamento). RLS via can_access_card; broadcast ramo padrão.

**Depende de:** nada

**Riscos:** Status é manual: o board não consulta a Roblox, então pode ficar desatualizado. O item do checklist de publicação 'animações com permissão' pode apontar para o filtro de alerta desta página.

### Notificações in-app: menções, atribuição e lembretes de prazo (esforço M)

**Problema:** Comentário para o scripter só funciona se ele abrir o card por acaso, e prazo vencido só aparece para quem olha o board. O time volta a cobrar no Discord e o board perde o sentido.

**Como funciona:** No comentário, '@' abre autocomplete dos membros do workspace (directory_users) e insere @username. Sino no AppShell com contagem de não lidas ao vivo. Tipos: menção, atribuído ao card, comentário em card meu, vence em 24h, atrasado, desbloqueado (quando existir dependência). Clique abre o card e marca como lida; 'marcar tudo como lido'; atalho G I.

**Banco:** public.notifications (id, user_id refs profiles, actor_id, card_id FK cards on delete cascade, board_id, type text check in ('mention','assigned','comment','due_soon','overdue','unblocked'), due_at timestamptz null, read_at, created_at). RLS: select e update(read_at) só user_id = auth.uid(); sem insert de cliente. Triggers SECURITY DEFINER: comments extrai @username com a regex de username, cruza com membros do workspace e ignora o autor; card_members insert gera 'assigned' (não para si mesmo); comentário em card onde sou membro gera 'comment'. pg_cron de hora em hora chama private.send_due_reminders() com índice único parcial (user_id, card_id, type, due_at) para não repetir. Broadcast user:<id>. Limpeza: apagar lidas com mais de 30 dias no próprio job.

**Depende de:** nada

**Riscos:** Volume: 20 pessoas geram poucos milhares de linhas por mês; a limpeza mantém isso pequeno. pg_cron é gratuito, mas o projeto pausa após 7 dias sem uso, e aí os lembretes param (aceitável). Comentário editado não reenvia menção.

### Dependências entre cards (bloqueado por) (esforço M)

**Problema:** Em jogo quase tudo espera outra área: a animação espera o rig, o script espera a UI. O gargalo só aparece quando alguém pergunta no Discord.

**Como funciona:** Seção 'Bloqueado por / Bloqueia' no CardModal com picker de cards do workspace (reusa a busca). CardTile mostra cadeado vermelho enquanto algum bloqueador está aberto. Quando o último fecha (feito, arquivado ou lista de concluídos), os membros do card bloqueado recebem 'desbloqueado'. Filtro 'Bloqueados'; a página do update ganha o bloco 'Bloqueados'.

**Banco:** public.card_dependencies (blocker_id FK cards cascade, blocked_id FK cards cascade, created_by, created_at, PK (blocker_id, blocked_id), check blocker_id <> blocked_id). Trigger exige mesmo workspace e recusa ciclo direto. RLS via can_access_card nos dois lados. Broadcast para board:<id> dos dois cards. 'Feito' = private.card_is_done. Trigger AFTER UPDATE em cards (e em lists.is_done) insere notifications 'unblocked'.

**Depende de:** Lista de concluídos (definir o que conta como pronto), Notificações in-app: menções, atribuição e lembretes de prazo

**Riscos:** Ciclos indiretos (A>B>C>A) não são barrados no início; são raros e inofensivos (só cadeado). A notificação 'unblocked' é a parte que depende das notificações; o cadeado funciona sem ela.

### Notificações no Discord por webhook (com menção pelo discord_id) (esforço M)

**Problema:** Times Roblox vivem no Discord. Ninguém abre o board para descobrir que o modelo ficou pronto, que entrou bug crítico ou que o update foi lançado.

**Como funciona:** Em configurações do workspace, admin cola um ou mais webhooks do Discord e escolhe eventos: card concluído, bug crítico criado, menção, update mudou de status ou foi lançado (posta as patch notes), prazo vencendo amanhã. Filtro opcional por board. Mensagem em embed com título, link #/b/.../c/... e <@discord_id> de quem precisa agir. Botão 'Enviar teste'. O URL nunca volta para o cliente (mostra só '...abcd').

**Banco:** private.discord_webhooks (id, workspace_id, url, events text[], board_id null, created_by), no schema private. RPCs SECURITY DEFINER add/remove/list_discord_webhooks (list devolve URL mascarado), só admin de workspace. Entrega: trigger AFTER INSERT em public.activity chama pg_net.http_post para a Edge Function nova discord-notify (service role resolve discord_id, monta embed, agrupa rajadas). Prazo de amanhã pelo pg_cron já criado.

**Depende de:** Lista de concluídos (definir o que conta como pronto)

**Riscos:** Discord limita cerca de 30 mensagens/min por webhook: ações em massa precisam agrupar em uma mensagem. pg_net e Edge Functions estão no plano free (500k invocações/mês sobra). Mensagens de evento 'card concluído' só existem se activity registrar mudança de lista para lista de concluídos (card_moved já existe). Verificar com a doc atual do Supabase que pg_net está habilitado no projeto.

## Bom ter

### Hotfix ligado ao update (esforço S)

**Problema:** Depois do lançamento aparecem bugs. Um 'v1.4.1' solto perde a ligação com o update que quebrou e se mistura com o próximo update grande.

**Como funciona:** Num update lançado, 'Criar hotfix' cria v1.4.1 (versão sugerida) ligado ao pai, com data alvo curta. Aparece aninhado sob o pai no planejamento e na página do update. No picker de update do card, hotfixes abertos aparecem no topo. Lançamento e patch notes iguais aos de um update normal.

**Banco:** releases.parent_id uuid null references releases on delete set null; trigger exige mesmo workspace. Nada mais.

**Depende de:** Updates do jogo: entidade por workspace + campo Update no card, Lançar update e levar pendências (carry-over)

**Riscos:** Sem isso, um update comum chamado v1.4.1 já resolve 80%; por isso é nice.

### Code freeze e controle de escopo (esforço S)

**Problema:** Na semana do lançamento entra 'só mais uma coisinha', que quebra o teste final, e ninguém sabe o que entrou depois do planejamento.

**Como funciona:** Update ganha data de freeze (na timeline e no cabeçalho). Depois dela, card que entra no update ganha o chip 'após freeze' e a página mostra a seção 'Entrou depois do freeze'. Por padrão é só aviso; o admin pode ligar 'bloquear após freeze' no update, e aí só admin adiciona (com confirmação). Tirar card do update continua livre.

**Banco:** releases.freeze_at timestamptz null, releases.freeze_locked boolean default false, cards.release_set_at timestamptz preenchido pelo trigger quando release_id muda. Em cards_before_write: se freeze_locked e now() > freeze_at e não é admin, raise com código fixo traduzido no cliente via i18n.

**Depende de:** Updates do jogo: entidade por workspace + campo Update no card, Página do update: só o que entra nele, de todos os boards

**Riscos:** Bloqueio duro também barra ações em massa e carry-over de membros comuns: a RPC de lançamento roda como admin, então ok. Aviso suave é o padrão para não irritar.

### Limite WIP e idade do card (esforço S)

**Problema:** Não há como ver o que está parado: um card passa 9 dias em 'Review' e 'Fazendo' vira depósito.

**Como funciona:** Menu da lista: 'Limite WIP'. Cabeçalho mostra 3/4 e fica vermelho ao passar (só aviso, nunca bloqueia arrasto). Cards fora de listas de concluídos mostram 'há 9d aqui' a partir de 5 dias na mesma lista.

**Banco:** lists.wip_limit smallint null check (> 0), cards.list_entered_at timestamptz default now(), atualizado em cards_before_write quando list_id muda; backfill com updated_at. Entra no CARD_SELECT e em lib/types.ts.

**Depende de:** Lista de concluídos (definir o que conta como pronto)

**Riscos:** Desbotar o card com o tempo (aging do Trello) fica de fora: o badge basta e não briga com a paleta.

### Command palette Ctrl+K e atalhos sobre o card (esforço M)

**Problema:** Atribuir, mover e etiquetar com o mouse custa muitos cliques por dia. O '/' atual só busca boards e cards pelo nome.

**Como funciona:** Ctrl+K abre o SearchDialog expandido: boards, cards (incluindo texto da descrição) e ações (ir para board, Minhas tarefas, trocar foco de update, tema, idioma). Com o mouse sobre um CardTile ou card aberto: Espaço me atribui, L labels, M membros, D datas, C arquiva. ShortcutsDialog (?) atualizado.

**Banco:** Sem schema. RPC leve search_cards(p_q text), SECURITY INVOKER, ilike em title e description::text, limit 10.

**Depende de:** nada

**Riscos:** ilike em description::text faz seq scan; ok em milhares de cards. Atalhos de uma tecla precisam ser desligados dentro de inputs e do editor Tiptap.

### Cards recorrentes (esforço S)

**Problema:** Tarefas fixas do jogo (rotacionar a loja semanal, admin abuse, conferir analytics, backup do place) dependem da memória de alguém.

**Como funciona:** Num card do board de templates, 'Repetir': diária, semanal (dias) ou mensal (dia do mês), lista de destino e prazo relativo. Na hora marcada o card aparece sozinho na lista, ao vivo. O template mostra a próxima execução.

**Banco:** public.card_recurrences (card_id PK refs cards, target_list_id, freq check in ('daily','weekly','monthly'), weekdays smallint[] null, month_day smallint null, due_offset_days smallint null, next_run_at timestamptz, active boolean). RLS via can_access_card. pg_cron de hora em hora chama private.run_recurrences(), que reusa a cópia de create_card_from_template em modo definer e avança next_run_at.

**Depende de:** Templates de card e de checklist

**Riscos:** Projeto pausado após 7 dias sem uso não roda o cron; ao voltar, rodar só a próxima ocorrência (não recriar todas as perdidas).

### Novidades desde a última visita (esforço S)

**Problema:** Quem fica dois dias fora volta sem saber o que mudou; o feed atual é por board e não marca o que é novo para mim.

**Como funciona:** HomePage e WorkspacePage mostram em cada board a contagem 'desde sua última visita' (cards novos, concluídos, comentários). ActivityPanel abre com divisor 'Novo' na posição da última visita. Abrir o board atualiza a marca.

**Banco:** public.board_visits (user_id default auth.uid(), board_id FK cascade, last_seen_at, PK (user_id, board_id)), padrão de board_stars; RLS só o próprio. Upsert no máximo 1 por minuto. RPC board_unseen_counts(p_workspace), SECURITY INVOKER, conta activity por tipo com created_at > last_seen_at.

**Depende de:** nada

**Riscos:** Ponto por card alterado fica de fora (exigiria comparar updated_at com cada visita; ruído alto). Notificações e Minhas tarefas já cobrem o essencial, por isso é nice.

### Calendário LiveOps (eventos temporários x updates) (esforço M)

**Problema:** Evento com data fixa (Halloween, Natal, double XP, admin abuse) não pode atrasar, e as datas de eventos e updates ficam em lugares diferentes.

**Como funciona:** Página #/w/:wsId/calendar em visão de mês: barras de Evento (anúncio, início, fim) e de Update (data alvo), mais prazos de cards como pontos. Cada evento liga ao update que o entrega e tem notas e resultado pós-evento (CCU pico, receita, colados à mão). Reaproveita lib/dates.ts e o estilo do DateRangeCalendar.

**Banco:** public.live_events (id, workspace_id, name 1-80, color, announce_at date null, starts_at, ends_at, release_id null FK releases on delete set null, notes <=4000, results <=2000, created_by, created_at). RLS is_workspace_member; broadcast workspace:<id>. Prazos dos cards por query do intervalo visível.

**Depende de:** Updates do jogo: entidade por workspace + campo Update no card

**Riscos:** Sobrepõe a timeline do planejamento; só construir se o time faz eventos com frequência. Um update com data alvo já cobre eventos simples.

## Descartadas

- **Etapas de pipeline no card (Hero card de asset):** Duas tabelas novas, status por etapa e faixa no tile para um problema que templates de checklist + disciplinas + dependências entre cards já resolvem. Etapa com dono vira um segundo sistema de checklist. Reavaliar só se, depois de usar templates e dependências, o time ainda perder a etapa em que o asset parou.
- **Onde está: Studio / Test place / Live:** Redundante: listas de concluídos ('Testado', 'No live') e o status do update já respondem 'isso já está no jogo?'. Card feito num update Lançado está no live; feito num update aberto não está. Um terceiro eixo de status manual fica desatualizado.
- **Meta da semana (sprint leve dentro do update):** Especulativo (a própria proposta diz para construir só se o time usar metas semanais). Prazo + 'Esta semana' em Minhas tarefas + foco no update cobrem o caso sem coluna nova.
- **Views salvas (tabela saved_views):** Com filtro na URL, foco no update persistido, 'só meus' e filtro por disciplina, a tabela de views salvas vira peso. A parte útil (filtro na URL) foi absorvida em 'Foco no update'.
- **Créditos de contribuidores por update (como feature própria):** A lista de quem fez o quê sai de card_members dos cards feitos e foi absorvida como seção opcional das patch notes. Tabela release_credits_extra é YAGNI: o editor de texto das notas resolve créditos externos.
- **GDD leve: páginas de design ligadas a cards:** Esforço L, fora do escopo de QoL de organização, e o próprio projeto o marca para uma fase posterior. Corpo Tiptap em jsonb cresce rápido contra os 500 MB do plano free. Até lá, um board 'Design' com cards de descrição rica cobre o uso.
