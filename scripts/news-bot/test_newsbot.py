import threading
import unittest
import urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from news_bot import Site
from newsbot_lib import normalize_url, clean_url, shorten_title, strip_site_name, parse_feed, select_entries, is_show_title
from sources import SHOW_PATTERNS, SOURCES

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
        for ok in ["自作のツールを作ってみた", "○○を作りました", "個人開発でアプリを作った話", "アプリを開発しました"]:
            self.assertTrue(is_show_title(ok, SHOW_PATTERNS), ok)
        for ng in ["Appleのサービスで障害", "Datadogがオープンソースとして公開", "新製品をリリースしました",
                   "新サービスを公開しました", "○○の使い方"]:
            self.assertFalse(is_show_title(ng, SHOW_PATTERNS), ng)

    def test_only_show_sources(self):
        names = {s["name"] for s in SOURCES if s.get("show")}
        self.assertEqual(names, {"Zenn", "Qiita"})
        for n in ("Publickey", "ITmedia NEWS", "GIGAZINE"):
            self.assertNotIn(n, names)

    def test_filter_selects_only_matching(self):
        f = lambda en: is_show_title(en["title"], SHOW_PATTERNS)
        feeds = [("X", [e("普通の記事", "https://x/1"), e("ツールを作ってみた", "https://x/2")])]
        self.assertEqual([c["title"] for c in select_entries(feeds, 1, set(), NOW, entry_filter=f)], ["ツールを作ってみた"])
        self.assertEqual(select_entries([("X", [e("普通", "https://x/1")])], 1, set(), NOW, entry_filter=f), [])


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
