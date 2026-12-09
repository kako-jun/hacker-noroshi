"""情報源の設定。足し引きはこのリストだけで行う。"""

USER_AGENT = "hacker-noroshi-news-bot (+https://hn.llll-ll.com)"

# name: 表示用の名前 / url: RSS または Atom の URL
# name_affixes: タイトルから取り除くサイト名の接頭辞・接尾辞
# show: True なら Show（自作紹介）の候補にする（個人発信の情報源のみ）
# max_per_run: 1 実行あたりの最大件数（省略は無制限）。上限に達したら他ソースが補う
SOURCES = [
    {"name": "Publickey", "url": "https://www.publickey1.jp/atom.xml", "name_affixes": ["Publickey"]},
    {"name": "ITmedia NEWS", "url": "https://rss.itmedia.co.jp/rss/2.0/news_bursts.xml", "name_affixes": ["ITmedia NEWS", "ITmedia"]},
    {"name": "GIGAZINE", "url": "https://gigazine.net/news/rss_2.0/", "name_affixes": ["GIGAZINE"]},
    # Zenn には人気順の RSS が無い（/topics/*/feed もトピックの新着順）ため /feed のまま 1 件枠
    {"name": "Zenn", "url": "https://zenn.dev/feed", "name_affixes": ["Zenn"], "max_per_run": 1, "show": True},
    {"name": "Qiita", "url": "https://qiita.com/popular-items/feed", "name_affixes": ["Qiita"], "max_per_run": 1, "show": True},
]

# 自作紹介（Show）の候補は、個人発信の情報源（"show": True）のエントリだけから探す。
# 企業の製品発表を拾わないため、「公開しました」「リリース」単独のような語は入れない。
SHOW_PATTERNS = [
    r"作ってみ(た|ました)",
    r"作りました",
    r"作った(話|件|ので)",
    r"自作",
    r"開発しました",
    r"個人開発",
]
