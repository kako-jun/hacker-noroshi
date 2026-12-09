import threading
import unittest
import urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
import json
import tempfile
import news_bot
from news_bot import Site, load_state, save_state, record_failure, load_asks
from newsbot_lib import overseas_quota, normalize_url, clean_url, shorten_title, strip_site_name, parse_feed, select_entries, select_prioritized, is_overseas_title, is_show_title, is_topic_title, filter_topic, ask_due
from sources import OVERSEAS_PATTERNS, OVERSEAS_RATIO, SHOW_PATTERNS, SOURCES, TOPIC_PATTERNS

NOW = datetime(2026, 12, 9, 12, 0, tzinfo=timezone.utc)


def e(title, url, hours=1):
    return {"title": title, "url": url, "published": NOW - timedelta(hours=hours)}


class TestUrl(unittest.TestCase):
    def test_normalize_strong(self):
        a = normalize_url("http://www.Ex.com/p/?b=2&a=1&fbclid=z&ref=tw")
        b = normalize_url("https://ex.com/p?a=1&b=2")
        self.assertEqual(a, b)
        self.assertEqual(a, "https://ex.com/p?a=1&b=2")

    def test_clean_keeps_scheme_and_www(self):
        self.assertEqual(clean_url("http://www.q.com/a?gclid=1&k=2"), "http://www.q.com/a?k=2")

    def test_normalize(self):
        self.assertEqual(normalize_url("https://Ex.com/a/?utm_source=x&id=1#top"), "https://ex.com/a?id=1")
        self.assertEqual(normalize_url("https://ex.com/a/"), normalize_url("https://ex.com/a"))
        self.assertEqual(normalize_url("https://ex.com/a?utm_medium=m"), "https://ex.com/a")


class TestClean(unittest.TestCase):
    def test_clean(self):
        self.assertEqual(clean_url("https://q.com/a/b/?utm_source=x&k=1#f"), "https://q.com/a/b/?k=1")


class TestTitle(unittest.TestCase):
    def test_utf16_boundary(self):
        # 絵文字は UTF-16 で 2 単位。80 単位以内に収まること（サロゲートペアを割らない）
        t = shorten_title("😀" * 50)
        self.assertLessEqual(len(t.encode("utf-16-le")) // 2, 80)
        self.assertTrue(t.endswith("…"))
        t.encode("utf-8")
        t2 = shorten_title("a" * 78 + "😀😀")
        self.assertLessEqual(len(t2.encode("utf-16-le")) // 2, 80)

    def test_shorten(self):
        self.assertEqual(shorten_title("短い"), "短い")
        t = shorten_title("あ" * 100)
        self.assertEqual(len(t), 80)
        self.assertTrue(t.endswith("…"))
        self.assertEqual(len(shorten_title("a" * 80)), 80)

    def test_strip_site(self):
        self.assertEqual(strip_site_name("記事 - ITmedia NEWS", ["ITmedia NEWS"]), "記事")
        self.assertEqual(strip_site_name("【ITmedia】記事", ["ITmedia"]), "記事")
        self.assertEqual(strip_site_name("記事 | GIGAZINE", ["GIGAZINE"]), "記事")
        self.assertEqual(strip_site_name("普通の記事", ["GIGAZINE"]), "普通の記事")


RSS = """<?xml version="1.0"?><rss version="2.0"><channel>
<item><title>A &amp; B</title><link>https://a.example/1</link><pubDate>Tue, 08 Dec 2026 10:00:00 +0900</pubDate></item>
<item><title>NoLink</title></item></channel></rss>"""
ATOM = """<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
<entry><title>C</title><link rel="alternate" href="https://c.example/2"/><published>2026-12-09T01:00:00Z</published></entry></feed>"""
RDF = """<?xml version="1.0"?><rdf:RDF xmlns="http://purl.org/rss/1.0/" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/">
<item><title>D</title><link>https://d.example/3</link><dc:date>2026-12-09T02:00:00+09:00</dc:date></item></rdf:RDF>"""


class TestParse(unittest.TestCase):
    def test_rss(self):
        r = parse_feed(RSS)
        self.assertEqual(len(r), 1)
        self.assertEqual(r[0]["title"], "A & B")
        self.assertEqual(r[0]["published"].astimezone(timezone.utc).hour, 1)

    def test_atom(self):
        r = parse_feed(ATOM)
        self.assertEqual(r[0]["url"], "https://c.example/2")
        self.assertIsNotNone(r[0]["published"])

    def test_rdf(self):
        r = parse_feed(RDF)
        self.assertEqual(r[0]["url"], "https://d.example/3")
        self.assertIsNotNone(r[0]["published"])


class TestSelect(unittest.TestCase):
    def test_round_robin(self):
        feeds = [("X", [e("x1", "https://x/1", 1), e("x2", "https://x/2", 2)]),
                 ("Y", [e("y1", "https://y/1", 1), e("y2", "https://y/2", 2)])]
        r = select_entries(feeds, 3, set(), NOW)
        self.assertEqual([c["title"] for c in r], ["x1", "y1", "x2"])

    def test_dedupe_and_old(self):
        feeds = [("X", [e("old", "https://x/0", 100), e("seen", "https://x/1/?utm_a=1"), e("dup", "https://x/2"),
                        e("dup2", "https://x/2/"), e("ok", "https://x/3")])]
        r = select_entries(feeds, 5, {normalize_url("https://x/1")}, NOW)
        self.assertEqual([c["title"] for c in r], ["dup", "ok"])

    def test_caps_and_fill(self):
        feeds = [("X", [e("x1", "https://x/1"), e("x2", "https://x/2"), e("x3", "https://x/3")]),
                 ("Y", [e("y1", "https://y/1"), e("y2", "https://y/2")])]
        r = select_entries(feeds, 4, set(), NOW, caps={"Y": 1})
        self.assertEqual([c["title"] for c in r], ["x1", "y1", "x2", "x3"])

    def test_failed_excluded(self):
        feeds = [("X", [e("bad", "https://x/1"), e("once", "https://x/2")])]
        r = select_entries(feeds, 5, set(), NOW, failed={normalize_url("https://x/1"): 3, normalize_url("https://x/2"): 2})
        self.assertEqual([c["title"] for c in r], ["once"])

    def test_ask_prefix_skipped_and_fewer_than_count(self):
        feeds = [("X", [e("Ask HN: q", "https://x/1"), e("fine", "https://x/2")])]
        self.assertEqual([c["title"] for c in select_entries(feeds, 5, set(), NOW)], ["fine"])


class _Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0))
        form = urllib.parse.parse_qs(self.rfile.read(n).decode())
        self.server.last_form = form
        origin_ok = self.headers.get("Origin") == f"http://127.0.0.1:{self.server.server_port}"
        self.send_response(302)
        if self.path == "/login?/login":
            ok = origin_ok and form.get("password") == ["pw"]
            if ok:
                self.send_header("Set-Cookie", "session=abc; Path=/")
            self.send_header("Location", "/" if ok else "/login")
        elif self.path == "/submit":
            if "session=abc" not in self.headers.get("Cookie", ""):
                self.send_header("Location", "/login")
            else:
                self.send_header("Location", "/item/7")
        self.send_header("Content-Length", "0")
        self.end_headers()


class TestShow(unittest.TestCase):
    def test_patterns(self):
        for ok in ["自作のツールを作ってみた", "○○を作りました", "個人開発したOSSが使われていた話", "アプリを開発しました", "仕組みを作ったので公開", "CLIを作って運用している", "自作しました"]:
            self.assertTrue(is_show_title(ok, SHOW_PATTERNS), ok)
        for ng in ["Appleのサービスで障害", "Datadogがオープンソースとして公開", "新製品をリリースしました",
                   "新サービスを公開しました", "○○の使い方", "自作PCの市場が縮小",
                   "校正ツールを5つ、料金と使い勝手で比べた｜個人開発したWebサイト校正ツール「fuSen」第二十二話"]:
            self.assertFalse(is_show_title(ng, SHOW_PATTERNS), ng)

    def test_only_show_sources(self):
        names = {s["name"] for s in SOURCES if s.get("show")}
        self.assertTrue(all(n.startswith(("Zenn", "Qiita")) for n in names))
        self.assertIn("Zenn", names)
        for n in ("Publickey", "ITmedia NEWS", "GIGAZINE"):
            self.assertNotIn(n, names)

    def test_filter_selects_only_matching(self):
        f = lambda en: is_show_title(en["title"], SHOW_PATTERNS)
        feeds = [("X", [e("普通の記事", "https://x/1"), e("ツールを作ってみた", "https://x/2")])]
        self.assertEqual([c["title"] for c in select_entries(feeds, 1, set(), NOW, entry_filter=f)], ["ツールを作ってみた"])
        self.assertEqual(select_entries([("X", [e("普通", "https://x/1")])], 1, set(), NOW, entry_filter=f), [])


class TestTopic(unittest.TestCase):
    def test_topic(self):
        for ok in ["個人開発のサービスを海外展開した", "Product Huntに出した", "Show HN の反応", "SaaSの収益化", "SaaSを海外展開",
                   "個人開発アプリの告知で気をつけたこと", "インディー開発者のためのマーケティング入門", "ユーザー獲得に苦戦した個人開発の1年", "インディー開発者の集客と告知", "個人事業主のアプリの認知を広げる宣伝"]:
            self.assertTrue(is_topic_title(ok, TOPIC_PATTERNS), ok)
        for ng in ["Appleのサービスで障害", "Linuxの脆弱性が発見される",
                   "PostgreSQLの大規模処理を支える「PG Proxy」、Datadogがオープンソースとして公開",
                   "SaaS管理「applog」に不正アクセス 連携サービスのID・パスやAPIキーなど漏えい", "OSSの新バージョン",
                   "新製品の宣伝キャンペーンを開始", "企業向けマーケティング支援サービスを発表", "告知: 来週メンテナンスを実施",
                   "個人情報の宣伝メール規制", "自作PCのグロース株", "一人称の認知バイアス", "個人の認知機能の話",
                   "ひとり親向け告知", "個人向けクラウドの宣伝強化"]:
            self.assertFalse(is_topic_title(ng, TOPIC_PATTERNS), ng)

    def test_filter_topic(self):
        feeds = [("A", [e("Appleで障害", "https://a/1"), e("個人開発の話", "https://a/2")]), ("T", [e("なんでも", "https://t/1")])]
        r = dict(filter_topic(feeds, {"T"}, TOPIC_PATTERNS))
        self.assertEqual([x["title"] for x in r["A"]], ["個人開発の話"])
        self.assertEqual(len(r["T"]), 1)


class TestOverseas(unittest.TestCase):
    OV = staticmethod(lambda en: is_overseas_title(en["title"], OVERSEAS_PATTERNS))

    def test_title(self):
        for ok in ["Product Huntに出した", "海外展開の話", "Show HN: my tool", "How I launched my app", "英語版を作った"]:
            self.assertTrue(is_overseas_title(ok, OVERSEAS_PATTERNS), ok)
        for ng in ["個人開発アプリの告知で気をつけたこと", "ユーザー獲得に苦戦した1年"]:
            self.assertFalse(is_overseas_title(ng, OVERSEAS_PATTERNS), ng)

    def _feeds(self, n_over, n_dom):
        over = [e(f"Product Huntで{i}", f"https://o/{i}", i + 1) for i in range(n_over)]
        dom = [e(f"個人開発の告知{i}", f"https://d/{i}", i + 1) for i in range(n_dom)]
        return [("O", over), ("D", dom)]

    def test_ratio_constant(self):
        self.assertEqual(OVERSEAS_RATIO, 0.75)
        self.assertEqual(overseas_quota(4, OVERSEAS_RATIO), 3)
        self.assertEqual(overseas_quota(8, OVERSEAS_RATIO), 6)
        self.assertEqual(overseas_quota(4, 0.5), 2)  # 定数を変えれば効く
        self.assertEqual(overseas_quota(1, OVERSEAS_RATIO), 1)

    def test_ratio_kept_when_many_overseas(self):
        r = select_prioritized(self._feeds(5, 5), 4, set(), NOW, self.OV, 3)
        self.assertEqual(len(r), 4)
        self.assertGreaterEqual(sum(self.OV(c) for c in r), 3)

    def test_fill_with_domestic_when_few_overseas(self):
        r = select_prioritized(self._feeds(1, 5), 4, set(), NOW, self.OV, 3)
        self.assertEqual(len(r), 4)
        self.assertEqual(sum(self.OV(c) for c in r), 1)

    def test_zero_overseas_domestic_only(self):
        r = select_prioritized(self._feeds(0, 5), 4, set(), NOW, self.OV, 3)
        self.assertEqual(len(r), 4)
        self.assertEqual(sum(self.OV(c) for c in r), 0)


class TestWindows(unittest.TestCase):
    def test_per_source_window(self):
        feeds = [("S", [e("old", "https://s/1", 24 * 30), e("older", "https://s/2", 24 * 200)]), ("T", [e("old2", "https://t/1", 24 * 30)])]
        r = select_entries(feeds, 5, set(), NOW, windows={"S": 24 * 90})
        self.assertEqual(sorted(c["title"] for c in r), ["old"])  # T は延ばさない・200 日前は範囲外

    def test_no_window_by_default(self):
        self.assertEqual(select_entries([("S", [e("old", "https://s/1", 24 * 30)])], 5, set(), NOW), [])

    def test_fresh_beats_old_in_same_source(self):
        feeds = [("S", [e("old", "https://s/1", 24 * 100), e("fresh", "https://s/2", 1)])]
        r = select_entries(feeds, 1, set(), NOW, windows={"S": 24 * 120})
        self.assertEqual([c["title"] for c in r], ["fresh"])
        r = select_entries(feeds, 2, set(), NOW, windows={"S": 24 * 120})
        self.assertEqual([c["title"] for c in r], ["fresh", "old"])

    def test_undated_goes_last(self):
        feeds = [("S", [{"title": "nodate", "url": "https://s/9", "published": None}, e("dated", "https://s/1", 5)])]
        self.assertEqual([c["title"] for c in select_entries(feeds, 2, set(), NOW)], ["dated", "nodate"])


class TestAsk(unittest.TestCase):
    def test_due(self):
        from datetime import date
        d = date(2026, 12, 10)
        self.assertTrue(ask_due(d, None, 0, 10))
        self.assertTrue(ask_due(d, date(2026, 12, 8), 3, 10))
        self.assertFalse(ask_due(d, date(2026, 12, 9), 3, 10))
        self.assertFalse(ask_due(d, date(2026, 12, 1), 10, 10))  # 尽きたら静かにスキップ

    def test_queue_titles(self):
        asks = load_asks()
        self.assertGreaterEqual(len(asks), 16)
        self.assertEqual(asks[10]["title"], "個人開発のサービスを、日本ではどこに告知しましたか？")
        for a in asks:
            self.assertLessEqual(len(a["title"].encode("utf-16-le")) // 2, 80, a["title"])
            self.assertTrue(a["text"].strip())


class TestState(unittest.TestCase):
    def test_atomic_roundtrip_and_corrupt(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "posted.json"
            st = {"urls": {"u"}, "failed": {"x": 1}, "ask_index": 2, "ask_last": "2026-12-10"}
            save_state(p, st)
            self.assertFalse((Path(d) / "posted.json.tmp").exists())
            self.assertEqual(load_state(p), st)
            p.write_text("{broken", encoding="utf-8")
            self.assertEqual(load_state(p)["urls"], set())
            self.assertTrue((Path(d) / "posted.json.bak").exists())

    def test_failure_counting(self):
        st = {"failed": {}}
        c = {"kind": "story", "norm": "n"}
        for status in (429, 401, 0):
            record_failure(st, c, status)
        self.assertEqual(st["failed"], {})
        record_failure(st, c, 400)
        record_failure(st, c, 500)
        self.assertEqual(st["failed"], {"n": 2})


class TestSite(unittest.TestCase):
    def setUp(self):
        self.srv = HTTPServer(("127.0.0.1", 0), _Handler)
        self.base = f"http://127.0.0.1:{self.srv.server_port}"
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()

    def test_login_and_submit(self):
        site = Site(self.base, "u", "pw")
        self.assertEqual(site.submit("t", "https://e/1")[0], 401)  # 未ログインは /login へ 302
        self.assertTrue(site.login())
        self.assertEqual(site.submit("t", "https://e/1", "show"), (200, "/item/7"))
        self.assertEqual(self.srv.last_form["storyType"], ["show"])

    def test_login_fail(self):
        self.assertFalse(Site(self.base, "u", "bad").login())


if __name__ == "__main__":
    unittest.main()
