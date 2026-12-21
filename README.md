# Gamedev Board

Quadro de tarefas no estilo Trello para o time de desenvolvimento do jogo no Roblox. Gratuito, hospedado no GitHub Pages e usando um projeto Supabase do próprio time (Postgres, Auth, Realtime e Storage). Não existe servidor próprio: as regras de acesso ficam no banco (Row Level Security) e duas Edge Functions cuidam do que precisa da chave secreta.

## O que tem

- Acesso só para convidados: não existe cadastro público. Um administrador cria as contas (usuário e senha, sem e-mail).
- Login com usuário e senha, ou "Entrar com Discord" para quem tem o Discord vinculado à conta.
- Painel de administração (`#/admin`): criar conta, editar nome, usuário e ID do Discord, redefinir senha, desativar, excluir, dar ou tirar admin e colocar a pessoa em workspaces.
- Workspaces com membros e papéis (dono, admin, membro). Só administradores do site criam workspaces; donos e admins do workspace adicionam pessoas que já têm conta.
- Quadros com fundo, favoritos, arquivo e restauração.
- Listas e cartões com arrastar e soltar, criação rápida (Enter mantém o campo aberto) e cartão aberto pela URL `#/b/<quadro>/c/<cartão>`.
- Cartão completo: descrição com texto rico, etiquetas, membros, datas de início e entrega, checklists com progresso e reordenação, comentários, anexos (até 10 MB, com prévia de imagem e capa), cor de capa, mover para outra lista ou quadro, arquivar, excluir e histórico de atividade.
- Tudo atualiza ao vivo para quem está com a página aberta, sem recarregar: cartões, listas, etiquetas, checklists, comentários, anexos, membros e a lista de quadros. O quadro mostra quem está vendo agora.
- Filtro por etiqueta, membro, prazo e palavra, painel de itens arquivados e de atividade.
- Busca global com `/` e atalhos (`n`, `f`, `Esc`, `?`).
- Tema escuro por padrão, com tema claro. Funciona no celular.

## Rodar localmente

Precisa de Node 20.19+ (ou 22.12+).

```bash
npm install
cp .env.example .env.local   # preencha com os dados do projeto Supabase
npm run dev
```

Abra `http://localhost:5173/gamedev-board/`.

Variáveis em `.env.local`:

| Variável | De onde vem |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase, Project Settings > API |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase, Project Settings > API Keys, chave `sb_publishable_...` |
| `VITE_DISCORD_CLIENT_ID` | Opcional. Client ID do app do Discord. Vazio esconde o botão do Discord. |

Nunca coloque a chave secreta (`sb_secret_...` ou `service_role`) no site. Ela só existe dentro das Edge Functions, onde o Supabase já a injeta.

Sem as variáveis, o site mostra a tela "Supabase não configurado".

Outros comandos: `npm run build` (checa tipos e gera `dist/`), `npm run lint`, `npm run preview`.

## Configurar o Supabase

### 1. Aplicar as migrations

As migrations ficam em `supabase/migrations/` e devem ser aplicadas em ordem:

1. `20261221120000_core_schema.sql`: tabelas.
2. `20261221120100_access_helpers_and_rls.sql`: funções de acesso, permissões e RLS.
3. `20261221120200_triggers_and_rpcs.sql`: gatilhos (perfil, atividade, regras de integridade) e funções chamadas pelo site.
4. `20261221120300_storage_and_realtime.sql`: bucket de anexos e eventos ao vivo.

Com a CLI do Supabase:

```bash
npx supabase login
npx supabase link --project-ref <ref-do-projeto>
npx supabase db push
```

Ou cole cada arquivo, em ordem, no SQL Editor do painel.

### 2. Desligar o cadastro público

No painel: Authentication > Sign In / Providers.

- Desligue "Allow new users to sign up".
- Deixe o provedor Email ligado (o login por usuário usa ele por baixo) e desligue "Allow anonymous sign-ins".

Contas criadas pela função `admin-users` continuam funcionando com o cadastro desligado. O `supabase/config.toml` já traz essas opções para quem usa `supabase config push` ou o ambiente local.

Sobre senhas: o mínimo do Supabase é 6 caracteres (Authentication > Policies). Uma senha como `0000` não é aceita.

### 3. Realtime privado

No painel: Realtime > Settings, desligue "Allow public access". Assim só entra em um canal quem passa pelas regras do banco (membros do quadro ou do workspace).

### 4. Edge Functions

Duas funções em `supabase/functions/`:

- `admin-users`: tudo do painel de administração e a criação do primeiro administrador.
- `discord-login`: o "Entrar com Discord".

As duas conferem o acesso no próprio código, então rodam com `verify_jwt = false` (já definido em `supabase/config.toml`).

Segredos (o Supabase já fornece `SUPABASE_URL` e as chaves; só falta o Discord):

```bash
npx supabase secrets set DISCORD_CLIENT_ID=<client id> DISCORD_CLIENT_SECRET=<client secret>
# Opcional: lista de endereços de retorno aceitos (separados por vírgula).
# Padrão: http://localhost:5173/gamedev-board/ e https://kyrosdev.github.io/gamedev-board/
npx supabase secrets set DISCORD_REDIRECT_URIS=http://localhost:5173/gamedev-board/,https://kyrosdev.github.io/gamedev-board/
```

Publicar:

```bash
npx supabase functions deploy admin-users
npx supabase functions deploy discord-login
```

### 5. Primeiro administrador

Abra o site. Enquanto não existe nenhuma conta, a tela de login mostra "Criar administrador" (usuário, nome e senha). A primeira conta criada ali vira administradora e esse formulário some para sempre (há uma trava no banco que não volta atrás).

## Login com Discord

1. Em https://discord.com/developers/applications crie uma aplicação.
2. Em OAuth2 > Redirects, adicione os dois endereços, exatamente assim:
   - `http://localhost:5173/gamedev-board/`
   - `https://kyrosdev.github.io/gamedev-board/`
3. Copie o Client ID para `VITE_DISCORD_CLIENT_ID` (site) e para o segredo `DISCORD_CLIENT_ID` (função). Gere o Client Secret e coloque só no segredo `DISCORD_CLIENT_SECRET`.
4. No painel de administração, edite a conta da pessoa e cole o ID do Discord dela. Para pegar o ID: no Discord, ative Configurações > Avançado > Modo desenvolvedor, clique com o botão direito no usuário e use "Copiar ID do usuário".

Quem entra com um Discord que não está vinculado a nenhuma conta recebe "Discord não vinculado a nenhuma conta". Cada pessoa vê o ID vinculado (só leitura) na página de perfil.

## Como funciona o login por usuário

O Supabase Auth precisa de um e-mail, então cada usuário vira um endereço interno `<usuário>@users.kyrosdev.github.io`. Nenhum e-mail é enviado para esse domínio. O banco garante que esse endereço sempre segue o nome de usuário, e só administradores trocam o usuário (pelo painel).

## Publicar no GitHub Pages

O workflow `.github/workflows/deploy.yml` roda lint e build e publica a cada push na `main`.

1. No repositório: Settings > Pages > Source: GitHub Actions.
2. Settings > Secrets and variables > Actions, crie os secrets:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_DISCORD_CLIENT_ID` (opcional)
3. Faça push na `main`. O site fica em `https://kyrosdev.github.io/gamedev-board/`.

Esses três valores são públicos (vão para o navegador de qualquer jeito). A chave secreta nunca entra no repositório nem no workflow.

## Estrutura

```
src/
  api/          consultas e mutações (TanStack Query) por área
  board/        quadro: listas, cartões, filtro, painéis
  card/         janela do cartão e suas partes
  components/   peças de interface reaproveitadas
  hooks/        sessão, atalhos, tema, eventos ao vivo
  lib/          cliente Supabase, login, paleta, datas, posições
  pages/        login, início, workspace, membros, perfil, admin
  shell/        barra do topo, busca, atalhos
supabase/
  migrations/   banco, permissões, gatilhos, storage e realtime
  functions/    admin-users, discord-login
```

## Limites conhecidos

- O plano gratuito do Supabase limita armazenamento, conexões ao vivo e tamanho do banco. Para um time de até uns 20 pessoas sobra espaço.
- Excluir um quadro ou workspace não está no site (dá para arquivar quadros).
- Trocar o nome de exibição não atualiza ao vivo para quem já está com o quadro aberto; aparece no próximo carregamento.
