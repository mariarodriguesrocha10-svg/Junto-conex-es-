import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { DEFAULT_MISSIONS } from "../../../lib/missions";
import { q, getSetting, setSetting, hasDatabase } from "../../../lib/db";
import { hashPassword, checkPassword, setSession, readSession, clearSession, newCode } from "../../../lib/auth";

export const dynamic = "force-dynamic";

const ok = (data = {}) => NextResponse.json({ ok: true, ...data });
const fail = (msg, status = 400) => NextResponse.json({ ok: false, error: msg }, { status });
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
      p.a, `💌 Deu match com ${nameOf(p.b)}! Vocês dois se escolheram nesta rodada. Que tal puxar conversa no privado?`,
      p.b, `💌 Deu match com ${nameOf(p.a)}! Vocês dois se escolheram nesta rodada. Que tal puxar conversa no privado?`]);
  }
  await setSetting("round_open", "0");
  await setSetting("round_ends", "");
  await post(
    `💌 Rodada ${number} do match secreto encerrada: ${pairs.length} ${pairs.length === 1 ? "match" : "matches"}! Quem deu match já foi avisado em segredo no app.`);
  return pairs.length;
}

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
    const participantActions = ["me", "consent", "choose", "ask", "answer", "report", "mail", "delete_me", "mission_guess", "mission_join"];
    if (participantActions.includes(action)) {
      const me = await participant();
      if (!me) return fail("Entre com seu código.", 401);
      if (action !== "consent" && action !== "me" && action !== "delete_me" && !me.consented_at) return fail("Aceite as regras primeiro.");
      const round = await roundInfo();

      if (action === "consent") { await q("update jc_participants set consented_at=now() where id=$1", [me.id]); return ok(); }

      if (action === "me") {
        const people = await q("select id,name from jc_participants where id<>$1 order by name", [me.id]);
        const choice = await q("select chosen from jc_choices where round=$1 and chooser=$2", [round.number, me.id]);
        const lastClosed = round.open ? round.number - 1 : round.number;
        const matches = await q(
          `select p.name from jc_matches m join jc_participants p on p.id = case when m.a=$1 then m.b else m.a end
           where m.round=$2 and (m.a=$1 or m.b=$1)`, [me.id, lastClosed]);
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
          myGuesses = await q("select a, b from jc_mission_guess where round=$1 and guesser=$2", [mission.number, me.id]);
          mission.joined = Boolean((await q("select 1 from jc_mission_join where round=$1 and participant=$2", [mission.number, me.id]))[0]);
        }
        return ok({ anon, inRound, partner, mission: { ...mission, result: mission.phase === "revelado" ? mission.result : "" }, myMission, myGuesses,
          name: me.name, consented: Boolean(me.consented_at), round, lastClosed,
          choice: choice[0] ? (choice[0].chosen ?? "ninguem") : null,
          matches: matches.map(m => m.name), people, sent, received, notices,
        });
      }
      if (action === "choose") {
        if (!round.open) return fail("A rodada está fechada. Aguarde a próxima.");
        let chosen = body.chosen === "ninguem" || body.chosen == null ? null : parseInt(body.chosen, 10);
        if (chosen === me.id) return fail("Escolha outra pessoa.");
        if (chosen !== null) {
          const ex = await q("select id from jc_participants where id=$1", [chosen]);
          if (!ex[0]) return fail("Pessoa não encontrada.");
        }
        await q(`insert into jc_choices(round,chooser,chosen) values($1,$2,$3)
                 on conflict(round,chooser) do update set chosen=excluded.chosen`, [round.number, me.id, chosen]);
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
      if (action === "mission_join") {
        const m = await missionInfo();
        if (m.phase !== "inscricao") return fail("As inscrições não estão abertas agora.");
        if (body.join) await q("insert into jc_mission_join(round,participant) values($1,$2) on conflict do nothing", [m.number, me.id]);
        else await q("delete from jc_mission_join where round=$1 and participant=$2", [m.number, me.id]);
        return ok();
      }
      if (action === "mission_guess") {
        const m = await missionInfo();
        if (m.phase !== "palpite") return fail("Os palpites não estão abertos agora.");
        const ids = new Set((await q("select id from jc_participants")).map(r => r.id));
        const list = Array.isArray(body.guesses) ? body.guesses : [];
        let rows = [];
        if (m.mode === "agente") {
          rows = [...new Set(list.map(x => parseInt(x, 10)))].filter(x => ids.has(x) && x !== me.id).slice(0, Math.max(m.agents, 1)).map(a => [a, null]);
        } else {
          rows = list.map(p => [parseInt(p?.[0], 10), parseInt(p?.[1], 10)]).filter(([a, b]) => ids.has(a) && ids.has(b) && a !== b)
            .map(([a, b]) => (a < b ? [a, b] : [b, a])).slice(0, 3);
        }
        if (!rows.length) return fail("Escolha seu palpite.");
        await q("delete from jc_mission_guess where round=$1 and guesser=$2", [m.number, me.id]);
        for (const [a, b] of rows) await q("insert into jc_mission_guess(round,guesser,a,b) values($1,$2,$3,$4)", [m.number, me.id, a, b]);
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
      const participants = await q("select id,name,code,(consented_at is not null) as consented from jc_participants order by name");
      const choices = await q("select count(*)::int as n from jc_choices where round=$1", [round.number]);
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
      const inLast = lastRound > 0 ? (await q("select count(*)::int as n from jc_choices where round=$1", [lastRound]))[0].n : 0;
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
      const missionJoined = mission.phase ? (await q("select count(*)::int as n from jc_mission_join where round=$1", [mission.number]))[0].n : 0;
      const missionGuessers = mission.phase ? (await q("select count(distinct guesser)::int as n from jc_mission_guess where round=$1", [mission.number]))[0].n : 0;
      const missionLists = { agente: (await missionList("agente")).join("\n"), dupla: (await missionList("dupla")).join("\n") };
      return ok({ round, anon: await anonInfo(), mission, missionJoined, missionGuessers, missionLists, stats: { participants: participants.length, choices: choices[0].n, matches: matches[0].n, lastClosed }, participation, participants, pending, reports, mail, posts });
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
                            returning q.kind, q.text, p.name`, [parseInt(body.id, 10), dest]);
      if (!rows[0]) return fail("Mensagem não encontrada.");
      if (dest === "grupo") await post(`${HEAD[rows[0].kind] || HEAD.pergunta} para ${rows[0].name}: "${rows[0].text}"`);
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
      await post(`💌 Rodada ${next} do match secreto aberta${ends ? ` até as ${hora(ends)}` : ""}! Entre no app e faça sua escolha. Só quem se escolher de volta fica sabendo.`);
      return ok();
    }
    if (action === "missions_save") {
      const mode = body.mode === "dupla" ? "dupla" : "agente";
      const text = String(body.text || "").split("\n").map(x => clean(x, 200)).filter(Boolean).slice(0, 100).join("\n");
      if (!text) return fail("A lista precisa ter pelo menos uma missão.");
      await setSetting("missions_" + mode, text);
      return ok();
    }
    if (action === "mission_open") {
      const m = await missionInfo();
      if (m.phase && m.phase !== "revelado") return fail("Já tem uma missão em andamento.");
      const mode = body.mode === "dupla" ? "dupla" : "agente";
      await setSetting("mission_round", m.number + 1);
      await setSetting("mission_mode", mode);
      await setSetting("mission_phase", "inscricao");
      await setSetting("mission_agents", mode === "agente" ? Math.min(Math.max(parseInt(body.agents, 10) || 3, 1), 10) : 0);
      await setSetting("mission_result", "");
      await post(mode === "agente"
        ? "🕵️ Vai rolar missão secreta, com agentes infiltrados! Quem quiser participar, entre no app e toque em \"Quero participar\". Ninguém vê quem se inscreveu, nem a moderadora."
        : "🤝 Vai rolar missão em dupla! Quem quiser participar, entre no app e toque em \"Quero participar\". Ninguém vê quem se inscreveu, nem a moderadora.");
      return ok();
    }
    if (action === "mission_cancel") {
      const m = await missionInfo();
      if (m.phase !== "inscricao") return fail("Não há inscrições abertas.");
      await setSetting("mission_phase", "");
      return ok();
    }
    if (action === "mission_start") {
      const m = await missionInfo();
      if (m.phase !== "inscricao") return fail("Abra as inscrições primeiro.");
      const mode = m.mode;
      const ids = shuffle((await q("select participant as id from jc_mission_join where round=$1", [m.number])).map(r => r.id));
      const missions = shuffle([...(await missionList(mode))]);
      const next = m.number;
      const notices = [];
      let agents = 0;
      if (mode === "agente") {
        agents = Math.min(m.agents || 3, Math.max(ids.length - 2, 0));
        if (agents < 1) return fail("Precisa de pelo menos 3 inscritos.");
        for (let i = 0; i < agents; i++) {
          const text = missions[i % missions.length];
          await q("insert into jc_mission_assign(round,participant,team,mission) values($1,$2,$3,$4)", [next, ids[i], i, text]);
          notices.push([ids[i], `🕵️ Você é agente secreto nesta rodada! Sua missão: ${text} Cumpra no grupo sem ninguém perceber.`]);
        }
      } else {
        if (ids.length < 4) return fail("Precisa de pelo menos 4 inscritos.");
        const teams = [];
        for (let i = 0; i + 1 < ids.length; i += 2) teams.push([ids[i], ids[i + 1]]);
        if (ids.length % 2) teams[teams.length - 1].push(ids[ids.length - 1]);
        const names = Object.fromEntries((await q("select id,name from jc_participants where id = any($1)", [ids])).map(r => [r.id, r.name]));
        for (let t = 0; t < teams.length; t++) {
          const text = missions[t % missions.length];
          for (const pid of teams[t]) {
            await q("insert into jc_mission_assign(round,participant,team,mission) values($1,$2,$3,$4)", [next, pid, t, text]);
            const others = teams[t].filter(x => x !== pid).map(x => names[x]).join(" e ");
            notices.push([pid, `🤝 Missão em dupla! O app sorteou você com ${others}. A missão de vocês: ${text} Combinem no privado e cumpram no grupo sem ninguém perceber.`]);
          }
        }
        agents = teams.length;
      }
      for (const [pid, text] of notices) await q("insert into jc_notices(participant,text) values($1,$2)", [pid, text]);
      await setSetting("mission_phase", "jogo");
      await setSetting("mission_agents", agents);
      await post(mode === "agente"
        ? `🕵️ Começou a missão secreta! O app sorteou ${agents} ${agents === 1 ? "agente infiltrado" : "agentes infiltrados"} entre os inscritos, cada um com uma missão. Fique de olho nas conversas: depois, no app, todo mundo vai tentar descobrir quem são.`
        : `🤝 Começou a missão em dupla! O app sorteou ${agents} duplas entre os inscritos, e cada uma tem uma missão secreta para cumprir aqui no grupo. Fique de olho: depois, no app, todo mundo vai tentar adivinhar quem estava junto.`);
      return ok();
    }
    if (action === "mission_guesses") {
      const m = await missionInfo();
      if (m.phase !== "jogo") return fail("A missão não está em andamento.");
      await setSetting("mission_phase", "palpite");
      await post(m.mode === "agente"
        ? `🔎 Fim das missões! Agora é com vocês: entrem no app e digam quem acham que eram os ${m.agents} agentes. Os palpites são secretos.`
        : `🔎 Fim das missões! Agora é com vocês: entrem no app e digam quais pessoas acham que formavam dupla. Os palpites são secretos.`);
      return ok();
    }
    if (action === "mission_reveal") {
      const m = await missionInfo();
      if (m.phase !== "palpite") return fail("Abra os palpites antes de revelar.");
      const assign = await q(`select x.participant, x.team, x.mission, p.name from jc_mission_assign x join jc_participants p on p.id=x.participant
                              where x.round=$1 order by x.team, p.name`, [m.number]);
      const guesses = await q("select g.guesser, g.a, g.b, p.name from jc_mission_guess g join jc_participants p on p.id=g.guesser where g.round=$1", [m.number]);
      const teamOf = Object.fromEntries(assign.map(a => [a.participant, a.team]));
      const hits = {}; const score = {};
      for (const g of guesses) {
        const right = m.mode === "agente" ? g.a in teamOf && g.guesser !== g.a : (g.a in teamOf && g.b in teamOf && teamOf[g.a] === teamOf[g.b] && g.guesser !== g.a && g.guesser !== g.b);
        if (!right) continue;
        const key = m.mode === "agente" ? g.a : teamOf[g.a];
        hits[key] = (hits[key] || 0) + 1;
        score[g.name] = (score[g.name] || 0) + 1;
      }
      const vezes = n => (n === 1 ? "1 pessoa" : `${n} pessoas`);
      let lines = [];
      if (m.mode === "agente") {
        lines.push("🕵️ Revelação dos agentes secretos!");
        for (const a of assign) lines.push(`• ${a.name}: "${a.mission}" ${hits[a.participant] ? `(descoberto por ${vezes(hits[a.participant])})` : "(ninguém descobriu! 🏆)"}`);
      } else {
        lines.push("🤝 Revelação das duplas!");
        const teams = {};
        for (const a of assign) (teams[a.team] ||= { names: [], mission: a.mission }).names.push(a.name);
        for (const [t, v] of Object.entries(teams)) lines.push(`• ${v.names.length > 2 ? v.names.slice(0, -1).join(", ") + " e " + v.names.at(-1) : v.names.join(" e ")}: "${v.mission}" ${hits[t] ? `(${vezes(hits[t])} acertaram)` : "(ninguém adivinhou! 🏆)"}`);
      }
      const best = Math.max(0, ...Object.values(score));
      if (best > 0) { const w = Object.keys(score).filter(k => score[k] === best); lines.push(`🔎 ${w.length > 1 ? "Melhores detetives" : "Melhor detetive"}: ${w.length > 1 ? w.slice(0, -1).join(", ") + " e " + w.at(-1) : w[0]}, com ${best} ${best === 1 ? "acerto" : "acertos"}.`); }
      const text = lines.join("\n");
      await setSetting("mission_result", text);
      await setSetting("mission_phase", "revelado");
      await post(text);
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
