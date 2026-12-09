"""情報源の設定。足し引きはこのリストだけで行う。"""

USER_AGENT = "hacker-noroshi-news-bot (+https://hn.llll-ll.com)"

# name: 表示用の名前 / url: RSS または Atom の URL
# name_affixes: タイトルから取り除くサイト名の接頭辞・接尾辞
# show: True なら Show（自作紹介）の候補にする（個人発信の情報源のみ）
# max_age_hours: 更新の遅いテーマ別フィードだけ、新しさの上限を個別に延ばす（読み物として古びない記事。投稿済みは状態ファイルで除外される）
# max_per_run: 1 実行あたりの最大件数（省略は無制限）。上限に達したら他ソースが補う
# topical: True なら、その情報源自体がテーマ（個人開発・海外展開等）で絞られているため、
#          キーワード適合の確認を省く。False/省略はタイトルが TOPIC_PATTERNS に合うものだけ採用する。
SOURCES = [
    {"name": "Publickey", "url": "https://www.publickey1.jp/atom.xml", "name_affixes": ["Publickey"]},
    {"name": "ITmedia NEWS", "url": "https://rss.itmedia.co.jp/rss/2.0/news_bursts.xml", "name_affixes": ["ITmedia NEWS", "ITmedia"]},
    {"name": "GIGAZINE", "url": "https://gigazine.net/news/rss_2.0/", "name_affixes": ["GIGAZINE"]},
    {"name": "Zenn", "url": "https://zenn.dev/feed", "name_affixes": ["Zenn"], "max_per_run": 1, "show": True},
    {"name": "Zenn 個人開発", "url": "https://zenn.dev/topics/%E5%80%8B%E4%BA%BA%E9%96%8B%E7%99%BA/feed", "name_affixes": ["Zenn"], "max_per_run": 1, "show": True, "topical": True},
    {"name": "Zenn indiehackers", "url": "https://zenn.dev/topics/indiehackers/feed", "name_affixes": ["Zenn"], "max_per_run": 1, "max_age_hours": 24 * 200, "show": True, "topical": True},
    {"name": "Zenn SaaS", "url": "https://zenn.dev/topics/saas/feed", "name_affixes": ["Zenn"], "max_per_run": 1, "show": True, "topical": True},
    {"name": "Zenn スタートアップ", "url": "https://zenn.dev/topics/startup/feed", "name_affixes": ["Zenn"], "max_per_run": 1, "show": True, "topical": True},
    {"name": "Zenn Product Hunt", "url": "https://zenn.dev/topics/producthunt/feed", "name_affixes": ["Zenn"], "max_per_run": 3, "max_age_hours": 24 * 120, "show": True, "topical": True},
    {"name": "Zenn 集客", "url": "https://zenn.dev/topics/%E9%9B%86%E5%AE%A2/feed", "name_affixes": ["Zenn"], "max_per_run": 1, "max_age_hours": 24 * 150, "show": True, "topical": True},
    {"name": "Qiita", "url": "https://qiita.com/popular-items/feed", "name_affixes": ["Qiita"], "max_per_run": 1, "show": True},
    {"name": "Qiita 個人開発", "url": "https://qiita.com/tags/%E5%80%8B%E4%BA%BA%E9%96%8B%E7%99%BA/feed", "name_affixes": ["Qiita"], "max_per_run": 1, "show": True, "topical": True},
    {"name": "はてなブックマーク 個人開発", "url": "https://b.hatena.ne.jp/q/%E5%80%8B%E4%BA%BA%E9%96%8B%E7%99%BA?mode=rss&sort=recent", "name_affixes": ["はてなブックマーク"], "max_per_run": 1, "topical": True},
]

# 興味の限定: 個人開発者の宣伝（海外展開・Product Hunt・本家 Hacker News を含む）。
# topical でない情報源（Publickey / ITmedia / GIGAZINE / Zenn /feed / Qiita 人気）は、
# タイトルが下の明確な語に合うものだけ採用する（大文字小文字は無視）。
# 「OSS」「オープンソース」「SaaS」や、「宣伝」「マーケティング」単独のような広い語は入れない
# （企業の製品発表・広告を拾うため）。宣伝系の語は個人開発・インディー・個人・自作との併用のみ。
TOPIC_PATTERNS = [
    r"個人開発", r"インディー", r"indie", r"海外展開", r"海外向け", r"海外進出", r"英語(化|版|圏向け)", r"多言語化",
    r"Product ?Hunt", r"Hacker ?News", r"Show ?HN", r"Reddit", r"収益化", r"ローンチ", r"Indie ?Hackers",
    r"サイドプロジェクト", r"side ?project",
    r"SaaS.*(海外|収益化)", r"(海外|収益化).*SaaS",
    # 宣伝系の語は、個人開発を示す複合語との併用のみ（「個人」「自作」単独や「認知」「グロース」単独は拾わない）
    r"(個人開発|インディー|個人事業|個人サービス|個人アプリ|ひとり開発|一人開発).{0,30}(宣伝|告知|集客|マーケティング|ユーザー獲得|ユーザーグロース|(サービス|アプリ|プロダクト)の認知)",
    r"(宣伝|告知|集客|マーケティング|ユーザー獲得|ユーザーグロース|(サービス|アプリ|プロダクト)の認知).{0,30}(個人開発|インディー|個人事業|個人サービス|個人アプリ|ひとり開発|一人開発)",
]

# 海外系（優先して選ぶ）。タイトルがこれに合うか、日本語を含まない英語タイトルなら海外系とみなす。
# 1 実行の story/show 枠のうち、海外系の候補がある限りおおむね 4 分の 3 以上を海外系にする。
OVERSEAS_PATTERNS = [
    r"海外", r"英語(化|版|圏)", r"多言語化", r"グローバル", r"Product ?Hunt", r"Hacker ?News", r"Show ?HN", r"\bHN\b",
    r"Reddit", r"Indie ?Hackers", r"global", r"international",
]
OVERSEAS_RATIO = 0.75  # 海外系の最低比率（国内も 0 にはしない。候補が足りなければ国内で補う）

# 自作紹介（Show）の候補は、個人発信の情報源（"show": True）のエントリだけから探す。
# 企業の製品発表を拾わないため、「公開しました」「リリース」単独のような語は入れない。
SHOW_PATTERNS = [
    r"作ってみ(た|ました)",
    r"作りました",
    r"作った(?!話)",
    r"を作って",
    r"自作(した|しました|の)",
    r"開発しました",
    r"個人開発した(OSS|アプリ|サービス|ツール)",
]
