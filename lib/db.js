import pg from "pg";

let pool;
let migrated = false;

function connectionString() {
  const env = process.env;
  const find = suffix => env[suffix] || Object.entries(env).find(([k, v]) => k.endsWith("_" + suffix) && v)?.[1];
  // Aceita as variáveis com ou sem prefixo (ex.: STORAGE_POSTGRES_URL), do Supabase ou do Neon.
  const raw = find("POSTGRES_URL_NON_POOLING") || find("POSTGRES_URL") || find("DATABASE_URL") || "";
  if (!raw) return "";
  // O Supabase entrega a URL com sslmode=require; o SSL é configurado abaixo.
  return raw.replace(/([?&])sslmode=[^&]*&?/, "$1").replace(/[?&]$/, "");
}

export function hasDatabase() {
  return Boolean(connectionString());
}

function getPool() {
  if (!pool) {
    const cs = connectionString();
    const local = /localhost|127\.0\.0\.1/.test(cs);
    pool = new pg.Pool({
      connectionString: cs,
      ssl: local ? false : { rejectUnauthorized: false },
      max: 3,
    });
  }
  return pool;
}

// A trava evita conflito quando duas pessoas abrem o app ao mesmo tempo logo depois de uma atualização.
const SCHEMA = `
select pg_advisory_xact_lock(726001);
create table if not exists jc_settings (key text primary key, value text not null);
create table if not exists jc_participants (
  id serial primary key,
  name text not null,
  code text unique not null,
  consented_at timestamptz,
  created_at timestamptz default now()
);
create table if not exists jc_choices (
  round int not null,
  chooser int not null references jc_participants(id) on delete cascade,
  chosen int references jc_participants(id) on delete cascade,
  primary key (round, chooser)
);
create table if not exists jc_matches (
  round int not null,
  a int not null references jc_participants(id) on delete cascade,
  b int not null references jc_participants(id) on delete cascade,
  primary key (round, a, b)
);
create table if not exists jc_questions (
  id serial primary key,
  sender int references jc_participants(id) on delete cascade,
  recipient int not null references jc_participants(id) on delete cascade,
  text text not null,
  status text not null default 'pendente',
  answer text,
  answer_mode text,
  created_at timestamptz default now()
);
create table if not exists jc_notices (
  id serial primary key,
  participant int not null references jc_participants(id) on delete cascade,
  text text not null,
  created_at timestamptz default now()
);
create table if not exists jc_mail (
  id serial primary key,
  text text not null,
  read boolean default false,
  created_at timestamptz default now()
);
create table if not exists jc_posts (
  id serial primary key,
  text text not null,
  done boolean default false,
  created_at timestamptz default now()
);
alter table jc_questions add column if not exists kind text not null default 'pergunta';
alter table jc_questions add column if not exists dest text not null default 'grupo';
alter table jc_questions add column if not exists anon_round int not null default 0;
create table if not exists jc_pairs (
  anon_round int not null,
  giver int not null references jc_participants(id) on delete cascade,
  receiver int not null references jc_participants(id) on delete cascade,
  primary key (anon_round, giver)
);
alter table jc_pairs enable row level security;
create table if not exists jc_mission_assign (
  round int not null,
  participant int not null references jc_participants(id) on delete cascade,
  team int not null,
  mission text not null,
  primary key (round, participant)
);
create table if not exists jc_mission_guess (
  round int not null,
  guesser int not null references jc_participants(id) on delete cascade,
  a int not null references jc_participants(id) on delete cascade,
  b int references jc_participants(id) on delete cascade
);
create table if not exists jc_mission_join (
  round int not null,
  participant int not null references jc_participants(id) on delete cascade,
  primary key (round, participant)
);
alter table jc_mission_join enable row level security;
create table if not exists jc_mission_optin (
  participant int primary key references jc_participants(id) on delete cascade
);
alter table jc_mission_optin enable row level security;
alter table jc_participants add column if not exists gender text;
alter table jc_mission_assign enable row level security;
alter table jc_mission_guess enable row level security;
create table if not exists jc_day_optin (
  participant int primary key references jc_participants(id) on delete cascade
);
create table if not exists jc_day_went (
  turn int primary key,
  participant int not null references jc_participants(id) on delete cascade
);
create table if not exists jc_day_questions (
  id serial primary key,
  turn int not null,
  sender int not null references jc_participants(id) on delete cascade,
  text text not null,
  status text not null default 'pendente'
);
-- Até 3 escolhas por rodada: a chave antiga permitia só uma por pessoa.
alter table jc_choices drop constraint if exists jc_choices_pkey;
create unique index if not exists jc_choices_uma on jc_choices (round, chooser, chosen);
alter table jc_matches add column if not exists a_pv boolean;
alter table jc_matches add column if not exists b_pv boolean;
create table if not exists jc_available (
  round int not null,
  participant int not null references jc_participants(id) on delete cascade,
  primary key (round, participant)
);
alter table jc_available enable row level security;
create table if not exists jc_push (
  endpoint text primary key,
  participant int not null references jc_participants(id) on delete cascade,
  p256dh text not null,
  auth text not null
);
alter table jc_push enable row level security;
alter table jc_day_optin enable row level security;
alter table jc_day_went enable row level security;
alter table jc_day_questions enable row level security;
alter table jc_settings enable row level security;
alter table jc_participants enable row level security;
alter table jc_choices enable row level security;
alter table jc_matches enable row level security;
alter table jc_questions enable row level security;
alter table jc_notices enable row level security;
alter table jc_mail enable row level security;
alter table jc_posts enable row level security;
`;

export async function q(text, params = []) {
  const p = getPool();
  if (!migrated) {
    await p.query(SCHEMA);
    migrated = true;
  }
  const r = await p.query(text, params);
  return r.rows;
}

export async function getSetting(key) {
  const rows = await q("select value from jc_settings where key=$1", [key]);
  return rows[0] ? rows[0].value : null;
}

export async function setSetting(key, value) {
  await q(
    "insert into jc_settings(key,value) values($1,$2) on conflict(key) do update set value=excluded.value",
    [key, String(value)]
  );
}
