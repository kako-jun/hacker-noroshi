"""日本の IT ニュースを RSS から拾い、ハッカーのろしへ通常のフォームと同じ経路で投稿する。
AI は使わない。公開タイトルとリンクをそのまま使う。"""
import argparse
import ssl
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from http.cookiejar import CookieJar
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from newsbot_lib import normalize_url, parse_feed, select_entries  # noqa: E402
from sources import SOURCES, USER_AGENT  # noqa: E402

DEFAULT_STATE = Path.home() / ".local" / "state" / "hacker-noroshi-news-bot" / "posted.json"
TIMEOUT = 30


def ssl_context():
    """証明書検証は有効のまま。SSL_CERT_FILE 等の環境変数は既定どおり尊重する。
    Python 3.13 の厳格モード(VERIFY_X509_STRICT)だけ外す（中継プロキシの CA で落ちるため）。"""
    ctx = ssl.create_default_context()
    ctx.verify_flags &= ~ssl.VERIFY_X509_STRICT
    return ctx


def log(result, title="", url=""):
    ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    print(f"{ts}\t{result}\t{title}\t{url}", flush=True)


def load_env_file(path):
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        v = v.strip().strip('"').strip("'")
        os.environ.setdefault(k.strip(), v)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


class Site:
    def __init__(self, base, user, password):
        self.base, self.user, self.password = base.rstrip("/"), user, password
        self.jar = CookieJar()
        self.opener = urllib.request.build_opener(
            NoRedirect, urllib.request.HTTPCookieProcessor(self.jar),
            urllib.request.HTTPSHandler(context=ssl_context()))
        self.logged_in = False

    def _post(self, path, fields):
        data = urllib.parse.urlencode(fields).encode()
        req = urllib.request.Request(self.base + path, data=data, method="POST", headers={
            "User-Agent": USER_AGENT, "Origin": self.base,
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "text/html"})
        try:
            r = self.opener.open(req, timeout=TIMEOUT)
            return r.status, r.headers, r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            return e.code, e.headers, e.read().decode("utf-8", "replace")

    def login(self):
        """成功なら True。失敗しても再試行はしない（呼び出し側が回数を管理）。"""
        status, _, _ = self._post("/login?/login", {
            "username": self.user, "password": self.password, "next": "/"})
        self.logged_in = any(c.name == "session" for c in self.jar)
        return self.logged_in

    def submit(self, title, url):
        """(status, info)。成功は 200 と /item/N、未ログインは 401、フォーム失敗はそのまま 4xx。
        通常のフォーム POST なので、成功は 302 /item/N、失敗は 400/429 の HTML。"""
        status, headers, body = self._post("/submit", {"title": title, "url": url, "storyType": "story"})
        if status in (302, 303):
            loc = headers.get("Location", "")
            if loc.startswith("/item/"):
                return 200, loc
            return 401, loc
        return status, body[:200]


def http_get(url):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=TIMEOUT, context=ssl_context()) as r:
        return r.read().decode("utf-8", "replace")


def site_urls(base):
    """サイト側の新着（API 上限 60 件）の URL を正規化して返す。失敗したら空集合。"""
    urls = set()
    try:
        ids = json.loads(http_get(base + "/api/v0/newstories.json"))
        for i in ids:
            try:
                item = json.loads(http_get(f"{base}/api/v0/item/{i}.json"))
            except Exception:
                continue
            if item and item.get("url"):
                urls.add(normalize_url(item["url"]))
    except Exception as e:
        log("WARN", f"サイト側の既出URL取得に失敗: {e}")
    return urls


def load_state(path):
    try:
        return set(json.loads(Path(path).read_text(encoding="utf-8")).get("urls", []))
    except (OSError, ValueError):
        return set()


def save_state(path, urls):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"urls": sorted(urls)}, ensure_ascii=False, indent=0), encoding="utf-8")


def fetch_feeds():
    feeds = []
    for s in SOURCES:
        try:
            feeds.append((s["name"], parse_feed(http_get(s["url"]))))
        except Exception as e:
            log("WARN", f"{s['name']} の取得に失敗: {e}", s["url"])
    return feeds


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--count", type=int, default=5)
    ap.add_argument("--dry-run", action="store_true", help="投稿せず選定結果だけ表示")
    ap.add_argument("--check-login", action="store_true", help="ログインだけ試して終了")
    ap.add_argument("--interval-min", type=float, default=11)
    ap.add_argument("--state", default=str(DEFAULT_STATE))
    ap.add_argument("--env-file")
    args = ap.parse_args(argv)

    if args.env_file:
        load_env_file(args.env_file)
    base = os.environ.get("NOROSHI_BASE_URL", "https://hn.llll-ll.com").rstrip("/")
    user, password = os.environ.get("NOROSHI_USER"), os.environ.get("NOROSHI_PASSWORD")

    if args.check_login:
        if not user or not password:
            log("ERROR", "NOROSHI_USER / NOROSHI_PASSWORD が未設定")
            return 1
        ok = Site(base, user, password).login()
        log("LOGIN_OK" if ok else "LOGIN_FAILED", f"user={user}", base)
        return 0 if ok else 1

    seen = load_state(args.state) | site_urls(base)
    feeds = fetch_feeds()
    affixes = {s["name"]: s.get("name_affixes", []) for s in SOURCES}
    chosen = select_entries(feeds, args.count, seen, datetime.now(timezone.utc), affixes=affixes)

    if args.dry_run:
        for c in chosen:
            log("DRY", f"[{c['source']}] {c['title']}", c["url"])
        log("INFO", f"選定 {len(chosen)} 件 / 既出URL {len(seen)} 件")
        return 0 if chosen else 1
    if not chosen:
        log("INFO", "投稿する新着がありません")
        return 0
    if not user or not password:
        log("ERROR", "NOROSHI_USER / NOROSHI_PASSWORD が未設定")
        return 1

    site = Site(base, user, password)
    if not site.login():
        log("LOGIN_FAILED", f"user={user}", base)
        return 1
    login_retries = 1  # ログインは 1 実行につき最大 2 回
    posted = set(load_state(args.state))
    ok_count = 0
    for n, c in enumerate(chosen):
        if n > 0:
            time.sleep(args.interval_min * 60)
        for attempt in range(4):
            status, info = site.submit(c["title"], c["url"])
            if status == 200:
                log("POSTED", c["title"], f"{c['url']} -> {info}")
                posted.add(c["norm"]); ok_count += 1
                break
            if status == 429 and attempt < 3:
                log("RETRY", "レート制限。待って再試行", c["url"])
                time.sleep(args.interval_min * 60)
                continue
            if status == 401 and login_retries > 0:
                login_retries -= 1
                if site.login():
                    continue
            log("FAILED", f"{c['title']} (HTTP {status} {str(info)[:80]})", c["url"])
            break
        save_state(args.state, posted)
    return 0 if ok_count else 1


if __name__ == "__main__":
    sys.exit(main())
