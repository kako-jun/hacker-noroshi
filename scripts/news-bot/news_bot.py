"""日本の IT ニュースを RSS から拾い、ハッカーのろしへ通常のフォームと同じ経路で投稿する。
AI は使わない。公開タイトルとリンクをそのまま使う。"""
import argparse
import ssl
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timezone
from http.cookiejar import CookieJar
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import math
from newsbot_lib import (ask_due, filter_topic, widen_age, overseas_quota, is_overseas_title, is_show_title, normalize_url, parse_feed,
                        select_entries, select_prioritized)  # noqa: E402
from sources import OVERSEAS_PATTERNS, OVERSEAS_RATIO, SHOW_PATTERNS, SOURCES, TOPIC_PATTERNS, USER_AGENT  # noqa: E402

DEFAULT_STATE = Path.home() / ".local" / "state" / "hacker-noroshi-news-bot" / "posted.json"
TIMEOUT = 30


def ssl_context():
    """証明書検証は有効のまま。SSL_CERT_FILE 等の環境変数は既定どおり尊重する。
    Python 3.13 の厳格モード(VERIFY_X509_STRICT)だけ外す（企業・検査プロキシ環境の CA で落ちるため）。"""
    ctx = ssl.create_default_context()
    ctx.verify_flags &= ~ssl.VERIFY_X509_STRICT
    return ctx


DEFAULT_LOG = DEFAULT_STATE.parent / "bot.log"
LOG_FILE = None


def log(result, title="", url=""):
    ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = f"{ts}\t{result}\t{title}\t{url}"
    print(line, flush=True)
    if LOG_FILE:
        try:
            Path(LOG_FILE).parent.mkdir(parents=True, exist_ok=True)
            with open(LOG_FILE, "a", encoding="utf-8") as f:
                f.write(line + "\n")
        except OSError:
            pass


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
        except (urllib.error.URLError, OSError) as e:
            return 0, {}, f"network error: {e}"

    def login(self):
        """成功なら True。失敗しても再試行はしない（呼び出し側が回数を管理）。"""
        status, _, _ = self._post("/login?/login", {
            "username": self.user, "password": self.password, "next": "/"})
        self.logged_in = any(c.name == "session" for c in self.jar)
        return self.logged_in

    def submit(self, title, url, kind="story", text=None):
        """(status, info)。通常のフォーム POST なので成功は 302 で /item/N（200 と読み替えて返す）。
        /login への 302 は未ログイン（401）。それ以外の 302 は想定外（502）。
        フォーム検証失敗は 400 / 429 で、info にはレスポンス本文から抜いた error 文言を入れる。
        通信エラーは status 0。ask は url を空にして text で投稿する。"""
        fields = {"title": title, "storyType": kind}
        if text is not None:
            fields["text"] = text
        else:
            fields["url"] = url
        status, headers, body = self._post("/submit", fields)
        if status in (302, 303):
            loc = headers.get("Location", "")
            if loc.startswith("/item/"):
                return 200, loc
            if loc.startswith("/login"):
                return 401, loc
            return 502, f"unexpected redirect to {loc}"
        m = re.search(r'class="form-error[^"]*"[^>]*>(.*?)</div>', body, re.S)
        return status, (m.group(1).strip() if m else body[:200])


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
    """{"urls": set, "failed": {url: 回数}, "ask_index": int, "ask_last": "YYYY-MM-DD"|None}
    壊れた JSON は WARN を出して .bak に退避し、空の状態で続行する。"""
    empty = {"urls": set(), "failed": {}, "ask_index": 0, "ask_last": None}
    path = Path(path)
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return empty
    try:
        d = json.loads(text)
        return {"urls": set(d.get("urls", [])), "failed": dict(d.get("failed", {})),
                "ask_index": int(d.get("ask_index", 0)), "ask_last": d.get("ask_last")}
    except (ValueError, AttributeError, TypeError):
        bak = path.with_name(path.name + ".bak")
        try:
            os.replace(path, bak)
        except OSError:
            pass
        log("WARN", f"状態ファイルが壊れていたため {bak} に退避して空で続行します", str(path))
        return empty


def save_state(path, state):
    """一時ファイルに書いてから os.replace で置き換える（途中で止まっても壊れない）。"""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps({"urls": sorted(state["urls"]), "failed": state["failed"],
                               "ask_index": state["ask_index"], "ask_last": state["ask_last"]},
                              ensure_ascii=False, indent=0), encoding="utf-8")
    os.replace(tmp, path)


def load_asks():
    return json.loads((Path(__file__).resolve().parent / "asks.json").read_text(encoding="utf-8"))


def record_failure(state, c, status):
    """その URL 固有の失敗（400 系・5xx）だけ failed に数える。
    429（レート制限）・401（未ログイン）・通信エラー（status 0）は URL の問題ではないので数えない。"""
    if c["kind"] != "ask" and status not in (0, 401, 429):
        state["failed"][c["norm"]] = state["failed"].get(c["norm"], 0) + 1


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
    ap.add_argument("--count", type=int, default=4, help="合計件数（show を含む）")
    ap.add_argument("--show-count", type=int, default=1, help="うち show の最大件数（該当が無ければ 0 件。story では埋めない）")
    ap.add_argument("--dry-run", action="store_true", help="投稿せず選定結果だけ表示")
    ap.add_argument("--check-login", action="store_true", help="ログインだけ試して終了")
    ap.add_argument("--ask-count", type=int, default=1, help="ask キューから 1 実行で投稿する最大件数（0 で無効）。前回から 2 日以上空いたときだけ")
    ap.add_argument("--max-age-hours", type=float, default=48)
    ap.add_argument("--interval-min", type=float, default=11)
    ap.add_argument("--state", default=str(DEFAULT_STATE))
    ap.add_argument("--log-file", default=str(DEFAULT_LOG), help="ログの追記先（標準出力にも出す）")
    ap.add_argument("--env-file")
    args = ap.parse_args(argv)

    global LOG_FILE
    LOG_FILE = args.log_file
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

    state = load_state(args.state)
    seen = state["urls"] | site_urls(base)
    feeds = fetch_feeds()
    affixes = {s["name"]: s.get("name_affixes", []) for s in SOURCES}
    caps = {s["name"]: s["max_per_run"] for s in SOURCES if "max_per_run" in s}
    now = datetime.now(timezone.utc)
    topical = {s["name"] for s in SOURCES if s.get("topical")}
    feeds = filter_topic(feeds, topical, TOPIC_PATTERNS)
    feeds = widen_age(feeds, {s["name"]: s["max_age_hours"] for s in SOURCES if "max_age_hours" in s},
                      now, args.max_age_hours)
    kw = dict(affixes=affixes, failed=state["failed"], max_age_hours=args.max_age_hours)
    show_names = {s["name"] for s in SOURCES if s.get("show")}
    overseas = lambda e: is_overseas_title(e["title"], OVERSEAS_PATTERNS)
    total_overseas = overseas_quota(args.count, OVERSEAS_RATIO)
    shows = select_prioritized([f for f in feeds if f[0] in show_names], args.show_count, seen, now,
                               overseas, overseas_quota(args.show_count, OVERSEAS_RATIO), caps=caps,
                               entry_filter=lambda e: is_show_title(e["title"], SHOW_PATTERNS), **kw)
    for c in shows:
        c["kind"] = "show"
    caps_left = dict(caps)
    for c in shows:
        if c["source"] in caps_left:
            caps_left[c["source"]] -= 1
    n_over_show = sum(1 for c in shows if overseas(c))
    stories = select_prioritized(feeds, max(args.count - args.show_count, 0),
                                 seen | {c["norm"] for c in shows}, now, overseas,
                                 max(total_overseas - n_over_show, 0), caps=caps_left, **kw)
    for c in stories:
        c["kind"] = "story"
    chosen = stories + shows
    asks = []
    if args.ask_count > 0:
        queue = load_asks()
        last = date.fromisoformat(state["ask_last"]) if state["ask_last"] else None
        if ask_due(date.today(), last, state["ask_index"], len(queue)):
            for i in range(state["ask_index"], min(state["ask_index"] + args.ask_count, len(queue))):
                asks.append({"kind": "ask", "source": "ask-queue", "title": queue[i]["title"],
                             "text": queue[i]["text"], "url": "", "norm": f"ask:{i}", "index": i})
    chosen += asks

    if args.dry_run:
        for c in chosen:
            log("DRY", f"{c['kind']}{'/海外' if c['kind'] != 'ask' and overseas(c) else ''}\t[{c['source']}] {c['title']}", c["url"] or c.get("text", "")[:40])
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
    ok_count = 0
    for n, c in enumerate(chosen):
        if n > 0:
            time.sleep(args.interval_min * 60)
        for attempt in range(4):
            status, info = site.submit(c["title"], c["url"], c["kind"], c.get("text"))
            if status == 200:
                log("POSTED", f"{c['kind']}\t{c['title']}", f"{c['url']} -> {info}")
                ok_count += 1
                if c["kind"] == "ask":
                    state["ask_index"] = c["index"] + 1
                    state["ask_last"] = date.today().isoformat()
                else:
                    state["urls"].add(c["norm"])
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
            record_failure(state, c, status)
            break
        save_state(args.state, state)
    return 0 if ok_count else 1


if __name__ == "__main__":
    sys.exit(main())
