-- 2026-12-pool-invited.sql — pool / invited マイグレーション (#194)
--
-- 本家 HN の second-chance pool と invited 相当の列を stories に追加する。
-- in_pool / pooled_at: pool 選出状態と選出時刻（/pool の並び順、フロント差し込み用）
-- invited / invited_at: 再投稿への招待済みフラグと招待時刻（/invited の並び順用）
--
-- 適用方法:
--   wrangler d1 execute hacker-noroshi-db --remote --file=db/migrations/2026-12-pool-invited.sql
--
-- 注意: ALTER TABLE ADD COLUMN は冪等ではない（既存カラムだとエラー）。
-- 一部適用済みで再実行する場合は、該当行を個別 SQL で抜粋して流すこと。
-- CREATE INDEX は IF NOT EXISTS で冪等。

ALTER TABLE stories ADD COLUMN in_pool INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stories ADD COLUMN pooled_at TEXT;
ALTER TABLE stories ADD COLUMN invited INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stories ADD COLUMN invited_at TEXT;

CREATE INDEX IF NOT EXISTS idx_stories_in_pool ON stories(in_pool, pooled_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_invited ON stories(invited, invited_at DESC);
