# Juntô Conexões

App do grupo Juntô Par Perfeito com duas funções:

- **Match secreto:** cada pessoa escolhe até 3 pessoas por rodada. O app só avisa quando a escolha é dos dois lados. Escolhas não correspondidas não aparecem para ninguém.
- **Perguntas anônimas:** a pergunta passa pela moderadora antes de chegar. Quem recebe decide se responde, se a resposta vai para o grupo ou se denuncia.

O app fica inteiro na conta da moderadora: o endereço, o banco de dados e a senha do painel. Quem escreveu o código não tem acesso a nada disso.

## Instalação (moderadora)

[![Instalar na Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fmariarodriguesrocha10-svg%2FJunto-conex-es-&project-name=junto-conexoes&repository-name=junto-conexoes)

1. Clique no botão **Instalar na Vercel** acima.
2. Entre com o GitHub. Se você não tiver conta, crie uma com o seu Google (é gratuita).
3. Clique em **Create** e espere a instalação terminar (cerca de 1 minuto).
4. No projeto criado, abra a aba **Storage**, escolha **Supabase**, clique em **Create** e depois em **Connect**. O plano gratuito é suficiente.
5. Abra a aba **Deployments**, clique nos três pontinhos da instalação mais recente e escolha **Redeploy**.
6. Abra o endereço do app seguido de **/moderar** (exemplo: `junto-conexoes.vercel.app/moderar`) e crie a sua senha de moderadora.
7. No painel, cadastre os participantes e mande para cada um a mensagem pronta com o código pessoal.

## Esqueci a senha de moderadora

Na Vercel, abra o projeto, vá em **Settings > Environment Variables**, crie a variável `MODERADORA_RESET` com qualquer palavra e salve. Depois, em **Deployments**, faça **Redeploy**. Ao abrir `/moderar`, será possível criar uma senha nova. Cada palavra diferente libera uma única troca, e só quem administra o projeto na Vercel consegue fazer isso.

## Privacidade

- As tabelas ficam com segurança em nível de linha ativada e sem regras públicas, então os dados não podem ser lidos pela internet, só pelo próprio app.
- O painel da moderadora mostra apenas quantas escolhas e quantos matches houve, nunca quem escolheu quem.
- O remetente de cada mensagem anônima é guardado só para o limite de 3 mensagens por rodada e para que uma advertência chegue a quem enviou algo ofensivo. O painel não mostra o remetente.
- Cada participante pode excluir os próprios dados na aba Regras. A moderadora pode remover qualquer participante.
- Quem administra o banco de dados no Supabase tem acesso técnico a ele. Por isso o banco fica na conta da moderadora.

## Tecnologia

Next.js na Vercel, Postgres no Supabase (conectado pela integração da Vercel, que cria a variável `POSTGRES_URL`). As tabelas são criadas automaticamente no primeiro acesso.
