# news-bot

日本の IT ニュースを RSS/Atom から拾い、ハッカーのろしへ通常の投稿フォームと同じ経路で毎日自動投稿する。**AI は使わない**（公開タイトルとリンクをそのまま使う）。Python 標準ライブラリのみ。

## 使い方

```bash
# 選定結果だけ見る（投稿しない）
uv run python3 scripts/news-bot/news_bot.py --dry-run

# ログインだけ確認（投稿しない）
uv run python3 scripts/news-bot/news_bot.py --check-login --env-file ~/.config/hacker-noroshi/bot.env

# 投稿（既定 5 件・11 分間隔。全体で約 45 分かかる）
uv run python3 scripts/news-bot/news_bot.py --env-file ~/.config/hacker-noroshi/bot.env
```

| オプション | 既定 | 意味 |
|---|---|---|
| `--count` | 5 | 投稿件数 |
| `--interval-min` | 11 | 投稿間隔（分）。サイトは同一ユーザー 10 分間隔の制限 |
| `--state` | `~/.local/state/hacker-noroshi-news-bot/posted.json` | 投稿済み URL の記録 |
| `--env-file` | なし | `KEY=VALUE` 形式の認証情報ファイル |
| `--dry-run` / `--check-login` | | 上記参照 |

環境変数: `NOROSHI_USER` / `NOROSHI_PASSWORD` / `NOROSHI_BASE_URL`（既定 `https://hn.llll-ll.com`）。パスワードはリポ・ログに出さない。証明書の指定が要る環境では `SSL_CERT_FILE` を設定する。

## 仕組み

- 情報源は `sources.py` に一か所。足し引きはそこだけ。各ソースは 1 実行につき 1 回だけ取得し、User-Agent は `hacker-noroshi-news-bot (+https://hn.llll-ll.com)`。
- 直近 48 時間のエントリを、ソースを巡回して `--count` 件選ぶ。
- 既出 URL（`utm_*`・フラグメント・末尾スラッシュを除いて比較）を除外。重複判定は状態ファイルと、サイト側の新着（`/api/v0/newstories.json` と各 `/api/v0/item/{id}.json`、上限 60 件）の両方。
- タイトルは 80 文字以内（超過は末尾を `…`）。サイト名の接頭辞・接尾辞は除く。
- ログインは `POST /login?/login`、投稿は `POST /submit`（`Origin` ヘッダ付き）。ログインは 1 実行で最大 2 回（失敗の繰り返しによる IP ban を避ける）。429 は間隔を空けて再試行。1 件失敗しても続行し、全滅のときだけ終了コード非 0。
- ログは 1 件 1 行（時刻・結果・タイトル・URL）。

## テスト

```bash
uv run python3 -m unittest discover -s scripts/news-bot
```

## Windows で毎日実行する

`run.cmd`（uv があれば uv、なければ python / `py -3`）と、タスク登録用の `register-task.ps1` を使う。

```powershell
powershell -ExecutionPolicy Bypass -File scripts\news-bot\register-task.ps1 -Time 08:00 -EnvFile $env:USERPROFILE\.config\hacker-noroshi\bot.env
```

ログオン中だけ動く。StartWhenAvailable（取りこぼしは次の機会に実行）・多重起動は IgnoreNew。
