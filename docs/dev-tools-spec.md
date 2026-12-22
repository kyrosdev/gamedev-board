# Bloqueado por, modelos de cartão e avisos no Discord (spec)

Pedido do usuário (2026-12-22): "bloqueado por", "modelos de cartão" e avisos no Discord por webhook (sem bot). Equipe de ~20 pessoas, Supabase free.

Regras gerais (valem para as três):
- Visual igual ao resto do site: tokens de cor, bordas, sombras e animações curtas que já existem (`Pop`, `Button`, `Confirm`, `SideButton`, `Section`). Nada de brilho, gradiente ou emoji na UI.
- Todo texto de UI em pt e en, em namespaces i18n próprios (`src/i18n/pt/<ns>.ts` e espelho `en`), registrados em `pt/index.ts` e `en/index.ts`.
- Visualizador (viewer) só vê. Escrever exige `private.can_edit_*` (owner, admin, member).
- Migrações idempotentes ("safe to run twice"), funções `security definer` com `set search_path = ''`, `revoke execute ... from public, anon, authenticated` nas privadas, UPDATE/DELETE sempre com WHERE (pg_safeupdate).
- Nunca usar travessão (em dash) em código, comentário ou texto.
- Ao vivo: usar `private.send_change(topic, tbl, op)` nos tópicos que já existem (`board:<id>`, `workspace:<id>`, `tasks:<user>`). Nenhum tópico novo.

## 1. Bloqueado por

Um cartão pode esperar outros cartões do mesmo workspace (podem ser de outro quadro). Enquanto algum deles não estiver feito, o cartão mostra um cadeado.

### Banco (`20261222120000_card_blockers.sql`)
Tabela `public.card_blockers`:
- `card_id uuid not null references cards on delete cascade` (o cartão que espera)
- `blocker_id uuid not null references cards on delete cascade` (o cartão que precisa terminar antes)
- `created_by uuid references profiles on delete set null default auth.uid()`, `created_at timestamptz not null default now()`
- PK `(card_id, blocker_id)`, check `card_id <> blocker_id`, índice em `blocker_id`.
- Nomes das FKs fixos para os embeds do PostgREST: `card_blockers_card_id_fkey` e `card_blockers_blocker_id_fkey`.

Trigger before insert (security definer):
- Os dois cartões no mesmo workspace (`private.board_workspace(private.card_board(x))`), senão erro `blocker_other_workspace`.
- Sem ciclo: se `card_id` já é alcançável a partir de `blocker_id` seguindo blocker_id -> seus blockers (CTE recursiva), erro `blocker_cycle`.
- Limite de 20 blockers por cartão (`blocker_limit`).
- Erros com `raise exception using errcode = 'P0001', message = '<código>'` para o site mapear o texto.

RLS: select se `private.can_access_card(card_id)`; insert e delete se `private.can_edit_card(card_id)` e `private.can_access_card(blocker_id)`. Grants: select, insert, delete para authenticated. Sem update.

"Aberto" = cartão não arquivado e não feito (`private.card_is_done(due_done, list_id)` no banco, `isCardDone` no site). Blocker arquivado não bloqueia.

Ao vivo:
- insert/delete em card_blockers: `board:<quadro do card_id>` e, se diferente, `board:<quadro do blocker_id>`.
- Quando um cartão muda `done_at` ou `archived_at`, ou é apagado: `board:<quadro>` de cada cartão que ele bloqueia, só para quadros diferentes do dele (o próprio quadro já recebe o evento normal). Um aviso por quadro.

### Site
- `CARD_SELECT` (src/api/board.ts) ganha `blockers:card_blockers!card_blockers_card_id_fkey(blocker:cards!card_blockers_blocker_id_fkey(id, due_done, archived_at, list:lists(is_done)))`. `BoardCard` ganha `blocked_count: number` = blockers abertos. `toBoardCard` calcula. O otimista de `useCreateCard` usa 0.
- `src/api/blockers.ts`: `useCardBlockers(boardId, cardId)` (lista "Bloqueado por" e "Bloqueia" com id, título, board_id, nome do quadro, feito/arquivado), `useAddBlocker`, `useRemoveBlocker` (invalidam `qk.card` e `qk.board` dos dois quadros), `useSearchWorkspaceCards(workspaceId, query)` (cartões não arquivados do workspace por título, `ilike`, até 20, ignorando o próprio e os já ligados).
- `src/card/CardBlockers.tsx` exporta:
  - `CardBlockers({ card, workspaceId, canEdit })`: seção com ícone `Lock`, título "Dependências". Duas listas: "Bloqueado por" e "Bloqueia". Cada linha: marca de feito (`CircleCheck` verde) ou aberto, título (link para `/b/:board/c/:card`), nome do quadro quando é outro quadro, e botão remover (só `canEdit`). Some quando não tem nada e `!canEdit`. Se tem blocker aberto, uma faixa curta no topo: "Esperando 2 cartões".
  - `BlockerPicker({ card, workspaceId, trigger })`: `Pop` com campo de busca e lista de resultados; Enter ou clique adiciona. Erros do banco viram texto (ciclo, outro workspace, limite).
- `CardTile`: badge com `Lock` e o número quando `blocked_count > 0` e o cartão não está feito, com title "Bloqueado por N cartões". Cor de aviso (a mesma família do "Atrasado", mais suave).
- CardModal (fiação feita pelo supervisor): `<CardBlockers>` depois de Checklists; no grupo "Adicionar ao cartão", botão "Bloqueado por" com `BlockerPicker`.
- i18n namespace `blockers`.

## 2. Modelos de cartão

Por workspace. Guardam título, descrição, cor de capa, ramo, "Para" (função) e checklists (só texto dos itens).

### Banco (`20261222121000_card_templates.sql`)
Tabela `public.card_templates`:
- `id uuid pk default gen_random_uuid()`, `workspace_id uuid not null references workspaces on delete cascade`
- `name text not null check (char_length between 1 and 80)`
- `title text not null check (1..500)`, `description jsonb`
- `cover_color text` com o mesmo check de `cards.cover_color` (`'^(#[0-9a-fA-F]{6}|[a-z][a-z0-9-]{0,39})$'`)
- `area_id uuid references areas on delete set null`, `function_id uuid references team_functions on delete set null`
- `checklists jsonb not null default '[]'`: array de `{ "title": text 1..200, "items": [text 1..500] }`, até 10 checklists e 50 itens cada (check por função imutável `private.valid_template_checklists(jsonb)`).
- `position text collate "C" not null`, `created_by ... default auth.uid()`, `created_at`, `updated_at`.

RLS: select se membro do workspace (`private.is_workspace_member` ou o helper equivalente que existir); insert, update e delete se `private.can_edit_workspace(workspace_id)`. Ao vivo: `workspace:<id>` com tabela `card_templates`.

RPC `public.create_card_from_template(p_template uuid, p_list uuid, p_position text, p_title text default null, p_release uuid default null) returns uuid`:
- `security invoker` (as políticas de cards e checklists valem). Confere que o modelo e a lista são do mesmo workspace.
- Cria o cartão (título = `p_title` aparado ou o do modelo, descrição, capa, ramo, função, release), depois as checklists e itens com positions válidos de fractional indexing (`a0`, `a1`, ... na ordem; até 62 por nível com os dígitos base62 `0-9A-Za-z`).
- Devolve o id do cartão.

### Site
- `src/api/templates.ts`: tipo `CardTemplate`; `useCardTemplates(workspaceId)` (chave `['ws', wsId, 'templates']`, que já é invalidada pelo tópico do workspace), `useSaveTemplate` (insert/update), `useDeleteTemplate`, `useCreateCardFromTemplate(boardId)`, `templateFromCard(card: CardDetail, name)`, e `SUGGESTED_TEMPLATES(lang)` com 4 modelos de jogo: Bug (checklist Reproduzir / Corrigir / Testar), Nova arma ou item (Modelo 3D, Animação, Script, Efeitos e som, Balanceamento, Teste), Novo NPC ou inimigo (Modelo, Rig e animações, IA, Drops, Teste), Nova tela de UI (Layout, Arte, Script, Mobile, Teste).
- `src/components/templates/TemplatesSection.tsx` exporta `TemplatesSection({ workspaceId, canEdit })` para Configurações do workspace: lista (nome, quantas checklists e itens), renomear (`RenameDialog`), apagar (`Confirm`), botão "Adicionar modelos sugeridos" (só insere os que não existem pelo nome). Estado vazio explica que se cria um modelo a partir de um cartão.
- `src/components/templates/SaveAsTemplate.tsx` exporta `SaveAsTemplate({ card, workspaceId, trigger })`: `Pop` com campo de nome (padrão: título do cartão) e Salvar; toast de sucesso.
- `src/components/templates/TemplatePicker.tsx` exporta `TemplatePicker({ workspaceId, onPick(template), trigger })`: `Pop` com a lista dos modelos; vazio = texto + link para Configurações.
- Composer de cartão em `src/board/ListColumn.tsx` (dono: agente de modelos): botão pequeno "Modelo" ao lado de "Adicionar cartão". Escolher um modelo cria o cartão no fim da lista com o título digitado (se houver) ou o do modelo, respeitando o foco de update (`releaseForNewCard`), e abre o cartão (`/b/:board/c/:card`).
- CardModal (fiação feita pelo supervisor): botão "Salvar como modelo" no grupo Ações.
- WorkspaceSettingsPage (fiação feita pelo supervisor): `<TemplatesSection>` para quem pode editar.
- i18n namespace `templates`.

## 3. Avisos no Discord (webhook)

Por workspace. Owner/admin do workspace ou admin do site cola a URL do webhook e escolhe os eventos. A URL nunca volta para o navegador depois de salva (só "conectado" e o final da URL).

### Banco (`20261222122000_discord_webhooks.sql`)
- `create extension if not exists pg_net` (por `execute`, só se existir em `pg_available_extensions`; o checador local não tem). Chamadas a `net.http_post` dentro de plpgsql (não valida na criação).
- `private.discord_webhooks(workspace_id uuid pk references workspaces on delete cascade, url text not null, events text[] not null default '{card_created,card_done,card_assigned,due_soon,overdue}', last_test_request bigint, updated_by uuid, updated_at timestamptz)`. URL aceita (RPC e site): `'^https://((ptb|canary)\.)?(discord|discordapp)\.com/api/(v[0-9]+/)?webhooks/[0-9]{5,25}/[A-Za-z0-9_-]{20,100}$'` (URLs copiadas do Discord PTB/Canary e caminhos versionados). A RPC grava sempre a forma `https://discord.com/api/webhooks/...`, que é o que o check da tabela valida.
- `private.discord_outbox(id bigserial pk, workspace_id uuid references workspaces on delete cascade, kind text, embed jsonb not null, mention_ids text[] not null default '{}', created_at timestamptz default now(), sent_at timestamptz)` com índice parcial `where sent_at is null`.
- `private.discord_due_sent(card_id uuid references cards on delete cascade, kind text, due_at timestamptz, primary key (card_id, kind, due_at))`.

Eventos (cada um só se o workspace tem webhook e o evento está em `events`):
| kind | quando | texto do embed (pt) |
|---|---|---|
| `card_created` | insert em cards (não arquivado) | "Novo cartão" + título, "Quadro › Lista", autor |
| `card_done` | `done_at` passa de null para valor porque o cartão mudou de lista ou de `due_done` (marcar uma lista como "feito" não avisa os cartões dela) | "Concluído" + título, quem concluiu |
| `card_assigned` | insert em card_members | "<ator> colocou <pessoa> no cartão" (ou "<pessoa> pegou a tarefa" quando é a própria) |
| `due_soon` | job de hora em hora: prazo nas próximas 24 h, não feito | "Vence em <tempo>" |
| `overdue` | job: prazo passou (até 7 dias), não feito | "Atrasado" |
- Cartão em quadro, lista ou cartão arquivado não gera aviso.
- Embed: `title` = título do cartão (até 256), `url` = `https://kyrosdev.github.io/gamedev-board/#/b/<board>/c/<card>` (helper `private.card_url`), `description` = linha do evento, `footer.text` = "Quadro › Lista", `color` por tipo (criado azul, concluído verde, atribuído roxo, vence amarelo, atrasado vermelho), `timestamp`.
- Menção: quem tem `profiles.discord_id` vira `<@id>` no `content` (atribuído: a pessoa; prazos: membros do cartão). `allowed_mentions: { "parse": [], "users": [ids] }`.
- Sem `username`/`avatar_url` próprios: usa o do webhook.
- `due_soon`/`overdue` usam `discord_due_sent` para mandar uma vez por prazo. Função `private.queue_discord_due()` agendada com pg_cron `gamedev-discord-due` a cada hora (`'5 * * * *'`).

Envio (`private.flush_discord_outbox()`), pg_cron `gamedev-discord-flush` a cada `'10 seconds'`:
- Por workspace com webhook: pega até 10 eventos não enviados mais antigos, monta UMA mensagem (`embeds` até 10, `content` com as menções sem repetir), `net.http_post(url, body, headers => '{"Content-Type":"application/json"}')`, marca `sent_at`. No máximo 1 mensagem por workspace por rodada (6/min, abaixo do limite do Discord).
- Eventos de workspace sem webhook não entram na fila. Eventos com mais de 1 hora e não enviados são descartados. Enviados com mais de 1 dia são apagados.

RPCs públicas (security definer, só owner/admin do workspace ou admin do site; senão erro `forbidden`):
- `get_discord_settings(p_workspace uuid) returns table(connected boolean, url_hint text, events text[])` (url_hint = últimos 4 caracteres).
- `set_discord_settings(p_workspace uuid, p_url text, p_events text[])`: `p_url` null mantém a atual (erro `discord_no_url` se não existe); valida URL (`discord_bad_url`) e eventos.
- `remove_discord_webhook(p_workspace uuid)`.
- `test_discord_webhook(p_workspace uuid) returns bigint`: manda na hora uma mensagem "Avisos do Gamedev Board ligados neste canal." e devolve o id do pedido do pg_net (guardado em `last_test_request`).
- `discord_test_result(p_workspace uuid, p_request bigint) returns integer`: status HTTP de `net._http_response` (null enquanto não chegou, e null para qualquer id que não seja o último teste do workspace).

### Site
- `src/api/discord.ts`: `useDiscordSettings(workspaceId, enabled)`, `useSaveDiscordSettings`, `useRemoveDiscordWebhook`, `useTestDiscordWebhook` (chama o teste, espera ~2,5 s, lê o resultado até 3 vezes; 2xx = ok).
- `src/components/discord/DiscordSection.tsx` exporta `DiscordSection({ workspaceId })` para Configurações (só quem gerencia): passo a passo curto de como criar o webhook (Configurações do canal > Integrações > Webhooks > Novo webhook > Copiar URL), campo de URL (tipo password-like não: texto normal, `autoComplete="off"`), checkboxes dos 5 eventos, Salvar, "Enviar teste" com resultado, "Desconectar" (`Confirm`). Conectado mostra "Conectado (…abcd)" e o campo fica vazio com placeholder "Colar nova URL para trocar".
- Nota na seção: menções no Discord só para quem tem Discord ID no perfil.
- WorkspaceSettingsPage (fiação feita pelo supervisor).
- i18n namespace `discord`.

## Fora do escopo
Bot do Discord, DM, comandos, escolher quadros por webhook, aviso "desbloqueado" no sino, etiquetas nos modelos, filtro "bloqueados" no quadro.
