require('dotenv').config();
const fs = require('fs'), http = require('http'), crypto = require('crypto');
const D = require('discord.js');
const { ChannelType: CT, PermissionFlagsBits: P, ButtonStyle: BS, MessageFlags } = D;
const { DISCORD_TOKEN, GUILD_ID, STAFF_ROLE_ID, API_SECRET, PORT = 3055 } = process.env;
const HORA = 3600e3, EPH = MessageFlags.Ephemeral;

const db = { cor: '#89CFF0', clas: {}, pontos: {}, abertos: {}, tickets: {}, ...(fs.existsSync('dados.json') ? JSON.parse(fs.readFileSync('dados.json')) : {}) };
const salvar = () => { fs.writeFileSync('dados.tmp', JSON.stringify(db, null, 2)); fs.renameSync('dados.tmp', 'dados.json'); };

const client = new D.Client({ intents: [D.GatewayIntentBits.Guilds] });
const emo = {};
const embed = (titulo, texto) => new D.EmbedBuilder().setColor(db.cor).setTitle(titulo).setDescription(texto || null);
const linha = (...c) => new D.ActionRowBuilder().addComponents(...c);
const botao = (id, label, style = BS.Secondary) => new D.ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const isStaff = m => m.permissions.has(P.ManageGuild) || m.roles.cache.has(STAFF_ROLE_ID);
const slug = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cla';
const privado = (g, ...ids) => [{ id: g.id, deny: [P.ViewChannel] },
  ...[client.user.id, STAFF_ROLE_ID, ...ids].map(id => ({ id, allow: [P.ViewChannel, P.SendMessages] }))];

async function categoria(g, nome) {
  await g.channels.fetch();
  const cats = g.channels.cache.filter(c => c.type === CT.GuildCategory && c.name.startsWith(nome));
  return cats.find(c => c.children.cache.size < 50) ||
    g.channels.create({ name: cats.size ? `${nome} ${cats.size + 1}` : nome, type: CT.GuildCategory });
}
async function canal(g, nome, cat, perms) {
  await g.channels.fetch();
  return g.channels.cache.find(c => c.name === nome && c.parentId === cat.id) ||
    g.channels.create({ name: nome, parent: cat.id, permissionOverwrites: perms });
}
const cargoLider = async g => (await g.roles.fetch()).find(r => r.name === 'Líder de Clã') || g.roles.create({ name: 'Líder de Clã' });

async function estrutura(g) {
  const cat = await categoria(g, 'CLÃS');
  const lider = await cargoLider(g);
  await canal(g, '💬・chat-clã-liders', cat, privado(g, lider.id));
  for (const n of ['marcar-xcla', 'ranking-clas', 'regras-xcla']) await canal(g, `💬・${n}`, cat);
}
async function criarCla(g, id, nome) {
  const atual = db.clas[id] || {};
  let cargo = atual.cargo && await g.roles.fetch(atual.cargo).catch(() => null);
  cargo ||= await g.roles.create({ name: nome, color: db.cor });
  let ch = atual.canal && await g.channels.fetch(atual.canal).catch(() => null);
  if (!ch) {
    await g.channels.fetch();
    ch = g.channels.cache.find(c => c.type === CT.GuildText && c.name === `🏁・${slug(nome)}`);
    if (ch) for (const i of [g.id, client.user.id, STAFF_ROLE_ID, cargo.id])
      await ch.permissionOverwrites.edit(i, { SendMessages: i !== g.id });
  }
  ch ||= await g.channels.create({
    name: `🏁・${slug(nome)}`, parent: (await categoria(g, 'CLÃS')).id,
    permissionOverwrites: [
      { id: g.id, deny: [P.SendMessages] },
      ...[client.user.id, STAFF_ROLE_ID, cargo.id].map(i => ({ id: i, allow: [P.SendMessages] }))],
  });
  if (cargo.name !== nome) { await cargo.setName(nome); await ch.setName(`🏁・${slug(nome)}`); }
  db.clas[id] = { ...atual, nome, cargo: cargo.id, canal: ch.id }; salvar();
}
async function apagarCla(g, id) {
  const c = db.clas[id]; if (!c) return;
  await (await g.channels.fetch(c.canal).catch(() => null))?.delete();
  await (await g.roles.fetch(c.cargo).catch(() => null))?.delete();
  delete db.clas[id]; salvar();
}

// fila: um evento de clã por vez, para não duplicar canal/cargo
let fila = Promise.resolve();
const emFila = fn => (fila = fila.catch(() => {}).then(fn));

const opcoes = [['central', 'Central de Controle'], ['sugestao', 'Sugestões'], ['staff', 'Sugestões da staff'],
  ['ticket', 'Tickets'], ['cla', 'Painel do líder de clã'], ['ponto', 'Bate-ponto'], ['ranking', 'Rankings']];
const menu = () => linha(new D.StringSelectMenuBuilder().setCustomId('menu').setPlaceholder('Escolha o painel')
  .addOptions(opcoes.map(([value, label]) => ({ value, label, emoji: emo[value] }))));

const top = (obj, fmt) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, 10)
  .map(([u, v], n) => `**${n + 1}.** <@${u}> — ${fmt(v)}`).join('\n') || 'Ninguém ainda.';
const tempo = ms => `${Math.floor(ms / HORA)}h ${Math.floor(ms % HORA / 60000)}min`;

async function painel(i, qual) {
  const staff = isStaff(i.member);
  if (['central', 'staff', 'ponto'].includes(qual) && !staff) return i.reply({ content: 'Só a staff usa este painel.', flags: EPH });
  let titulo = opcoes.find(o => o[0] === qual)[1], texto = '', rows = [];
  if (qual === 'central') { texto = `Cor atual: **${db.cor}**`; rows = [linha(botao('cor', 'Mudar cor'), botao('estrutura', 'Criar canais de clã'))]; }
  if (qual === 'sugestao' || qual === 'staff') rows = [linha(botao(`sug:${qual}`, 'Enviar sugestão', BS.Primary))];
  if (qual === 'ticket') rows = [linha(botao('abrir', 'Abrir ticket', BS.Primary))];
  if (qual === 'ponto') { texto = 'Só conta ponto com 1h ou mais.'; rows = [linha(botao('entrar', 'Entrar', BS.Success), botao('sair', 'Sair', BS.Danger))]; }
  if (qual === 'ranking') texto = `**Tickets atendidos**\n${top(db.tickets, v => v)}\n\n**Bate-ponto**\n${top(db.pontos, tempo)}`;
  if (qual === 'cla') {
    const meu = Object.entries(db.clas).find(([, c]) => c.lider === i.user.id);
    if (!meu) return i.reply({ content: 'Você não é líder de clã. A staff define com /lider.', flags: EPH });
    titulo = `Clã ${meu[1].nome}`;
    rows = ['add', 'rem'].map(a => linha(new D.UserSelectMenuBuilder().setCustomId(`m:${a}`)
      .setPlaceholder(a === 'add' ? 'Adicionar membros' : 'Remover membros').setMaxValues(10)));
  }
  return i.reply({ embeds: [embed(titulo, texto)], components: rows, flags: EPH });
}
const modal = (id, titulo, label) => new D.ModalBuilder().setCustomId(id).setTitle(titulo).addComponents(
  linha(new D.TextInputBuilder().setCustomId('t').setLabel(label).setStyle(D.TextInputStyle.Paragraph).setMaxLength(1000)));
const diz = (i, content) => i.reply({ content, flags: EPH, allowedMentions: { parse: [] } });

async function tratar(i) {
  const g = i.guild, u = i.user.id;
  if (i.isChatInputCommand()) {
    if (i.commandName === 'painel') return i.reply({ embeds: [embed('Painéis', 'Escolha abaixo.')], components: [menu()] });
    if (!isStaff(i.member)) return diz(i, 'Só a staff.');
    await i.deferReply({ flags: EPH });
    const busca = slug(i.options.getString('cla'));
    const c = Object.values(db.clas).find(x => slug(x.nome) === busca);
    if (!c) return i.editReply('Clã não encontrado. Ele precisa ter vindo do jogo.');
    const m = await g.members.fetch(i.options.getUser('membro').id);
    const antigo = c.lider && await g.members.fetch(c.lider).catch(() => null);
    const lider = await cargoLider(g);
    if (antigo && !Object.values(db.clas).some(x => x !== c && x.lider === antigo.id)) await antigo.roles.remove(lider);
    await m.roles.add([c.cargo, lider.id]);
    c.lider = m.id; salvar();
    return i.editReply(`${m} agora é líder do clã ${c.nome}.`);
  }
  if (i.customId === 'menu') return painel(i, i.values[0]);
  const [acao, arg] = i.customId.split(':');
  if (acao === 'm') {
    const c = Object.values(db.clas).find(x => x.lider === u);
    if (!c) return diz(i, 'Você não é mais líder.');
    await i.deferReply({ flags: EPH });
    let n = 0;
    for (const m of i.members.keys()) {
      const membro = await g.members.fetch(m).catch(() => null);
      if (!membro || membro.user.bot) continue;
      await membro.roles[arg === 'add' ? 'add' : 'remove'](c.cargo); n++;
    }
    return i.editReply(`${n} membro(s) ${arg === 'add' ? 'adicionado(s)' : 'removido(s)'}.`);
  }
  if (acao === 'sug') return i.showModal(modal(`envsug:${arg}`, 'Sugestão', 'Escreva sua sugestão'));
  if (acao === 'envsug') {
    const equipe = arg === 'staff';
    if (equipe && !isStaff(i.member)) return diz(i, 'Só a staff.');
    await i.deferReply({ flags: EPH });
    const ch = await canal(g, equipe ? 'sugestões-staff' : 'sugestões', await categoria(g, 'ATENDIMENTO'), equipe ? privado(g) : undefined);
    const msg = await ch.send({ embeds: [embed('Nova sugestão', i.fields.getTextInputValue('t')).addFields({ name: 'Autor', value: `<@${u}>` })] });
    await msg.react('✅'); await msg.react('❌');
    return i.editReply(`Enviada em ${ch}.`);
  }
  if (acao === 'abrir') {
    await i.deferReply({ flags: EPH });
    return emFila(async () => {
      const cat = await categoria(g, 'ATENDIMENTO');
      const ja = g.channels.cache.find(c => c.topic === `ticket:${u}`);
      if (ja) return i.editReply(`Você já tem um ticket: ${ja}`);
      const ch = await g.channels.create({ name: `ticket-${slug(i.user.username)}`, parent: cat.id, topic: `ticket:${u}`, permissionOverwrites: privado(g, u) });
      await ch.send({ content: `<@${u}> <@&${STAFF_ROLE_ID}>`, embeds: [embed('Ticket aberto', 'Explique o que precisa.')], components: [linha(botao('fechar', 'Fechar', BS.Danger))] });
      return i.editReply(`Ticket criado: ${ch}`);
    });
  }
  if (acao === 'fechar') {
    if (!isStaff(i.member)) return diz(i, 'Só a staff fecha.');
    if (!i.channel.topic?.startsWith('ticket:')) return;
    if (i.channel.topic !== `ticket:${u}`) { db.tickets[u] = (db.tickets[u] || 0) + 1; salvar(); }
    await diz(i, 'Fechando...');
    return i.channel.delete();
  }
  if (acao === 'entrar' || acao === 'sair') {
    if (!isStaff(i.member)) return diz(i, 'Só a staff.');
    if (acao === 'entrar') {
      if (db.abertos[u]) return diz(i, 'Você já está em ponto.');
      db.abertos[u] = Date.now(); salvar(); return diz(i, 'Ponto aberto.');
    }
    if (!db.abertos[u]) return diz(i, 'Você não abriu ponto.');
    const d = Date.now() - db.abertos[u]; delete db.abertos[u];
    if (d >= HORA) db.pontos[u] = (db.pontos[u] || 0) + d;
    salvar();
    return diz(i, d >= HORA ? `Ponto contado: ${tempo(d)}.` : `Ponto de ${tempo(d)} não conta (mínimo 1h).`);
  }
  if (!isStaff(i.member)) return diz(i, 'Só a staff.');
  if (acao === 'estrutura') { await i.deferReply({ flags: EPH }); await emFila(() => estrutura(g)); return i.editReply('Canais prontos.'); }
  if (acao === 'cor') return i.showModal(modal('novacor', 'Cor do servidor', 'Cor em hex, ex.: #89CFF0'));
  if (acao === 'novacor') {
    const cor = i.fields.getTextInputValue('t').trim();
    if (!/^#[0-9a-f]{6}$/i.test(cor)) return diz(i, 'Cor inválida. Use o formato #89CFF0.');
    db.cor = cor; salvar();
    await i.deferReply({ flags: EPH });
    for (const c of Object.values(db.clas)) await (await g.roles.fetch(c.cargo).catch(() => null))?.setColor(cor);
    return i.editReply(`Cor alterada para ${cor}.`);
  }
}
client.on('interactionCreate', i => tratar(i).catch(async e => {
  console.error(e);
  const r = { content: 'Deu erro. Confira as permissões do bot.', flags: EPH };
  await (i.deferred || i.replied ? i.followUp(r) : i.reply(r)).catch(() => {});
}));

client.once('clientReady', async () => {
  const g = await client.guilds.fetch(GUILD_ID);
  const tem = await client.application.emojis.fetch();
  for (const [v] of opcoes) {
    const name = `f1b_${v}`;
    const e = tem.find(x => x.name === name) || await client.application.emojis.create({ name, attachment: `emojis/f1_${v}.png` });
    emo[v] = { id: e.id, name };
  }
  const cmd = new D.SlashCommandBuilder().setName('lider').setDescription('Define o líder de um clã')
    .addStringOption(o => o.setName('cla').setDescription('Nome do clã').setRequired(true))
    .addUserOption(o => o.setName('membro').setDescription('Novo líder').setRequired(true));
  await g.commands.set([{ name: 'painel', description: 'Abre os painéis' }, cmd.toJSON()]);

  // recebe os avisos do jogo
  const chave = Buffer.from(API_SECRET);
  http.createServer((req, res) => {
    const auth = Buffer.from(String(req.headers['x-secret'] || ''));
    if (req.method !== 'POST' || auth.length !== chave.length || !crypto.timingSafeEqual(auth, chave)) return res.writeHead(401).end();
    let body = '';
    req.on('data', d => { body += d; if (body.length > 5000) req.destroy(); });
    req.on('end', async () => {
      try {
        let j = JSON.parse(body); if (Array.isArray(j)) j = j[0];
        const id = String(j.id), nome = String(j.nome || '').replace(/#[0-9a-f]{6}/gi, '').slice(0, 80);
        if (!j.id || (j.acao === 'criar' && !nome)) return res.writeHead(400).end();
        await emFila(() => j.acao === 'apagar' ? apagarCla(g, id) : criarCla(g, id, nome));
        res.end('ok');
      } catch (e) { console.error(e); res.writeHead(500).end(); }
    });
  }).listen(PORT);
  console.log(`Online como ${client.user.tag}`);
});

if (!DISCORD_TOKEN || !GUILD_ID || !STAFF_ROLE_ID || !API_SECRET) throw new Error('Preencha o .env');
client.login(DISCORD_TOKEN);
