import { NextResponse, after } from "next/server";
import crypto from "node:crypto";
import { DEFAULT_MISSIONS } from "../../../lib/missions";
import { DEFAULT_QUESTIONS, LAST_QUESTION } from "../../../lib/questions";
import { q, getSetting, setSetting, hasDatabase } from "../../../lib/db";
import { notify, pushKeys, validSubscription } from "../../../lib/push";
import { updateInfo } from "../../../lib/atualizar";
import { hashPassword, checkPassword, setSession, readSession, clearSession, newCode } from "../../../lib/auth";

export const dynamic = "force-dynamic";

const ok = (data = {}) => NextResponse.json({ ok: true, ...data });
const fail = (msg, status = 400) => NextResponse.json({ ok: false, error: msg }, { status });
// O aviso no celular sai depois da resposta, para o app não ficar lento.
const avisar = (ids, kind = "novidade") => after(() => notify(ids, kind, siteUrl()));
const clean = (s, max) => String(s || "").replace(/\s+/g, " ").trim().slice(0, max);

const SIGN = "\n\n📲 Enviado pelo app Juntô Conexões";
const post = text => q("insert into jc_posts(text) values($1)", [text + SIGN]);
const hora = ms => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

async function closeRound(number) {
  const pairs = await q(`select a.chooser as a, a.chosen as b from jc_choices a join jc_choices b
                         on a.round=b.round and a.chooser=b.chosen and b.chooser=a.chosen
                         where a.round=$1 and a.chooser < a.chosen`, [number]);
  for (const p of pairs) {
    await q("insert into jc_matches(round,a,b) values($1,$2,$3) on conflict do nothing", [number, p.a, p.b]);
    const names = await q("select id,name from jc_participants where id in ($1,$2)", [p.a, p.b]);
    const nameOf = id => names.find(n => n.id === id)?.name || "alguém";
    await q("insert into jc_notices(participant,text) values($1,$2),($3,$4)", [
      p.a, `💌 Deu match com ${nameOf(p.b)}! Vocês dois se escolheram nesta rodada. Entre na aba Match e diga se autoriza a conversa no privado.`,
      p.b, `💌 Deu match com ${nameOf(p.a)}! Vocês dois se escolheram nesta rodada. Entre na aba Match e diga se autoriza a conversa no privado.`]);
  }
  avisar([...new Set(pairs.flatMap(p => [p.a, p.b]))]);
  await setSetting("round_open", "0");
  await setSetting("round_ends", "");
  await post(
    `💌 Rodada ${number} do match secreto encerrada: ${pairs.length} ${pairs.length === 1 ? "match" : "matches"}! Quem deu match já foi avisado em segredo no app.`);
  return pairs.length;
}

const MAX_CHOICES = 3;
// Disponíveis para o match: quem marcou para a rodada aberta ou, se não houver, para a próxima.
const matchRound = round => (round.open ? round.number : round.number + 1);
const availableFor = n => q(`select id, name from jc_participants where id in
  (select participant from jc_available where round=$1 union select chooser from jc_choices where round=$1 and chosen is not null) order by name`, [n]);

async function roundInfo() {
  const n = parseInt((await getSetting("round")) || "0", 10);
  let open = ((await getSetting("round_open")) ?? "0") === "1";
  const ends = parseInt((await getSetting("round_ends")) || "0", 10) || null;
  if (open && ends && Date.now() > ends) { await closeRound(n); open = false; }
  return { number: n, open, ends: open ? ends : null, endsLabel: open && ends ? hora(ends) : null };
}

const KINDS = ["pergunta", "elogio", "cantada"];
const HEAD = { pergunta: "❓ Pergunta anônima", elogio: "🌷 Elogio anônimo", cantada: "😏 Cantada anônima" };
const ROUND_NAME = { pergunta: "pergunta anônima", elogio: "elogio anônimo", cantada: "cantada anônima" };

async function anonInfo() {
  const kind = (await getSetting("anon_kind")) || "";
  return {
    number: parseInt((await getSetting("anon_round")) || "0", 10),
    open: KINDS.includes(kind),
    kind: KINDS.includes(kind) ? kind : null,
    dest: (await getSetting("anon_dest")) === "pessoa" ? "pessoa" : "grupo",
    pairs: KINDS.includes(kind) && (await getSetting("anon_pairs")) === "1",
  };
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
async function missionList(mode) {
  const saved = await getSetting("missions_" + mode);
  const list = (saved ?? DEFAULT_MISSIONS[mode].join("\n")).split("\n").map(x => x.trim()).filter(Boolean);
  return list.length ? list : DEFAULT_MISSIONS[mode];
}
async function missionInfo() {
  const mode = (await getSetting("mission_mode")) || "";
  const phase = (await getSetting("mission_phase")) || "";
  return {
    number: parseInt((await getSetting("mission_round")) || "0", 10),
    mode: ["agente", "dupla"].includes(mode) ? mode : null,
    phase: ["inscricao", "jogo", "palpite", "revelado"].includes(phase) ? phase : null,
    agents: parseInt((await getSetting("mission_agents")) || "0", 10),
    result: (await getSetting("mission_result")) || "",
  };
}

// ---------- Abre o Jogo ----------
const DAY_EMPTY = { phase: null, who: null, declined: [], cards: [], at: 0 };
async function dayInfo() {
  let s = {};
  try { s = JSON.parse((await getSetting("day_state")) || "{}"); } catch {}
  const day = { turn: 0, ...DAY_EMPTY, ...s, name: null };
  if (day.who) {
    const p = (await q("select name from jc_participants where id=$1", [day.who]))[0];
    if (p) day.name = p.name;
    else { Object.assign(day, DAY_EMPTY); await saveDay(day); } // a pessoa saiu do app
  }
  return day;
}
async function saveDay({ turn, phase, who, declined, cards, at }) {
  await setSetting("day_state", JSON.stringify({ turn, phase, who, declined, cards, at }));
}
async function dayBank() {
  const list = ((await getSetting("day_bank")) || "").split("\n").map(x => x.trim()).filter(Boolean);
  return list.length ? list : DEFAULT_QUESTIONS;
}
const siteUrl = () => (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
const dayCard = (d, i) => `🔥 Abre o Jogo, ${d.name}!\n\nPergunta ${i + 1} de ${d.cards.length}: ${d.cards[i]}`;
const dayCall = n => `🔥 ABRE O JOGO, ${n.toUpperCase()}!\n\nEm um grupo grande como o nosso, muita gente ainda não se conhece. Hoje é a sua oportunidade de conhecer melhor ${n}.\n\n👀 É alguém do seu interesse? Aproveita! Ficou só na curiosidade? Pergunta também.\n\nManda a sua pelo app, na aba Abre o Jogo. O seu nome não aparece. O app também manda algumas, e depois as respostas vêm aqui. 👏${SIGN}`;
const dayInvite = n => `Oi, ${n}! 🔥 O app sorteou você para o Abre o Jogo! O grupo manda umas perguntas leves, e você responde lá no grupo. Se não quiser responder alguma, é só dizer "passo".\n\nEntra no app, na aba Abre o Jogo, e toca em "Aceito!" ou "Hoje não".${siteUrl() ? `\n${siteUrl()}` : ""}`;

async function participant() {
  const v = await readSession("jc_p");
  if (!v) return null;
  const rows = await q("select id,name,consented_at from jc_participants where id=$1", [parseInt(v, 10)]);
  return rows[0] || null;
}

async function isAdmin() {
  const v = await readSession("jc_a");
  if (!v) return false;
  return v === ((await getSetting("admin_version")) || "1");
}

export async function POST(req, { params }) {
  const { action } = await params;
  if (!hasDatabase()) return fail("Banco de dados ainda não conectado.", 503);
  let body = {};
  try { body = await req.json(); } catch {}

  try {
    // ---------- públicas ----------
    // Recuperação de senha: só quem administra o projeto na Vercel pode criar a variável MODERADORA_RESET.
    // Cada palavra diferente libera uma única troca de senha.
    const resetWord = (process.env.MODERADORA_RESET || "").trim();
    const resetOpen = Boolean(resetWord) && resetWord !== (await getSetting("reset_used"));
    if (action === "status") {
      const setup = Boolean(await getSetting("admin_hash")) && !resetOpen;
      const me = await participant();
      return ok({ setup, me: me ? { name: me.name, consented: Boolean(me.consented_at) } : null, admin: await isAdmin() });
    }
    if (action === "setup") {
      if ((await getSetting("admin_hash")) && !resetOpen) return fail("A moderadora já foi configurada.");
      const pw = String(body.password || "");
      if (pw.length < 8) return fail("A senha precisa ter pelo menos 8 caracteres.");
      const v = String(parseInt((await getSetting("admin_version")) || "0", 10) + 1);
      await setSetting("admin_hash", hashPassword(pw));
      await setSetting("admin_version", v);
      if (resetOpen) await setSetting("reset_used", resetWord);
      await setSession("jc_a", v);
      return ok();
    }
    if (action === "login") {
      const code = clean(body.code, 20).toUpperCase().replace(/^JUNTO-?/, "JUNTO-");
      const rows = await q("select id from jc_participants where code=$1", [code]);
      if (!rows[0]) { await new Promise(r => setTimeout(r, 800)); return fail("Código não encontrado. Confira com a moderadora."); }
      await setSession("jc_p", String(rows[0].id));
      return ok();
    }
    if (action === "logout") { await clearSession("jc_p"); return ok(); }
    if (action === "admin_login") {
      if (!checkPassword(String(body.password || ""), await getSetting("admin_hash"))) { await new Promise(r => setTimeout(r, 800)); return fail("Senha incorreta."); }
      await setSession("jc_a", (await getSetting("admin_version")) || "1");
      return ok();
    }
    if (action === "admin_logout") { await clearSession("jc_a"); return ok(); }

    // ---------- participante ----------
    const participantActions = ["me", "consent", "choose", "ask", "answer", "report", "mail", "delete_me", "mission_optin", "day_optin", "day_accept", "day_decline", "day_ask", "match_pv", "available", "push_key", "push_on", "push_off"];
    if (participantActions.includes(action)) {
      const me = await participant();
      if (!me) return fail("Entre com seu código.", 401);
      if (action !== "consent" && action !== "me" && action !== "delete_me" && !me.consented_at) return fail("Aceite as regras primeiro.");
      const round = await roundInfo();

      if (action === "consent") { await q("update jc_participants set consented_at=now() where id=$1", [me.id]); return ok(); }

      if (action === "me") {
        const people = await q("select id,name from jc_participants where id<>$1 order by name", [me.id]);
        const choices = round.open ? await q("select chosen from jc_choices where round=$1 and chooser=$2 and chosen is not null order by chosen", [round.number, me.id]) : [];
        const lastClosed = round.open ? round.number - 1 : round.number;
        const matches = await q(
          `select p.name from jc_matches m join jc_participants p on p.id = case when m.a=$1 then m.b else m.a end
           where m.round=$2 and (m.a=$1 or m.b=$1)`, [me.id, lastClosed]);
        // Conversa no privado: cada um autoriza por si. Quem não foi autorizado só vê que ainda não há autorização.
        const pv = (await q(
          `select * from (select distinct on (p.id) p.id, p.name, m.round, case when m.a=$1 then m.a_pv else m.b_pv end as mine,
                  coalesce(case when m.a=$1 then m.b_pv else m.a_pv end, false) as other
           from jc_matches m join jc_participants p on p.id = case when m.a=$1 then m.b else m.a end
           where m.a=$1 or m.b=$1 order by p.id, m.round desc) t order by round desc limit 10`, [me.id]));
        const sent = await q(
          `select q.text, q.kind, q.dest, p.name as recipient, q.status, q.answer_mode,
                  case when q.answer_mode in ('publica','privada') then q.answer end as answer
           from jc_questions q join jc_participants p on p.id=q.recipient where q.sender=$1 order by q.created_at desc limit 30`, [me.id]);
        const received = await q(
          `select id, kind, dest, text, answer, answer_mode from jc_questions where recipient=$1 and status in ('aprovada') order by created_at desc limit 30`, [me.id]);
        const notices = await q("select text, created_at from jc_notices where participant=$1 order by created_at desc limit 20", [me.id]);
        const anon = await anonInfo();
        const partner = anon.pairs ? (await q("select p.id,p.name from jc_pairs x join jc_participants p on p.id=x.receiver where x.anon_round=$1 and x.giver=$2", [anon.number, me.id]))[0] || null : null;
        const inRound = anon.open ? (await q("select count(*)::int as n from jc_questions where sender=$1 and anon_round=$2", [me.id, anon.number]))[0].n : 0;
        const mission = await missionInfo();
        let myMission = null, myGuesses = [];
        if (mission.phase) {
          const a = await q("select team, mission from jc_mission_assign where round=$1 and participant=$2", [mission.number, me.id]);
          if (a[0]) {
            const mates = await q(`select p.name from jc_mission_assign x join jc_participants p on p.id=x.participant
                                   where x.round=$1 and x.team=$2 and x.participant<>$3 order by p.name`, [mission.number, a[0].team, me.id]);
            myMission = { text: a[0].mission, mates: mates.map(m => m.name) };
          }
        }
        mission.optin = Boolean((await q("select 1 from jc_mission_optin where participant=$1", [me.id]))[0]);
        const day = await dayInfo();
        const live = ["perguntas", "respostas"].includes(day.phase);
        const x = { day: {
          phase: live ? day.phase : null, name: live ? day.name : null,
          invited: day.phase === "convite" && day.who === me.id, mine: live && day.who === me.id,
          sent: live ? (await q("select count(*)::int as n from jc_day_questions where turn=$1 and sender=$2", [day.turn, me.id]))[0].n : 0,
          optin: Boolean((await q("select 1 from jc_day_optin where participant=$1", [me.id]))[0]),
        } };
        const disp = await availableFor(matchRound(round));
        const available = { me: disp.some(p => p.id === me.id), people: disp.filter(p => p.id !== me.id) };
        return ok({ x, available, anon, inRound, partner, mission: { ...mission, result: mission.phase === "revelado" ? mission.result : "" }, myMission, myGuesses,
          name: me.name, consented: Boolean(me.consented_at), round, lastClosed,
          choices: choices.map(c => c.chosen), maxChoices: MAX_CHOICES,
          matches: matches.map(m => m.name), pv, people, sent, received, notices,
        });
      }
      if (action === "match_pv") {
        const other = parseInt(body.id, 10), on = Boolean(body.on);
        const m = (await q("select round, a from jc_matches where (a=$1 and b=$2) or (a=$2 and b=$1) order by round desc limit 1", [me.id, other]))[0];
        if (!m) return fail("Isso vale só para quem deu match com você.");
        await q(`update jc_matches set ${m.a === me.id ? "a_pv" : "b_pv"}=$1 where round=$2 and a=$3 and b=$4`, [on, m.round, Math.min(me.id, other), Math.max(me.id, other)]);
        const text = `✅ ${me.name} autorizou você a chamar no privado! A autorização vale só entre vocês dois.`;
        await q("delete from jc_notices where participant=$1 and text=$2", [other, text]);
        if (on) { await q("insert into jc_notices(participant,text) values($1,$2)", [other, text]); avisar([other]); }
        return ok();
      }
      if (action === "push_key") return ok({ key: (await pushKeys()).publicKey });
      if (action === "push_on") {
        const s = body.subscription;
        if (!validSubscription(s)) return fail("Este navegador não recebe avisos.");
        await q(`insert into jc_push(endpoint,participant,p256dh,auth) values($1,$2,$3,$4)
                 on conflict(endpoint) do update set participant=excluded.participant, p256dh=excluded.p256dh, auth=excluded.auth`, [s.endpoint, me.id, s.keys.p256dh, s.keys.auth]);
        if (body.test) avisar([me.id]);
        return ok();
      }
      if (action === "push_off") { await q("delete from jc_push where endpoint=$1 and participant=$2", [String(body.endpoint || ""), me.id]); return ok(); }
      if (action === "available") {
        const n = matchRound(round);
        if (body.on) { await q("insert into jc_available(round,participant) values($1,$2) on conflict do nothing", [n, me.id]); return ok(); }
        // Ao sair, quem tinha escolhido esta pessoa é avisado para não perder a escolha.
        const lost = await q("delete from jc_choices where round=$1 and chosen=$2 returning chooser", [n, me.id]);
        avisar(lost.map(l => l.chooser));
        for (const l of lost) {
          await q("insert into jc_available(round,participant) values($1,$2) on conflict do nothing", [n, l.chooser]);
          await q("insert into jc_notices(participant,text) values($1,$2)", [l.chooser, `💌 ${me.name} saiu desta rodada do match. Você pode escolher outra pessoa.`]);
        }
        await q("delete from jc_choices where round=$1 and chooser=$2", [n, me.id]);
        await q("delete from jc_available where round=$1 and participant=$2", [n, me.id]);
        return ok();
      }
      if (action === "choose") {
        if (!round.open) return fail("A rodada está fechada. Aguarde a próxima.");
        const ids = [...new Set((Array.isArray(body.chosen) ? body.chosen : [body.chosen]).map(x => parseInt(x, 10)).filter(Number.isInteger))];
        if (ids.length > MAX_CHOICES) return fail(`Você pode escolher até ${MAX_CHOICES} pessoas por rodada.`);
        if (ids.includes(me.id)) return fail("Escolha outra pessoa.");
        if (ids.length) {
          const disp = (await availableFor(round.number)).map(p => p.id);
          if (!disp.includes(me.id)) return fail("Primeiro toque em Estou disponível.");
          if (!ids.every(id => disp.includes(id))) return fail("Alguém que você marcou não está mais disponível. Confira a lista e confirme de novo.");
        }
        // Troca a lista inteira de uma vez: sai quem foi desmarcado, entra quem foi marcado.
        await q(`with fora as (delete from jc_choices where round=$1 and chooser=$2 and (chosen is null or chosen <> all($3::int[])))
                 insert into jc_choices(round,chooser,chosen) select $1,$2,x from unnest($3::int[]) as x on conflict do nothing`, [round.number, me.id, ids]);
        return ok();
      }
      if (action === "ask") {
        const anon = await anonInfo();
        if (!anon.open) return fail("Nenhuma rodada anônima aberta agora. A moderadora avisa no grupo quando abrir.");
        const text = clean(body.text, 200);
        const to = parseInt(body.to, 10);
        if (text.length < 5) return fail("Escreva a mensagem.");
        if (to === me.id) return fail("Escolha outra pessoa.");
        const sentN = await q("select count(*)::int as n from jc_questions where sender=$1 and anon_round=$2", [me.id, anon.number]);
        const max = anon.pairs ? 1 : 3;
        if (sentN[0].n >= max) return fail(anon.pairs ? "Você já mandou o seu elogio nesta rodada." : "Você já mandou 3 mensagens nesta rodada.");
        if (anon.pairs) {
          const pr = await q("select receiver from jc_pairs where anon_round=$1 and giver=$2", [anon.number, me.id]);
          if (!pr[0] || pr[0].receiver !== to) return fail("Nesta rodada, o app sorteou quem você elogia.");
        }
        const ex = await q("select id from jc_participants where id=$1", [to]);
        if (!ex[0]) return fail("Pessoa não encontrada.");
        await q("insert into jc_questions(sender,recipient,text,kind,dest,anon_round) values($1,$2,$3,$4,$5,$6)", [me.id, to, text, anon.kind, anon.dest, anon.number]);
        return ok();
      }
      if (action === "answer") {
        const id = parseInt(body.id, 10);
        const mode = ["privada", "dispensada"].includes(body.mode) ? body.mode : null;
        if (!mode) return fail("Opção inválida.");
        const rows = await q("select id from jc_questions where id=$1 and recipient=$2 and status='aprovada' and answer_mode is null", [id, me.id]);
        if (!rows[0]) return fail("Mensagem não encontrada.");
        const answer = mode === "dispensada" ? null : (clean(body.answer, 500) || null);
        await q("update jc_questions set answer=$1, answer_mode=$2 where id=$3", [answer, mode, id]);
        return ok();
      }
      if (action === "report") {
        const id = parseInt(body.id, 10);
        const r = await q("update jc_questions set status='denunciada' where id=$1 and recipient=$2 and status='aprovada' returning id", [id, me.id]);
        if (!r[0]) return fail("Mensagem não encontrada.");
        return ok();
      }
      if (action === "mission_optin") {
        if (body.on) await q("insert into jc_mission_optin(participant) values($1) on conflict do nothing", [me.id]);
        else await q("delete from jc_mission_optin where participant=$1", [me.id]);
        return ok();
      }
      if (action === "day_optin") {
        if (body.on) await q("insert into jc_day_optin(participant) values($1) on conflict do nothing", [me.id]);
        else await q("delete from jc_day_optin where participant=$1", [me.id]);
        return ok();
      }
      if (action === "day_accept" || action === "day_decline") {
        // Só a própria pessoa sorteada responde ao convite.
        const day = await dayInfo();
        if (day.phase !== "convite" || day.who !== me.id) return fail("Esse convite não está mais aberto.");
        day.phase = action === "day_accept" ? "perguntas" : "recusado";
        if (action === "day_decline") day.declined = [...day.declined, me.id];
        await saveDay(day);
        if (day.phase === "perguntas") avisar(null, "rodada");
        return ok();
      }
      if (action === "day_ask") {
        const day = await dayInfo();
        if (day.phase !== "perguntas") return fail("As perguntas de hoje já fecharam.");
        if (day.who === me.id) return fail("Hoje as perguntas são para você.");
        const text = clean(body.text, 200);
        if (text.length < 5) return fail("Escreva a pergunta.");
        const n = (await q("select count(*)::int as n from jc_day_questions where turn=$1 and sender=$2", [day.turn, me.id]))[0].n;
        if (n >= 2) return fail("Você já mandou 2 perguntas hoje.");
        await q("insert into jc_day_questions(turn,sender,text) values($1,$2,$3)", [day.turn, me.id, text]);
        return ok();
      }
      if (action === "mail") {
        const text = clean(body.text, 600);
        if (text.length < 3) return fail("Escreva a mensagem.");
        await q("insert into jc_mail(text) values($1)", [text]);
        return ok();
      }
      if (action === "delete_me") {
        await q("delete from jc_participants where id=$1", [me.id]);
        await clearSession("jc_p");
        return ok();
      }
    }

    // ---------- moderadora ----------
    if (!(await isAdmin())) return fail("Acesso da moderadora necessário.", 401);
    const round = await roundInfo();

    if (action === "admin_data") {
      const participants = await q("select id,name,code,gender,(consented_at is not null) as consented from jc_participants order by name");
      const choices = await q("select count(distinct chooser)::int as n from jc_choices where round=$1", [round.number]);
      const lastClosed = round.open ? round.number - 1 : round.number;
      const matches = await q("select count(*)::int as n from jc_matches where round=$1", [lastClosed]);
      const pending = await q(`select q.id,q.text,q.kind,q.dest,p.name as recipient from jc_questions q join jc_participants p on p.id=q.recipient
                               where q.status='pendente' order by q.created_at`);
      const reports = await q(`select q.id,q.text,q.kind,p.name as recipient from jc_questions q join jc_participants p on p.id=q.recipient
                               where q.status='denunciada' order by q.created_at`);
      const mail = await q("select id,text,read,created_at from jc_mail order by created_at desc limit 50");
      const posts = await q("select id,text from jc_posts where done=false order by created_at");
      const ever = await q("select distinct chooser from jc_choices");
      const everSet = new Set(ever.map(r => r.chooser));
      const entered = participants.filter(p => p.consented);
      const lastRound = round.open ? round.number : round.number;
      const inLast = lastRound > 0 ? (await q("select count(distinct chooser)::int as n from jc_choices where round=$1", [lastRound]))[0].n : 0;
      const participation = {
        total: participants.length,
        entered: entered.length,
        rounds: round.number,
        lastRound, inLast,
        everCount: entered.filter(p => everSet.has(p.id)).length,
        notEntered: participants.filter(p => !p.consented).map(p => p.name),
        neverParticipated: round.number > 0 ? entered.filter(p => !everSet.has(p.id)).map(p => p.name) : [],
      };
      const mission = await missionInfo();
      const missionOptins = (await q("select count(*)::int as n from jc_mission_optin"))[0].n;
      const missionList_ = (await missionList("dupla")).join("\n");
      const day = await dayInfo();
      const dayQs = await q("select id,text,status from jc_day_questions where turn=$1 and status in ('pendente','aprovada') order by md5(id::text)", [day.turn]);
      const x = { day: {
        phase: day.phase, name: day.name, at: day.at,
        count: (await q("select count(*)::int as n from jc_day_optin o join jc_participants p on p.id=o.participant where p.consented_at is not null"))[0].n,
        invite: day.name ? dayInvite(day.name) : "", call: day.name ? dayCall(day.name) : "",
        okCount: dayQs.filter(r => r.status === "aprovada").length,
        pending: dayQs.filter(r => r.status === "pendente").map(r => ({ id: r.id, text: r.text })),
        cards: day.cards.map((_, i) => dayCard(day, i)), bank: (await dayBank()).join("\n"),
      } };
      const prox = matchRound(round), url = siteUrl();
      const available = { names: (await availableFor(prox)).map(p => p.name), call: `💌 ${round.open ? "O MATCH ESTÁ ABERTO" : "VEM AÍ A RODADA DO MATCH"}!\n\nPara participar, entre no app, abra a aba Match e toque em "Estou disponível".\n\n👀 Só quem marcar aparece na lista. Assim ninguém perde a escolha com quem não está participando.\n\nEscolha até 3 pessoas que você quer conhecer melhor. Tudo continua secreto: só fica sabendo quem se escolher de volta.${url ? `\n\n${url}` : ""}${SIGN}` };
      return ok({ x, available, site: siteUrl(), round, anon: await anonInfo(), mission, missionOptins, missionList: missionList_, stats: { participants: participants.length, choices: choices[0].n, matches: matches[0].n, lastClosed }, participation, participants, pending, reports, mail, posts });
    }
    if (action === "add_people") {
      const names = String(body.names || "").split(/\n|,/).map(n => clean(n, 40)).filter(Boolean).slice(0, 100);
      const created = [];
      for (const name of names) {
        for (let t = 0; t < 5; t++) {
          const code = newCode();
          try { await q("insert into jc_participants(name,code) values($1,$2)", [name, code]); created.push({ name, code }); break; }
          catch (e) { if (e.code !== "23505") throw e; }
        }
      }
      return ok({ created });
    }
    if (action === "remove_person") { await q("delete from jc_participants where id=$1", [parseInt(body.id, 10)]); return ok(); }
    if (action === "set_gender") {
      const g = ["f", "m"].includes(body.gender) ? body.gender : null;
      await q("update jc_participants set gender=$1 where id=$2", [g, parseInt(body.id, 10)]);
      return ok();
    }
    if (action === "new_code") {
      const code = newCode();
      await q("update jc_participants set code=$1 where id=$2", [code, parseInt(body.id, 10)]);
      return ok({ code });
    }
    if (action === "reject") {
      await q("update jc_questions set status='recusada' where id=$1 and status='pendente'", [parseInt(body.id, 10)]);
      return ok();
    }
    if (action === "approve") {
      const dest = body.dest === "pessoa" ? "pessoa" : "grupo";
      const rows = await q(`update jc_questions q set status='aprovada', dest=$2, answer_mode=case when $2='grupo' then 'grupo' else null end
                            from jc_participants p where q.id=$1 and q.status='pendente' and p.id=q.recipient
                            returning q.kind, q.text, p.name, p.id as pid`, [parseInt(body.id, 10), dest]);
      if (!rows[0]) return fail("Mensagem não encontrada.");
      if (dest === "grupo") await post(`${HEAD[rows[0].kind] || HEAD.pergunta} para ${rows[0].name}: "${rows[0].text}"`);
      else avisar([rows[0].pid]);
      return ok();
    }
    if (action === "anon_open") {
      const anon = await anonInfo();
      if (anon.open) return fail("Já tem uma rodada anônima aberta.");
      const kind = KINDS.includes(body.kind) ? body.kind : null;
      if (!kind) return fail("Escolha o tipo da rodada.");
      const dest = body.dest === "pessoa" ? "pessoa" : "grupo";
      const pairs = kind === "elogio" && Boolean(body.pairs);
      const next = anon.number + 1;
      if (pairs) {
        // Sorteio puramente aleatório entre quem já entrou no app. Não usa escolhas do match.
        const ids = (await q("select id from jc_participants where consented_at is not null")).map(r => r.id);
        if (ids.length < 2) return fail("Precisa de pelo menos 2 pessoas que já entraram no app.");
        for (let i = ids.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [ids[i], ids[j]] = [ids[j], ids[i]]; }
        // Cada um elogia o próximo da roda sorteada: ninguém fica sem elogiar nem sem ser elogiado.
        const names = Object.fromEntries((await q("select id,name from jc_participants where id = any($1)", [ids])).map(r => [r.id, r.name]));
        for (let i = 0; i < ids.length; i++) {
          const to = ids[(i + 1) % ids.length];
          await q("insert into jc_pairs(anon_round,giver,receiver) values($1,$2,$3)", [next, ids[i], to]);
          await q("insert into jc_notices(participant,text) values($1,$2)", [ids[i], `🌷 Rodada de elogio sorteado: o app sorteou você para elogiar ${names[to]}! Mande o seu elogio na aba Anônimas.`]);
        }
      }
      await setSetting("anon_round", next);
      await setSetting("anon_kind", kind);
      await setSetting("anon_dest", dest);
      await setSetting("anon_pairs", pairs ? "1" : "0");
      avisar(null, "rodada");
      if (pairs) await post(`🌷 Rodada de elogio sorteado aberta! O app sorteou, ao acaso, quem elogia quem. Cada um já pode ver no app a pessoa que tirou. ` +
        (dest === "grupo" ? "Os elogios aprovados vão aparecer aqui no grupo. 👀" : "Cada elogio aprovado chega só para a pessoa, no app."));
      else await post(`${HEAD[kind].split(" ")[0]} Rodada de ${ROUND_NAME[kind]} aberta! Entre no app e mande a sua, sem o seu nome. ` +
        (dest === "grupo" ? "As mensagens aprovadas vão aparecer aqui no grupo. 👀" : "Cada mensagem aprovada chega só para a pessoa, no app."));
      return ok();
    }
    if (action === "anon_close") {
      await setSetting("anon_kind", "");
      return ok();
    }
    if (action === "warn" || action === "archive") {
      const id = parseInt(body.id, 10);
      const rows = await q("update jc_questions set status=$1 where id=$2 and status='denunciada' returning sender", [action === "warn" ? "advertida" : "arquivada", id]);
      if (action === "warn" && rows[0] && rows[0].sender) {
        await q("insert into jc_notices(participant,text) values($1,$2)", [rows[0].sender,
          "Uma mensagem anônima que você enviou foi considerada inadequada. Lembre das regras do grupo: respeito sempre. 🌿"]);
      }
      return ok();
    }
    if (action === "mail_read") { await q("update jc_mail set read=true where id=$1", [parseInt(body.id, 10)]); return ok(); }
    if (action === "post_done") { await q("update jc_posts set done=true where id=$1", [parseInt(body.id, 10)]); return ok(); }
    if (action === "round_close") {
      if (!round.open) return fail("A rodada já está fechada.");
      const n = await closeRound(round.number);
      return ok({ matches: n });
    }
    if (action === "round_open") {
      if (round.open) return fail("A rodada já está aberta.");
      const h = parseFloat(body.hours) || 0;
      const ends = h > 0 ? Date.now() + Math.min(Math.max(h, 0.5), 24) * 3600 * 1000 : null;
      const next = round.number + 1;
      await setSetting("round", next);
      await setSetting("round_open", "1");
      await setSetting("round_ends", ends ? String(ends) : "");
      avisar(null, "rodada");
      await post(`💌 Rodada ${next} do match secreto aberta${ends ? ` até as ${hora(ends)}` : ""}! Entre no app, toque em "Estou disponível" e escolha, em segredo, até 3 pessoas que você quer conhecer melhor. Só quem se escolher de volta fica sabendo.`);
      return ok();
    }
    if (action === "missions_save") {
      const text = String(body.text || "").split("\n").map(x => clean(x, 200)).filter(Boolean).slice(0, 100).join("\n");
      if (!text) return fail("A lista precisa ter pelo menos uma missão.");
      await setSetting("missions_dupla", text);
      return ok();
    }
    if (action === "mission_start") {
      const m = await missionInfo();
      if (m.phase === "jogo") return fail("Já tem missões em andamento. Revele antes de sortear de novo.");
      // Prioriza quem participou de menos missões; entre empatados, sorteio ao acaso.
      const pool = shuffle(await q(`select o.participant as id, p.gender, (select count(*) from jc_mission_assign a where a.participant=o.participant)::int as n
                                    from jc_mission_optin o join jc_participants p on p.id=o.participant`)).sort((a, b) => a.n - b.n);
      if (pool.length < 2) return fail("Precisa de pelo menos 2 pessoas que toparam as missões.");
      const want = Math.min(Math.max(parseInt(body.pairs, 10) || 1, 1), Math.floor(pool.length / 2));
      // Primeiro, duplas de homem e mulher; se faltar alguém de um dos lados, completa com quem sobrou.
      const women = pool.filter(r => r.gender === "f"), men = pool.filter(r => r.gender === "m");
      const used = new Set(), teams = [];
      while (teams.length < want && women.length && men.length) {
        const w = women.shift(), mm = men.shift(); used.add(w.id); used.add(mm.id); teams.push([w.id, mm.id]);
      }
      const rest = pool.filter(r => !used.has(r.id));
      while (teams.length < want && rest.length >= 2) teams.push([rest.shift().id, rest.shift().id]);
      const missions = shuffle([...(await missionList("dupla"))]);
      const next = m.number + 1;
      const names = Object.fromEntries((await q("select id,name from jc_participants where id = any($1)", [teams.flat()])).map(r => [r.id, r.name]));
      for (let t = 0; t < teams.length; t++) {
        const text = missions[t % missions.length];
        for (const pid of teams[t]) {
          await q("insert into jc_mission_assign(round,participant,team,mission) values($1,$2,$3,$4)", [next, pid, t, text]);
          const others = teams[t].filter(x => x !== pid).map(x => names[x]).join(" e ");
          await q("insert into jc_notices(participant,text) values($1,$2)", [pid, `🤝 Missão em dupla! O app sorteou você com ${others}. A missão de vocês: ${text} Combinem no privado e cumpram no grupo, de um jeito natural.`]);
        }
      }
      await setSetting("mission_round", next);
      await setSetting("mission_mode", "dupla");
      await setSetting("mission_phase", "jogo");
      await setSetting("mission_agents", teams.length);
      avisar(teams.flat());
      await setSetting("mission_result", "");
      await post("😉 Quem topou as missões, dá uma olhadinha no app.");
      return ok({ teams: teams.length });
    }
    if (action === "mission_reveal") {
      const m = await missionInfo();
      if (m.phase !== "jogo") return fail("Não há missões em andamento.");
      const assign = await q(`select x.team, x.mission, p.name from jc_mission_assign x join jc_participants p on p.id=x.participant
                              where x.round=$1 order by x.team, p.name`, [m.number]);
      const teams = {};
      for (const a of assign) (teams[a.team] ||= { names: [], mission: a.mission }).names.push(a.name);
      const list = Object.values(teams);
      const join = n => (n.length > 2 ? n.slice(0, -1).join(", ") + " e " + n.at(-1) : n.join(" e "));
      const lines = [`🤝 Surpresa! ${list.length === 1 ? "Uma dupla estava" : `${list.length} duplas estavam`} em missão secreta aqui no grupo:`];
      for (const v of list) lines.push(`• ${join(v.names)}: "${v.mission}"`);
      lines.push("Alguém percebeu? 😄");
      const text = lines.join("\n");
      await setSetting("mission_result", text);
      await setSetting("mission_phase", "revelado");
      await post(text);
      return ok();
    }
    if (action === "day_draw") {
      const day = await dayInfo();
      if (day.phase && day.phase !== "recusado") return fail("Já tem uma pessoa da vez.");
      // Sorteio ao acaso entre quem entrou na lista, começando por quem foi menos vezes.
      const all = await q(`select o.participant as id, (select count(*) from jc_day_went w where w.participant=o.participant)::int as n
                           from jc_day_optin o join jc_participants p on p.id=o.participant where p.consented_at is not null`);
      if (!all.length) return fail("Ninguém entrou na lista ainda.");
      const pool = all.filter(r => !day.declined.includes(r.id));
      if (!pool.length) return fail("Quem está na lista não pode hoje. Tente outro dia.");
      const min = Math.min(...pool.map(r => r.n)), first = pool.filter(r => r.n === min);
      const who = first[crypto.randomInt(first.length)].id;
      await saveDay({ ...day, turn: day.turn + 1, phase: "convite", who, cards: [], at: 0 });
      avisar([who]);
      return ok();
    }
    if (action === "day_noreply") {
      const day = await dayInfo();
      if (day.phase !== "convite") return fail("Essa pessoa já respondeu.");
      await saveDay({ ...day, phase: "recusado", declined: [...day.declined, day.who] });
      return ok();
    }
    if (action === "day_ok") {
      const day = await dayInfo();
      if (day.phase !== "perguntas") return fail("As perguntas de hoje já começaram.");
      if (body.ok) {
        const n = (await q("select count(*)::int as n from jc_day_questions where turn=$1 and status='aprovada'", [day.turn]))[0].n;
        if (n >= 5) return fail("Já tem 5 aprovadas. Recuse ou comece as perguntas.");
      }
      await q("update jc_day_questions set status=$1 where id=$2 and turn=$3 and status='pendente'", [body.ok ? "aprovada" : "recusada", parseInt(body.id, 10), day.turn]);
      return ok();
    }
    if (action === "day_start") {
      const day = await dayInfo();
      if (day.phase !== "perguntas") return fail("Espere a pessoa aceitar.");
      const own = (await q("select text from jc_day_questions where turn=$1 and status='aprovada' order by id limit 5", [day.turn])).map(r => r.text);
      const extra = shuffle((await dayBank()).filter(t => !own.includes(t) && t !== LAST_QUESTION)).slice(0, 5 - own.length);
      await saveDay({ ...day, phase: "respostas", at: 0, cards: [...shuffle([...own, ...extra]), LAST_QUESTION] });
      return ok();
    }
    if (action === "day_next") {
      const day = await dayInfo();
      if (day.phase !== "respostas" || day.at >= day.cards.length - 1) return fail("Essa já é a última pergunta.");
      await saveDay({ ...day, at: day.at + 1 });
      return ok();
    }
    if (action === "day_swap") {
      const day = await dayInfo();
      if (day.phase !== "respostas") return fail("As perguntas ainda não começaram.");
      const left = shuffle((await dayBank()).filter(t => !day.cards.includes(t)));
      if (!left.length) return fail("Não há outra pergunta na lista.");
      day.cards[day.at] = left[0];
      await saveDay(day);
      return ok();
    }
    if (action === "day_end") {
      const day = await dayInfo();
      if (day.phase === "respostas" && !body.cancel) await q("insert into jc_day_went(turn,participant) values($1,$2) on conflict do nothing", [day.turn, day.who]);
      await q("delete from jc_day_questions"); // ao encerrar, não fica guardado quem perguntou o quê
      await saveDay({ ...day, ...DAY_EMPTY });
      return ok();
    }
    if (action === "update_info") return ok(await updateInfo((await getSetting("update_ready")) === "1"));
    if (action === "update_ready") { await setSetting("update_ready", body.on ? "1" : "0"); return ok(); }
    if (action === "day_bank") {
      const t = String(body.text || "").split("\n").map(x => clean(x, 200)).filter(Boolean).slice(0, 100);
      if (t.length < 6) return fail("Deixe pelo menos 6 perguntas na lista.");
      await setSetting("day_bank", t.join("\n"));
      return ok();
    }
    if (action === "change_password") {
      if (!checkPassword(String(body.old || ""), await getSetting("admin_hash"))) return fail("Senha atual incorreta.");
      const pw = String(body.password || "");
      if (pw.length < 8) return fail("A nova senha precisa ter pelo menos 8 caracteres.");
      const v = String(parseInt((await getSetting("admin_version")) || "1", 10) + 1);
      await setSetting("admin_hash", hashPassword(pw));
      await setSetting("admin_version", v);
      await setSession("jc_a", v);
      return ok();
    }
    return fail("Ação desconhecida.", 404);
  } catch (e) {
    console.error(e);
    return fail("Algo deu errado. Tente de novo em instantes.", 500);
  }
}

export async function GET(req, ctx) {
  const { action } = await ctx.params;
  if (action !== "status") return fail("Use POST.", 405);
  return POST(req, ctx);
}
