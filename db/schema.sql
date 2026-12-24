-- ハッカーのろし DB Schema

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  karma INTEGER NOT NULL DEFAULT 0,
  about TEXT DEFAULT '',
  delay INTEGER NOT NULL DEFAULT 0,
  noprocrast INTEGER NOT NULL DEFAULT 0,
  maxvisit INTEGER NOT NULL DEFAULT 20,
  minaway INTEGER NOT NULL DEFAULT 180,
  showdead INTEGER NOT NULL DEFAULT 0,
  last_visit TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  -- アカウント削除フラグ（#76）。deleted=1 のとき表示時は [deleted] に置換し、
  -- ログインも拒否する。username は UNIQUE 制約で永久ロックされる（再取得不可）。
  deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  -- 管理者フラグ（#77）。is_admin=1 のユーザーのみ /admin/* ページにアクセスできる。
  -- 初期管理者は seed.sql で id=1 (noroshi) に付与する。本番では UPDATE で手動付与する。
  is_admin INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  url TEXT,
  text TEXT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  points INTEGER NOT NULL DEFAULT 1,
  comment_count INTEGER NOT NULL DEFAULT 0,
  type TEXT NOT NULL DEFAULT 'story' CHECK (type IN ('story', 'ask', 'show', 'poll')),
  dead INTEGER NOT NULL DEFAULT 0,
  -- pool / invited (#194)。本家 HN の second-chance pool と invited 相当。
  -- in_pool=1 の story は /pool に pooled_at 降順で並び、フロントページ1ページ目の
  -- 末尾にもランダムで最大3件差し込まれる。invited=1 は再投稿への招待済みを表し、
  -- /invited に invited_at 降順で並ぶ。いずれも管理者（is_admin=1）のみが API 経由で操作する。
  in_pool INTEGER NOT NULL DEFAULT 0,
  pooled_at TEXT,
  invited INTEGER NOT NULL DEFAULT 0,
  invited_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  story_id INTEGER NOT NULL REFERENCES stories(id),
  parent_id INTEGER REFERENCES comments(id),
  points INTEGER NOT NULL DEFAULT 1,
  dead INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS votes (
  user_id INTEGER NOT NULL REFERENCES users(id),
  item_id INTEGER NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('story', 'comment', 'poll_option')),
  vote_type TEXT NOT NULL DEFAULT 'up' CHECK (vote_type IN ('up', 'down')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (user_id, item_id, item_type)
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id),
  story_id INTEGER NOT NULL REFERENCES stories(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (user_id, story_id)
);

CREATE TABLE IF NOT EXISTS hidden (
  user_id INTEGER NOT NULL REFERENCES users(id),
  story_id INTEGER NOT NULL REFERENCES stories(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (user_id, story_id)
);

CREATE TABLE IF NOT EXISTS username_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  old_username TEXT NOT NULL,
  new_username TEXT NOT NULL,
  changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- IP ban テーブル（#77）。骨格のみ。CAPTCHA セルフ unban (#91) と
-- 自動 ban (#92) は別 Issue で追加する。
-- expires_at が NULL のときは無期限 ban、未来時刻のときは時限 ban、
-- 過去時刻になったら自動的に解除扱い（クエリ側で判定）。
-- 物理削除（DELETE）で unban する。履歴保持は将来要件、kako-jun 1人運用ではシンプル優先。
CREATE TABLE IF NOT EXISTS ip_bans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  banned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  expires_at TEXT,
  banned_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);

-- Poll options (#74). type='poll' のストーリーに紐づく選択肢。
-- position は表示順を保つための整数。投票は votes テーブルに item_type='poll_option' で記録する。
-- 複数選択肢への投票が可能（1ユーザーが複数の option に upvote できる）。
-- ON DELETE CASCADE: stories の物理削除時に poll_options も自動削除する。
-- 現状の deleteStory は title/text を [deleted] に置換する論理削除のみで物理削除しないため
-- 通常運用では発火しないが、将来 admin による物理削除や DB クリーンアップに備える。
CREATE TABLE IF NOT EXISTS poll_options (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_poll_options_story ON poll_options(story_id);

CREATE TABLE IF NOT EXISTS flags (
  user_id INTEGER NOT NULL REFERENCES users(id),
  item_id INTEGER NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('story', 'comment')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (user_id, item_id, item_type)
);

-- ログイン失敗履歴（#92 自動 ban）。
-- IP 単位で連続失敗をカウントするための短期保持テーブル。
-- 24 時間以上前のレコードは確率削除で肥大化を抑制（hooks.server.ts から）。
CREATE TABLE IF NOT EXISTS ip_login_failures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_ip_login_failures_ip_created ON ip_login_failures(ip, created_at);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_hidden_user_id ON hidden(user_id);
CREATE INDEX IF NOT EXISTS idx_favorites_user_id ON favorites(user_id);
CREATE INDEX IF NOT EXISTS idx_stories_created_at ON stories(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_type ON stories(type);
CREATE INDEX IF NOT EXISTS idx_stories_user_id ON stories(user_id);
CREATE INDEX IF NOT EXISTS idx_stories_in_pool ON stories(in_pool, pooled_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_invited ON stories(invited, invited_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_story_id ON comments(story_id);
CREATE INDEX IF NOT EXISTS idx_comments_parent_id ON comments(parent_id);
CREATE INDEX IF NOT EXISTS idx_comments_user_id ON comments(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_flags_item ON flags(item_id, item_type);
CREATE INDEX IF NOT EXISTS idx_username_history_old ON username_history(old_username);
CREATE INDEX IF NOT EXISTS idx_username_history_user ON username_history(user_id);
CREATE INDEX IF NOT EXISTS idx_ip_bans_ip ON ip_bans(ip);
CREATE INDEX IF NOT EXISTS idx_ip_bans_expires ON ip_bans(expires_at);

-- Migrations (#76 アカウント削除)
-- SQLite/D1 の ALTER TABLE は IF NOT EXISTS をサポートしないため、
-- 既存DBに対しては手動で1度だけ流す。新規セットアップでは上の CREATE TABLE 側で列が定義済み。
-- 本番デプロイ時は以下の ALTER 文を `wrangler d1 execute` 等で1度だけ流すこと。
-- ALTER TABLE users ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;
-- ALTER TABLE users ADD COLUMN deleted_at TEXT;

-- Migrations (#74 投票投稿)
-- stories.type と votes.item_type の CHECK 制約変更は SQLite では ALTER TABLE できない。
-- 本番では table を再作成する（CREATE TABLE ... AS SELECT で移行）か、新規 DB を投入する。
-- 詳細は docs/operations.md 参照。新規 poll_options テーブルは下の CREATE TABLE で作成する。

-- Migrations (#77 IP ban / 管理者フラグ)
-- 既存DBに対しては手動で1度だけ流す。詳細は docs/operations.md を参照。
-- ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;
-- UPDATE users SET is_admin = 1 WHERE id = 1;
-- CREATE TABLE ip_bans (...) -- 上記 CREATE TABLE 文を流す

-- Migrations (#92 IP 自動 ban)
-- 既存DBに対しては手動で1度だけ流す。詳細は docs/operations.md 参照。
-- CREATE TABLE ip_login_failures (...) -- 上記 CREATE TABLE 文を流す
-- CREATE INDEX idx_ip_login_failures_ip_created ON ip_login_failures(ip, created_at);

-- Migrations (#90 /forgot 削除 / email カラム廃止)
-- email カラムは認証用途として機能しなかったため廃止する。
-- D1 (SQLite) は DROP COLUMN を限定的にサポートする (3.35+)。
-- 本番では1度だけ流す:
-- ALTER TABLE users DROP COLUMN email;
-- 古いランタイムで DROP COLUMN が使えない環境では、docs/operations.md の
-- 「CHECK 制約変更が必要になった場合の汎用テーブル再作成手順」と同じ
-- rename → 新 CREATE → INSERT SELECT → DROP 旧 パターンで email を除外して再作成する。
-- 詳細は docs/operations.md 参照。
