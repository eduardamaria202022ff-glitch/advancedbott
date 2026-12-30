# F1 Bot

## Ligar
1. Crie o bot em discord.com/developers e convide com os escopos `bot` e `applications.commands`.
   Permissões: gerenciar canais, gerenciar cargos, ver canais, enviar mensagens, inserir links, ler histórico, adicionar reações.
2. No servidor, deixe o cargo do bot ACIMA dos cargos de clã e de líder.
3. Copie `.env.example` para `.env` e preencha.
4. `npm install` e `npm start` (Node 18 ou mais novo).
5. No Discord: `/painel` > Central de Controle > Criar canais de clã.

## Ligar ao jogo (MTA)
1. Coloque `mta/f1bot` nos resources, ajuste URL e SEGREDO no `server.lua`, rode `start f1bot`
   e libere o acesso (`aclrequest allow f1bot all`).
2. No resource `f1cla`, onde o clã é criado:  `exports.f1bot:claCriado(idDoCla, nomeDoCla)`
   Onde é apagado:  `exports.f1bot:claApagado(idDoCla)`  (apaga o canal e o cargo no Discord)
3. Libere a porta do bot só para o IP do servidor do jogo.

Clãs que já existem precisam ser enviados uma vez com `claCriado`. Se já houver um canal `🏁・nome`,
o bot aproveita ele. Depois defina cada líder com `/lider`.
