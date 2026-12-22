# Notificações no site (spec)

Pedido do usuário (2026-12-21): "Notificações no site". Hoje um comentário para alguém, uma tarefa nova ou um prazo vencendo só aparecem para quem abre o cartão por acaso. O objetivo é um sino no topo do site, com contagem ao vivo, que avisa a pessoa e leva direto ao cartão.

## Tipos

| type | Quem recebe | Quando | Ator |
|---|---|---|---|
| `mention` | quem foi marcado com `@username` | comentário novo | autor do comentário |
| `comment` | membros do cartão (menos o autor e quem já recebeu `mention` por esse comentário) | comentário novo | autor |
| `assigned` | a pessoa adicionada ao cartão | insert em card_members, quando quem adiciona não é a própria pessoa (Pegar tarefa não gera) | auth.uid() |
| `function_task` | quem tem a função, no workspace do cartão | cards.function_id passa a ter valor (insert ou update que muda o valor), cartão sem membros e não arquivado | auth.uid() |
| `due_soon` | membros do cartão | job de hora em hora: prazo nas próximas 24 h, cartão não feito | null |
| `overdue` | membros do cartão | job de hora em hora: prazo já passou (até 7 dias atrás), cartão não feito | null |

Regras comuns a todos:
- Nunca notificar o próprio ator.
- O destinatário precisa ser membro (qualquer papel, inclusive Visualizador) do workspace do cartão e ter perfil não desativado (`profiles.disabled = false`).
- Cartão arquivado, ou em quadro arquivado, não gera notificação.
- "Feito" segue a regra do site: `private.card_is_done(due_done, list_id)` (lista de concluídos ou due_done).
- Comentário editado não reenvia menção.

## Banco (migração `20261221200000_notifications.sql`)

Tabela `public.notifications`:
- `id uuid pk default gen_random_uuid()`
- `user_id uuid not null references profiles on delete cascade` (destinatário)
- `actor_id uuid references profiles on delete set null`
- `type text not null check (type in ('mention','comment','assigned','function_task','due_soon','overdue'))`
- `card_id uuid not null references cards on delete cascade`
- `comment_id uuid references comments on delete cascade` (mention e comment)
- `function_id uuid references team_functions on delete cascade` (function_task)
- `due_at timestamptz` (due_soon e overdue: o prazo que gerou o aviso, para não repetir)
- `read_at timestamptz`, `created_at timestamptz not null default now()`

Índices: `(user_id, created_at desc)`; único parcial `(user_id, card_id, type, due_at) where type in ('due_soon','overdue')`.

Acesso:
- RLS ligado. select: `user_id = auth.uid()` e `private.is_active_user()`. update: idem no using e no with check.
- Grants: `select` e `update (read_at)` para authenticated. Sem insert e sem delete pelo cliente. anon nada.
- Inserts só por funções `security definer` com `set search_path = ''`, num helper `private.notify(...)` que aplica as regras comuns e manda o aviso ao vivo.

Ao vivo:
- Tópico novo `inbox:<user_id>`, liberado em `private.can_access_realtime_topic` só para o próprio usuário ativo (recriar a função a partir da versão mais nova, em 20261221160000, mantendo todos os tópicos existentes).
- Cada insert (e cada mudança de read_at, para outras abas do mesmo usuário) chama `private.send_change('inbox:' || user_id, 'notifications', op)`. O job manda um aviso por usuário, não um por linha.

Menções: regex `(^|[^a-z0-9_.@])@([a-z0-9_.]{3,24})` no corpo em minúsculas (a mesma regra de username do perfil), sem repetir pessoa no mesmo comentário. Se a captura não for um username, tenta de novo sem os pontos do fim ("valeu @theo." marca theo); a captura exata ganha. O site usa a mesma regra no destaque.

Job de prazo `private.send_due_reminders()`:
- Gera due_soon e overdue com `on conflict do nothing` no índice único parcial.
- Limpeza: apaga lidas com mais de 30 dias e qualquer uma com mais de 90 dias.
- Agendado de hora em hora com pg_cron, só se a extensão existir (`pg_available_extensions`), por `execute`, de forma idempotente (o checador local PGlite não tem pg_cron). Nome do job: `gamedev-due-reminders`.

## Site

- `src/api/notifications.ts`: lista das 50 mais novas (com o cartão: título e board_id; nome do quadro; ator: nome, cor e foto; trecho do comentário; nome da função), contagem de não lidas (head count), marcar uma como lida, marcar todas (`.is('read_at', null)` porque o Supabase exige WHERE). Linhas cujo cartão não aparece (sem acesso) ficam de fora.
- Sino no cabeçalho do AppShell, antes do botão de tema: ícone com bolinha de contagem (9+), pop curto quando o número sobe. Abre um painel (popover) com título, "Marcar tudo como lido", lista e estado vazio. Não lidas têm um ponto e fundo levemente destacado.
- Texto de cada linha (pt e en, namespace i18n `notifications`): "Kyros mencionou você", "Kyros colocou você no cartão", "Kyros comentou", "Nova tarefa para Scripter", "Vence em 3 h", "Atrasado". Abaixo: título do cartão, trecho do comentário (uma linha) e "nome do quadro · há 5 min".
- Clicar numa linha marca como lida, fecha o painel e abre `/b/:boardId/c/:cardId`.
- Ao vivo por `inbox:<me>` em qualquer página. Quando chega uma nova (depois da primeira carga), um toast curto com "Abrir".
- Título da aba com a contagem: "(3) Gamedev Board".
- Atalho `g i` abre o painel; entra na lista de atalhos.
- Comentários: digitar `@` no campo (novo e edição) abre a lista dos membros do workspace filtrada pelo que vem depois do @; setas, Enter/Tab escolhem, Esc fecha; insere `@username `. No texto do comentário, `@username` de alguém conhecido aparece destacado.
- Visual: o mesmo do site (tokens de cor, bordas, sombras e animações curtas que já existem). Nada de brilho, gradiente ou animação exagerada.

## Fora do escopo
Notificação por e-mail, Discord, preferências por tipo, apagar notificação, "desbloqueado" (não existem dependências).
