"""情報源の設定。足し引きはこのリストだけで行う。"""

USER_AGENT = "hacker-noroshi-news-bot (+https://hn.llll-ll.com)"

# name: 表示用の名前 / url: RSS または Atom の URL
# name_affixes: タイトルから取り除くサイト名の接頭辞・接尾辞
SOURCES = [
    {"name": "Publickey", "url": "https://www.publickey1.jp/atom.xml", "name_affixes": ["Publickey"]},
    {"name": "ITmedia NEWS", "url": "https://rss.itmedia.co.jp/rss/2.0/news_bursts.xml", "name_affixes": ["ITmedia NEWS", "ITmedia"]},
    {"name": "はてなブックマーク IT", "url": "https://b.hatena.ne.jp/hotentry/it.rss", "name_affixes": ["はてなブックマーク"]},
    {"name": "Zenn", "url": "https://zenn.dev/feed", "name_affixes": ["Zenn"]},
    {"name": "Qiita", "url": "https://qiita.com/popular-items/feed", "name_affixes": ["Qiita"]},
    {"name": "GIGAZINE", "url": "https://gigazine.net/news/rss_2.0/", "name_affixes": ["GIGAZINE"]},
]
