# MCP do Gamedev Board

Servidor MCP local (stdio) que deixa o Claude Code mexer no quadro como um membro normal, a conta `claude`.

Ele entra com a chave publicável e usuário/senha, igual ao site. Então passa pelas mesmas regras de acesso (RLS) que qualquer pessoa: só vê os workspaces em que a conta é membro, e um papel de leitor não edita nada. Tudo o que ele faz aparece no site como feito por `@claude` (atividade, notificações, comentários). Nunca use a service role key aqui: o servidor recusa essa chave.

## 1. Criar a conta no site

1. Entre como admin do site e abra o painel de admin. Em **Criar conta**, crie o usuário `claude` com uma senha forte.
2. Em cada workspace que o Claude deve ver, abra **Membros > Adicionar pessoa** e adicione `@claude` com o papel **Membro**.

## 2. Configurar

Na pasta `mcp/`:

```bash
npm install
cp .env.example .env
```

Preencha o `.env`:

- `GAMEDEV_SUPABASE_URL`: a mesma `VITE_SUPABASE_URL` do site.
- `GAMEDEV_SUPABASE_KEY`: a mesma `VITE_SUPABASE_PUBLISHABLE_KEY` do site (chave pública).
- `GAMEDEV_USERNAME`: `claude` (padrão).
- `GAMEDEV_PASSWORD`: a senha criada no passo 1, entre aspas duplas (`GAMEDEV_PASSWORD="..."`). Sem aspas, tudo depois de um `#` vira comentário e o login falha.

O `mcp/.env` está no `.gitignore`. Não faça commit dele.

## 3. Registrar no Claude Code

Troque `<caminho-do-repo>` pelo caminho absoluto do repositório na sua máquina (com `/`):

```bash
claude mcp add gamedev-board -- node <caminho-do-repo>/mcp/server.mjs
```

Use `--scope user` para ter o quadro em todos os projetos. As variáveis também podem ir no comando com `-e CHAVE=valor`, antes do nome do servidor (`claude mcp add -e GAMEDEV_USERNAME=claude gamedev-board -- node ...`). Uma senha passada com `-e` fica em texto puro no `~/.claude.json`: prefira o `.env`. O login acontece na primeira chamada de ferramenta; os logs vão para o stderr.

## Ferramentas

Aceitam id ou o nome exato (sem diferenciar maiúsculas). Um nome parcial não escolhe nada sozinho: a resposta lista os parecidos com id. Se um nome bater com mais de um item, a resposta também lista os candidatos.

Leitura:

- `whoami`, `list_workspaces`, `list_boards`, `list_members`, `list_templates`, `list_areas_and_functions`
- `get_board`: listas em ordem com os cartões abertos (etiquetas, membros, prazo, concluído, bloqueios, checklist) e as etiquetas do quadro
- `get_card`: detalhe completo (descrição em Markdown, checklists com ids, comentários, bloqueios, anexos)
- `search_cards`: busca por título
- `my_tasks`: as "Minhas tarefas" da conta (ou de outra pessoa), com opção de incluir "Para a sua função"
- `list_notifications`

Escrita:

- `create_card`, `create_card_from_template`, `update_card`, `move_card`
- `complete_card` (igual ao "Concluir" do site: vai para a lista de concluídos) e `reopen_card`
- `archive_card`, `restore_card` (não existe excluir cartão)
- `add_comment` (`@usuario` notifica a pessoa)
- `add_checklist`, `add_checklist_items`, `set_checklist_item`, `rename_checklist_item`, `delete_checklist_item`
- `add_label`, `remove_label` (só etiquetas que já existem no quadro)
- `assign_member`, `unassign_member`
- `set_card_area`, `set_card_function`
- `add_blocker`, `remove_blocker` ("Bloqueado por")
- `mark_notifications_read`
- `set_my_avatar`: troca a foto de perfil da própria conta a partir de um arquivo de imagem do PC (PNG, JPG, WebP ou GIF, até 2 MB)

Não há ferramentas para apagar quadros, workspaces ou listas, mudar papéis, admin, avisos do Discord ou enviar arquivos (fora a própria foto de perfil).
