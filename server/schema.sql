PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS worlds (
  id text PRIMARY KEY,
  name text NOT NULL,
  pitch text NOT NULL DEFAULT '',
  tone text NOT NULL DEFAULT '',
  truths text NOT NULL DEFAULT '[]',
  taboos text NOT NULL DEFAULT '[]',
  sighting text NOT NULL DEFAULT '',
  width integer NOT NULL,
  height integer NOT NULL,
  seed text NOT NULL,
  ready integer NOT NULL DEFAULT 0,
  parent_note text NOT NULL DEFAULT '',
  kin_json text NOT NULL DEFAULT '',
  scaled integer NOT NULL DEFAULT 0,
  skill_a_name text NOT NULL DEFAULT '',
  skill_a_effect text NOT NULL DEFAULT '',
  skill_a_cost integer NOT NULL DEFAULT 0,
  skill_b_name text NOT NULL DEFAULT '',
  skill_b_effect text NOT NULL DEFAULT '',
  skill_b_cost integer NOT NULL DEFAULT 0,
  charge_name text NOT NULL DEFAULT '',
  balance_json text NOT NULL DEFAULT '',
  palette_json text NOT NULL DEFAULT '',
  goal_done text NOT NULL DEFAULT '',
  guide_id text NOT NULL DEFAULT '',
  hero_name text NOT NULL DEFAULT '',
  final_key_id text NOT NULL DEFAULT '',
  main_hold integer NOT NULL DEFAULT 0,
  guide_quest text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS regions (
  id text PRIMARY KEY,
  world_id text NOT NULL REFERENCES worlds(id),
  x integer NOT NULL,
  y integer NOT NULL,
  biome text NOT NULL,
  name text NOT NULL,
  sighting text NOT NULL DEFAULT '',
  notable integer NOT NULL DEFAULT 0,
  local_w integer NOT NULL DEFAULT 0,
  local_h integer NOT NULL DEFAULT 0,
  tiles text NOT NULL DEFAULT '',
  mask text NOT NULL DEFAULT '',
  generated integer NOT NULL DEFAULT 0,
  boss_home integer NOT NULL DEFAULT 0,
  boss_role text NOT NULL DEFAULT '',
  UNIQUE (world_id, x, y)
);

CREATE TABLE IF NOT EXISTS region_events (
  id text PRIMARY KEY,
  region_id text NOT NULL REFERENCES regions(id),
  text text NOT NULL,
  step integer NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id text PRIMARY KEY,
  world_id text NOT NULL REFERENCES worlds(id),
  name text NOT NULL,
  kind text NOT NULL,
  note text NOT NULL DEFAULT '',
  relations text NOT NULL DEFAULT '[]',
  heal integer NOT NULL DEFAULT 0,
  power integer NOT NULL DEFAULT 0,
  trait text NOT NULL DEFAULT '',
  durability integer NOT NULL DEFAULT 0,
  affix text NOT NULL DEFAULT '',
  affix_name text NOT NULL DEFAULT '',
  affix_skill_name text NOT NULL DEFAULT '',
  affix_skill_effect text NOT NULL DEFAULT '',
  affix_skill_cost integer NOT NULL DEFAULT 0,
  price integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS npcs (
  id text PRIMARY KEY,
  region_id text NOT NULL REFERENCES regions(id),
  x integer NOT NULL,
  y integer NOT NULL,
  name text NOT NULL,
  role text NOT NULL,
  voice text NOT NULL DEFAULT '',
  cares text NOT NULL DEFAULT '',
  never text NOT NULL DEFAULT '',
  opinion text NOT NULL DEFAULT '',
  public_line text NOT NULL DEFAULT '',
  know_facts text NOT NULL DEFAULT '[]',
  talk_turns integer NOT NULL DEFAULT 0,
  shop integer NOT NULL DEFAULT 0,
  stock text NOT NULL DEFAULT '[]',
  stock_hold integer NOT NULL DEFAULT 0,
  relations text NOT NULL DEFAULT '[]',
  sex text NOT NULL DEFAULT '',
  age text NOT NULL DEFAULT '',
  look text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS npc_memories (
  id text PRIMARY KEY,
  npc_id text NOT NULL REFERENCES npcs(id),
  text text NOT NULL,
  step integer NOT NULL
);

CREATE TABLE IF NOT EXISTS npc_rules (
  id text PRIMARY KEY,
  npc_id text NOT NULL REFERENCES npcs(id),
  when_kind text NOT NULL,
  when_ref text NOT NULL DEFAULT '',
  effect text NOT NULL,
  extra_line text NOT NULL DEFAULT '',
  applied integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS npc_links (
  id text PRIMARY KEY,
  a text NOT NULL,
  b text NOT NULL,
  kind text NOT NULL
);

CREATE TABLE IF NOT EXISTS heard (
  npc_id text NOT NULL,
  deed_id text NOT NULL,
  PRIMARY KEY (npc_id, deed_id)
);

CREATE TABLE IF NOT EXISTS props (
  id text PRIMARY KEY,
  region_id text NOT NULL REFERENCES regions(id),
  x integer NOT NULL,
  y integer NOT NULL,
  name text NOT NULL,
  fact text NOT NULL DEFAULT '',
  replies text NOT NULL DEFAULT '[]',
  locked_replies text NOT NULL DEFAULT '[]',
  open_replies text NOT NULL DEFAULT '[]',
  layer text NOT NULL DEFAULT 'normal',
  key_item_id text,
  loot_item_id text,
  loot_taken integer NOT NULL DEFAULT 0,
  opens_obstacle integer NOT NULL DEFAULT 0,
  visits integer NOT NULL DEFAULT 0,
  is_loot integer NOT NULL DEFAULT 0,
  item_id text,
  heals integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS monsters (
  id text PRIMARY KEY,
  region_id text NOT NULL REFERENCES regions(id),
  x integer NOT NULL,
  y integer NOT NULL,
  name text NOT NULL,
  verb text NOT NULL DEFAULT '扑',
  hp integer NOT NULL,
  max_hp integer NOT NULL,
  dmg integer NOT NULL,
  gold_min integer NOT NULL,
  gold_max integer NOT NULL,
  loot_item_id text,
  respawn_steps integer NOT NULL,
  dead_until_step integer,
  key_dropped integer NOT NULL DEFAULT 0,
  boss integer NOT NULL DEFAULT 0,
  mp integer NOT NULL DEFAULT 0,
  max_mp integer NOT NULL DEFAULT 0,
  skill_a_name text NOT NULL DEFAULT '',
  skill_a_effect text NOT NULL DEFAULT '',
  skill_a_cost integer NOT NULL DEFAULT 0,
  skill_b_name text NOT NULL DEFAULT '',
  skill_b_effect text NOT NULL DEFAULT '',
  skill_b_cost integer NOT NULL DEFAULT 0,
  charge_name text NOT NULL DEFAULT '',
  temperament text NOT NULL DEFAULT '',
  kind_id text NOT NULL DEFAULT '',
  final_boss integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS monster_kinds (
  id text PRIMARY KEY,
  world_id text NOT NULL REFERENCES worlds(id),
  slot integer NOT NULL,
  size text NOT NULL,
  name text NOT NULL,
  hp integer NOT NULL,
  dmg integer NOT NULL,
  gold_min integer NOT NULL,
  gold_max integer NOT NULL,
  skill_name text NOT NULL DEFAULT '',
  skill_effect text NOT NULL DEFAULT '',
  skill_cost integer NOT NULL DEFAULT 0,
  charge_name text NOT NULL DEFAULT '',
  temperament text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS inventory (
  item_id text PRIMARY KEY,
  qty integer NOT NULL
);

CREATE TABLE IF NOT EXISTS quests (
  id text PRIMARY KEY,
  giver_id text,
  template text NOT NULL,
  target_ref text NOT NULL DEFAULT '',
  target_name text NOT NULL DEFAULT '',
  count_need integer NOT NULL DEFAULT 1,
  count_have integer NOT NULL DEFAULT 0,
  status text NOT NULL,
  reward_gold integer NOT NULL DEFAULT 0,
  reward_item text,
  phrase text NOT NULL DEFAULT '',
  say text NOT NULL DEFAULT '',
  brief text NOT NULL DEFAULT '',
  allow_betray integer NOT NULL DEFAULT 0,
  chain_id text NOT NULL DEFAULT '',
  chain_step integer NOT NULL DEFAULT 0,
  chain_kind text NOT NULL DEFAULT '',
  world_id text NOT NULL DEFAULT '',
  edge text NOT NULL DEFAULT '',
  gives_key integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS deeds (
  id text PRIMARY KEY,
  kind text NOT NULL,
  ref text NOT NULL DEFAULT '',
  step integer NOT NULL,
  world_id text NOT NULL,
  origin_x integer NOT NULL,
  origin_y integer NOT NULL,
  spread_ring integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS seams (
  id text PRIMARY KEY,
  a_world text NOT NULL,
  a_edge text NOT NULL,
  b_world text NOT NULL,
  b_edge text NOT NULL
);

CREATE TABLE IF NOT EXISTS chains (
  id text PRIMARY KEY,
  world_id text NOT NULL,
  kind text NOT NULL,
  length integer NOT NULL,
  edge text NOT NULL DEFAULT '',
  dest_world text NOT NULL DEFAULT '',
  done integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS chain_steps (
  id text PRIMARY KEY,
  chain_id text NOT NULL,
  world_id text NOT NULL,
  step integer NOT NULL,
  template text NOT NULL,
  giver_id text NOT NULL DEFAULT '',
  giver_x integer NOT NULL DEFAULT 0,
  giver_y integer NOT NULL DEFAULT 0,
  at_x integer NOT NULL DEFAULT 0,
  at_y integer NOT NULL DEFAULT 0,
  reserved_npc text NOT NULL DEFAULT '',
  target_name text NOT NULL DEFAULT '',
  target_ref text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  offered integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS threads (
  id text PRIMARY KEY,
  world_id text NOT NULL REFERENCES worlds(id),
  template text NOT NULL,
  note text NOT NULL DEFAULT '',
  reserved_npc text,
  target_ref text NOT NULL DEFAULT '',
  target_name text NOT NULL DEFAULT '',
  at_x integer,
  at_y integer,
  used integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS key_locks (
  id text PRIMARY KEY,
  world_id text NOT NULL REFERENCES worlds(id),
  item_id text NOT NULL,
  key_x integer NOT NULL,
  key_y integer NOT NULL,
  lock_x integer NOT NULL,
  lock_y integer NOT NULL,
  key_placed integer NOT NULL DEFAULT 0,
  lock_placed integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS llm_cache (
  hash text PRIMARY KEY,
  body text NOT NULL
);

CREATE TABLE IF NOT EXISTS talk_lines (
  id integer PRIMARY KEY AUTOINCREMENT,
  npc_id text NOT NULL,
  speaker text NOT NULL,
  text text NOT NULL,
  step integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS journal (
  id integer PRIMARY KEY AUTOINCREMENT,
  text text NOT NULL,
  step integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS player (
  id integer PRIMARY KEY,
  hp integer NOT NULL,
  max_hp integer NOT NULL,
  gold integer NOT NULL,
  steps integer NOT NULL DEFAULT 0,
  world_id text,
  rx integer NOT NULL DEFAULT 0,
  ry integer NOT NULL DEFAULT 0,
  x integer NOT NULL DEFAULT 0,
  y integer NOT NULL DEFAULT 0,
  mode text NOT NULL DEFAULT 'explore',
  focus_id text,
  scene_counts text NOT NULL DEFAULT '{}',
  open_skill text NOT NULL DEFAULT '',
  skill_marks integer NOT NULL DEFAULT 0,
  mp integer NOT NULL DEFAULT 0,
  max_mp integer NOT NULL DEFAULT 0,
  skill_a_name text NOT NULL DEFAULT '',
  skill_a_effect text NOT NULL DEFAULT '',
  skill_a_cost integer NOT NULL DEFAULT 0,
  skill_b_name text NOT NULL DEFAULT '',
  skill_b_effect text NOT NULL DEFAULT '',
  skill_b_cost integer NOT NULL DEFAULT 0,
  charge_name text NOT NULL DEFAULT '',
  worn_weapon text NOT NULL DEFAULT '',
  worn_armor text NOT NULL DEFAULT '',
  worn_trinket text NOT NULL DEFAULT '',
  last_fight text NOT NULL DEFAULT '',
  name text NOT NULL DEFAULT '',
  hints text NOT NULL DEFAULT '[]',
  hints_on integer NOT NULL DEFAULT 1,
  opened integer NOT NULL DEFAULT 0,
  saved_step integer NOT NULL DEFAULT 0
);
