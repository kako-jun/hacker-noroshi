"""ニュース自動投稿の純粋関数群（ネットワークを使わない）。"""
import math
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

TITLE_MAX = 80


TRACKING_KEYS = {"fbclid", "gclid", "yclid", "msclkid", "igshid", "ref", "ref_src", "ref_url",
                 "mc_cid", "mc_eid", "_ga", "cmpid"}


def _is_tracking(key):
    k = key.lower()
    return k.startswith("utm_") or k in TRACKING_KEYS


def _query_without_tracking(query):
    return [(k, v) for k, v in parse_qsl(query, keep_blank_values=True) if not _is_tracking(k)]


def normalize_url(url):
    """重複判定用。scheme を https に統一・先頭 www. 除去・追跡キー除去・クエリをキー順に並べる・
    フラグメントと末尾スラッシュ除去・ホスト小文字化。"""
    p = urlsplit(url.strip())
    host = p.netloc.lower()
    if host.startswith("www."):
        host = host[4:]
    query = sorted(_query_without_tracking(p.query))
    return urlunsplit(("https", host, p.path.rstrip("/"), urlencode(query), ""))


def clean_url(url):
    """投稿用 URL。追跡キーとフラグメントだけ除き、scheme・host・パスは元のまま。"""
    p = urlsplit(url.strip())
    return urlunsplit((p.scheme, p.netloc, p.path, urlencode(_query_without_tracking(p.query)), ""))


def strip_site_name(title, affixes):
    t = title.strip()
    for a in affixes:
        for sep in ("|", "｜", "-", "－", "–", "—", ":", "："):
            for pat in (rf"\s*{re.escape(sep)}\s*{re.escape(a)}\s*$", rf"^\s*{re.escape(a)}\s*{re.escape(sep)}\s*"):
                t2 = re.sub(pat, "", t)
                if t2 and t2 != t:
                    t = t2
        # 【ITmedia】のような括弧つき接頭辞
        t = re.sub(rf"^[\[【(（]\s*{re.escape(a)}\s*[\]】)）]\s*", "", t)
    return t.strip()


def _u16len(t):
    return len(t.encode("utf-16-le")) // 2


def shorten_title(title, limit=TITLE_MAX):
    """サイト側の title.length（UTF-16 単位）で limit 以内に収める。超えたら末尾を … にする。"""
    t = re.sub(r"\s+", " ", title).strip()
    if _u16len(t) <= limit:
        return t
    out = ""
    for ch in t:
        if _u16len(out + ch) > limit - 1:
            break
        out += ch
    return out.rstrip() + "…"


def _local(tag):
    return tag.rsplit("}", 1)[-1]


def _parse_date(s):
    if not s:
        return None
    s = s.strip()
    try:
        d = parsedate_to_datetime(s)
    except (TypeError, ValueError):
        try:
            d = datetime.fromisoformat(s.replace("Z", "+00:00"))
        except ValueError:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d


def parse_feed(xml_text):
    """RSS 2.0 / RSS 1.0(RDF) / Atom を [{title, url, published(datetime|None)}] に。"""
    root = ET.fromstring(xml_text)
    entries = []
    for el in root.iter():
        if _local(el.tag) not in ("item", "entry"):
            continue
        title = url = date = None
        for c in el:
            n = _local(c.tag)
            if n == "title":
                title = "".join(c.itertext()).strip()
            elif n == "link":
                href = c.get("href")
                if href:
                    if c.get("rel", "alternate") == "alternate" or url is None:
                        url = href.strip()
                elif c.text and c.text.strip() and url is None:
                    url = c.text.strip()
            elif n in ("pubDate", "published", "date", "updated") and (date is None or n != "updated"):
                date = _parse_date(c.text)
        if title and url:
            entries.append({"title": title, "url": url, "published": date})
    return entries


def is_topic_title(title, patterns):
    """興味の範囲（個人開発の海外展開・本家 HN の周辺）に合うタイトルか。"""
    return any(re.search(p, title, re.I) for p in patterns)


def filter_topic(feeds, topical_names, patterns):
    """topical な情報源はそのまま、それ以外はタイトルが patterns に合うエントリだけ残す。"""
    out = []
    for name, entries in feeds:
        if name in topical_names:
            out.append((name, entries))
        else:
            out.append((name, [e for e in entries if is_topic_title(e["title"], patterns)]))
    return out


def ask_due(today, last_date, index, queue_len, min_days=2):
    """次の ask を投稿してよいか。last_date は date|None。"""
    if index >= queue_len:
        return False
    return last_date is None or (today - last_date).days >= min_days


def widen_age(feeds, windows, now, default_hours):
    """windows: {ソース名: 時間}。そのソースで default_hours より古く windows 以内のエントリは
    日付なし（新しい扱い）にして、全体の新しさ判定を通す。"""
    out = []
    for name, entries in feeds:
        w = windows.get(name)
        if w and w > default_hours:
            entries = [dict(e, published=None) if e["published"] is not None
                       and now - timedelta(hours=w) <= e["published"] < now - timedelta(hours=default_hours) else e
                       for e in entries]
        out.append((name, entries))
    return out


def is_overseas_title(title, patterns):
    """海外系か。パターンに合う、または日本語を含まない英語タイトル。"""
    if any(re.search(p, title, re.I) for p in patterns):
        return True
    return not re.search(r"[\u3040-\u30ff\u3400-\u9fff]", title) and bool(re.search(r"[A-Za-z]{3}", title))


def overseas_quota(count, ratio):
    """count 件のうち海外系にする最低件数。国内も 1 件は残す（count が 2 以上のとき）。"""
    q = math.ceil(count * ratio)
    return min(q, count - 1) if count >= 2 else q


def select_prioritized(feeds, count, seen, now, priority, min_priority, caps=None, entry_filter=None, **kw):
    """priority(entry) に合う候補を先に min_priority 件まで選び、残りを全体から補う（二段選抜）。
    優先の候補が足りなければ、足りない分は他の候補で補う（候補自体が無ければ減らす）。"""
    caps = dict(caps or {})
    base = entry_filter or (lambda e: True)
    first = select_entries(feeds, min(min_priority, count), seen, now, caps=caps,
                           entry_filter=lambda e: base(e) and priority(e), **kw)
    for c in first:
        if c["source"] in caps:
            caps[c["source"]] -= 1
    rest = select_entries(feeds, count - len(first), seen | {c["norm"] for c in first}, now,
                          caps=caps, entry_filter=entry_filter, **kw)
    return first + rest


def is_show_title(title, patterns):
    """自作紹介らしいタイトルか。"""
    return any(re.search(p, title) for p in patterns)


def select_entries(feeds, count, seen, now, max_age_hours=48, affixes=None, caps=None, failed=None, max_failures=3, entry_filter=None):
    """feeds: [(source_name, entries)]。ラウンドロビンで count 件選ぶ。
    seen: 正規化済み URL の集合（破壊しない）。日付なしのエントリは新しいとみなす。
    caps: {ソース名: 1 実行あたりの最大件数}。上限に達したソースは飛ばし、他ソースが補う。
    failed: {正規化 URL: 失敗回数}。max_failures 回以上失敗した URL は候補から外す。"""
    affixes = affixes or {}
    caps = caps or {}
    failed = failed or {}
    taken_by = {}
    cutoff = now - timedelta(hours=max_age_hours)
    queues = []
    for name, entries in feeds:
        q = []
        for e in entries:
            if e["published"] is not None and e["published"] < cutoff:
                continue
            if entry_filter and not entry_filter(e):
                continue
            q.append(e)
        q.sort(key=lambda e: e["published"] or now, reverse=True)
        queues.append((name, q))
    taken = set(seen)
    chosen = []
    idx = 0
    while len(chosen) < count and any(q for _, q in queues):
        name, q = queues[idx % len(queues)]
        idx += 1
        if taken_by.get(name, 0) >= caps.get(name, count):
            q.clear()
        while q:
            e = q.pop(0)
            if not e["url"].lower().startswith(("http://", "https://")):
                continue
            nu = normalize_url(e["url"])
            title = shorten_title(strip_site_name(e["title"], affixes.get(name, [])))
            if nu in taken or not title or failed.get(nu, 0) >= max_failures:
                continue
            # 先頭が Ask HN: / Show HN: だと ask/show 扱いになるため通常投稿から除外
            low = title.lower()
            if low.startswith("ask hn:") or low.startswith("show hn:"):
                continue
            taken.add(nu)
            taken_by[name] = taken_by.get(name, 0) + 1
            chosen.append({"source": name, "title": title, "url": clean_url(e["url"]), "norm": nu})
            break
    return chosen
