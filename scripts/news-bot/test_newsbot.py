import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from newsbot_lib import normalize_url, clean_url, shorten_title, strip_site_name, parse_feed, select_entries

NOW = datetime(2026, 12, 9, 12, 0, tzinfo=timezone.utc)


def e(title, url, hours=1):
    return {"title": title, "url": url, "published": NOW - timedelta(hours=hours)}


class TestUrl(unittest.TestCase):
    def test_normalize(self):
        self.assertEqual(normalize_url("https://Ex.com/a/?utm_source=x&id=1#top"), "https://ex.com/a?id=1")
        self.assertEqual(normalize_url("https://ex.com/a/"), normalize_url("https://ex.com/a"))
        self.assertEqual(normalize_url("https://ex.com/a?utm_medium=m"), "https://ex.com/a")


class TestClean(unittest.TestCase):
    def test_clean(self):
        self.assertEqual(clean_url("https://q.com/a/b/?utm_source=x&k=1#f"), "https://q.com/a/b/?k=1")


class TestTitle(unittest.TestCase):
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

    def test_ask_prefix_skipped_and_fewer_than_count(self):
        feeds = [("X", [e("Ask HN: q", "https://x/1"), e("fine", "https://x/2")])]
        self.assertEqual([c["title"] for c in select_entries(feeds, 5, set(), NOW)], ["fine"])


if __name__ == "__main__":
    unittest.main()
