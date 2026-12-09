# news-bot

日本の IT ニュースを RSS/Atom から拾い、ハッカーのろしへ通常の投稿フォームと同じ経路で毎日自動投稿する。**AI は使わない**（公開タイトルとリンクをそのまま使う）。Python 標準ライブラリのみ。

## 使い方

```bash
# 選定結果だけ見る（投稿しない）
uv run python3 scripts/news-bot/news_bot.py --dry-run

# ログインだけ確認（投稿しない。連打しないこと）
uv run python3 scripts/news-bot/news_bot.py --check-login --env-file ~/.config/hacker-noroshi/bot.env

# 投稿（既定 合計 4 件 = story 3 + show 1・11 分間隔。全体で約 35 分かかる）
uv run python3 scripts/news-bot/news_bot.py --env-file ~/.config/hacker-noroshi/bot.env
```

| オプション | 既定 | 意味 |
|---|---|---|
| `--count` | 4 | 合計の投稿件数（show を含む） |
| `--ask-count` | 1 | ask キューから出す最大件数（0 で無効。2 日以上空いたときだけ） |
| `--max-age-hours` | 48 | 対象とする記事の新しさ |
| `--show-count` | 1 | うち show の最大件数。該当が無ければ 0 件で、story では埋めない |
| `--interval-min` | 11 | 投稿間隔（分）。サイトは同一ユーザー 10 分間隔の制限 |
| `--state` | `~/.local/state/hacker-noroshi-news-bot/posted.json` | 投稿済み URL の記録 |
| `--env-file` | なし | `KEY=VALUE` 形式の認証情報ファイル |
| `--log-file` | `~/.local/state/hacker-noroshi-news-bot/bot.log` | ログの追記先（標準出力にも出す）。`run.cmd` は `%LOCALAPPDATA%\hacker-noroshi-news-bot\bot.log` を指定 |
| `--dry-run` / `--check-login` | | 上記参照 |

注意: `--check-login` の連打は、ログイン失敗が重なると IP ban（5 分間に 10 回失敗）に近づく。必要なときだけ 1 回試す。

環境変数: `NOROSHI_USER` / `NOROSHI_PASSWORD` / `NOROSHI_BASE_URL`（既定 `https://hn.llll-ll.com`）。パスワードはリポ・ログに出さない。証明書の指定が要る環境では `SSL_CERT_FILE` を設定する。

## 仕組み

- 情報源は `sources.py` に一か所。足し引きはそこだけ。各ソースは 1 実行につき 1 回だけ取得し、User-Agent は `hacker-noroshi-news-bot (+https://hn.llll-ll.com)`。
- 直近 48 時間のエントリを、ソースを巡回して `--count` 件選ぶ。
- 既出 URL（`utm_*`・フラグメント・末尾スラッシュを除いて比較）を除外。重複判定は状態ファイルと、サイト側の新着（`/api/v0/newstories.json` と各 `/api/v0/item/{id}.json`、上限 60 件）の両方。
- タイトルは 80 文字以内（超過は末尾を `…`）。サイト名の接頭辞・接尾辞は除く。
- ログインは `POST /login?/login`、投稿は `POST /submit`（`Origin` ヘッダ付き）。ログインは 1 実行で最大 2 回（失敗の繰り返しによる IP ban を避ける）。429 は間隔を空けて再試行。1 件失敗しても続行し、全滅のときだけ終了コード非 0。
- 投稿に失敗した URL は状態ファイルの `failed` に回数を記録し、3 回失敗したら以後の候補から外す。数えるのはその URL 固有の失敗（400 系・5xx）だけで、429・401・通信エラーは数えない。
- 状態ファイルは一時ファイル→`os.replace` で原子的に保存する。壊れていたら WARN を出して `.bak` に退避し、空で続行する。
- 各ソースには 1 実行あたりの最大件数（`max_per_run`）を設定できる（Zenn・Qiita は 1 件）。上限に達したら他ソースが補う。

## 興味の限定

収集対象は「個人開発者の宣伝」。海外展開・本家 Hacker News を優先（比率高め）し、国内の告知も扱う。`sources.py` の `TOPIC_PATTERNS`（個人開発／インディー／海外展開／海外向け／英語化／多言語化／Product Hunt／Hacker News／Show HN／Reddit／収益化／ローンチ等の明確な語と、個人開発・インディー・自作との併用の宣伝・告知・集客・マーケティング・ユーザー獲得・グロース・認知。SaaS は海外・収益化との併用のみで、「OSS」「オープンソース」「宣伝」「マーケティング」単独は不可）に合うタイトルだけを story・show とも採用する。トピック適合は topical でない情報源（Publickey・ITmedia・GIGAZINE・Zenn の /feed・Qiita 人気）にだけ効く。Zenn のトピック別フィード・Qiita の個人開発タグ・はてなブックマークの個人開発検索のように、情報源自体がテーマで絞られているもの（`topical: True`）は確認を省く。適合しなければ件数を減らし、無関係な一般 IT ニュースでは埋めない。`--max-age-hours` で対象期間を変えられる（既定 48）。

海外系（`OVERSEAS_PATTERNS` に合うタイトル、または日本語を含まない英語タイトルは海外扱い）は優先して選ぶ。story/show 枠のうち、候補がある限り`OVERSEAS_RATIO`（既定 0.75＝4 分の 3 以上。4 件なら 3 件）を海外系にし、足りない分は国内の宣伝系で補う（国内を 0 にはしない）（二段選抜、`select_prioritized`）。海外系が 0 なら国内のみ。show に海外系の候補が無い日は、その分も story 枠で海外系を多めに選ぶ（合計の下限を story 側で満たす）。dry-run の種別欄に `/海外` が付く。

更新の遅いテーマ別フィード（Zenn の Product Hunt・indiehackers）は `max_age_hours` で新しさの上限を個別に延ばしている（読み物として古びない記事。投稿済みは状態ファイルで除外）。

## 種別

- story（通常のリンク投稿）が 3 件、show が 1 件。show は、タイトルが個人発信の情報源（Zenn・Qiita。`sources.py` の `show` フラグ）の記事のうち、「作ってみた／作りました／作った話／自作／開発しました／個人開発」等の自作を示す語（`SHOW_PATTERNS`）に合うものから選ぶ。企業の製品発表を拾わないため、Publickey・ITmedia・GIGAZINE は story 専用で、「公開しました」「リリース」単独は判定に使わない。該当が無い日は show 0 件。
- show は submit フォームの `storyType=show` で投稿する（タイトルに「Show HN:」は付けない）。
- poll は自動化しない。選択肢は人間が書くもので、AI は使わない方針のため。
- ask は運営の自作自演（練習の場）。質問の下書きは `asks.json`（`[{title, text}]`）に置いたキューから 1 本ずつ、`storyType=ask`・text 投稿（URL なし）で出す。最後に ask を投稿した日から 2 日以上空いていれば、次の未投稿 1 本を投稿する。投稿済み index と最終日は状態ファイルに記録し、キューが尽きたら静かにスキップ。`--ask-count 0` で無効。**キューへの追加は `asks.json` の末尾に足す**（既存の順序は変えない。投稿済み index と整合させるため）。先頭が海外宣伝・本家 HN、末尾に国内の告知（title は 80 文字・UTF-16 単位以内。テストが検査する）。AI はその場で生成しない。

## ログ

1 件 1 行（時刻・結果・タイトル・URL、タブ区切り）で、標準出力と `--log-file` の両方に出す（ファイルは追記）。タスクスケジューラー経由の定時実行でも `run.cmd` が `--log-file` を指定するので、実行結果は `bot.log` で確認できる。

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
