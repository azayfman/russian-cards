"""Build a data-only Russian reading edition. Run from the repository root."""
import argparse
import concurrent.futures
import hashlib
import html
import json
import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from itertools import chain
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
# Feed endpoint, permitted article host. Also checked independently by the reader.
FEEDS = {
    "voices": ("https://ru.globalvoices.org/feed/", "ru.globalvoices.org"),
    "bank": ("https://www.cbr.ru/rss/RssPress", "www.cbr.ru"),
    "science": ("https://nplus1.ru/rss", "nplus1.ru"),
    "bbc": ("https://feeds.bbci.co.uk/russian/rss.xml", "www.bbc.com"),
    "dw": ("https://rss.dw.com/rdf/rss-ru-all", "www.dw.com"),
    "euro": ("https://ru.euronews.com/rss", "ru.euronews.com"),
    "rfi": ("https://www.rfi.fr/ru/rss", "www.rfi.fr"),
    "meduza": ("https://meduza.io/rss/all", "meduza.io"),
    "zona": ("https://zona.media/rss", "zona.media"),
    "radio": ("https://www.svoboda.org/api/z-pqpil-vomx-tper-ipp", "www.svoboda.org"),
    "tass": ("https://tass.ru/rss/v2.xml", "tass.ru"),
    "ria": ("https://ria.ru/export/rss2/archive/index.xml", "ria.ru"),
    "kom": ("https://www.kommersant.ru/rss/news.xml", "www.kommersant.ru"),
    "rbc": ("https://rssexport.rbc.ru/rbcnews/news/30/full.rss", "www.rbc.ru"),
    "un": ("https://news.un.org/feed/subscribe/ru/news/all/rss.xml", "news.un.org"),
    "tech": ("https://habr.com/ru/rss/news/?fl=ru", "habr.com"),
    "ua": ("https://www.pravda.com.ua/rus/rss/", "www.pravda.com.ua"),
}
TOPICS = {
    "Sport": "футбол|хокке|матч|турнир|олимпи|чемпион|спорт|теннис",
    "Science": "уч[её]ны|исследован|наук|космо|технолог|биолог|археолог|медицин|вирус|нейросет",
    "Culture": "культур|спектакл|музе|кино|фильм|искусств|выставк|музык|фестивал|певиц|писател|театр|концерт",
    "Security": "атак|удар|дрон|бпла|обстрел|ракет|армия|армии|военн|войн|войск|оружи|боев|обороны|взрыв|пво",
    "Economy": "эконом|торгов|налог|валют|рубл|нефт|ставк|бюджет|цен[ыау]|рынк|банка|финанс|акци[ий]|доллар|компани|экспорт",
    "Politics": "президент|министр|парламент|выбор|правительств|депутат|политик|переговор|голосован|дипломат|саммит|кремл|санкци",
    "Society": "суд|арест|полиц|задержа|пожар|погиб|школ|болезн|детей|семь[яи]|авари|погод|город|обществ|эваку",
}
WORDS = re.compile("[а-яё]+(?:-[а-яё]+)*")
DAY = 86400000


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def download(url):
    req = urllib.request.Request(url, headers={
        "User-Agent": "RussianCards/1.0 (+https://github.com/azayfman/russian-cards)"})
    with urllib.request.build_opener(NoRedirect()).open(req, timeout=14) as resp:
        data = resp.read(5_000_001)
    if len(data) > 5_000_000:
        raise ValueError("oversize response")
    return data


def clean(text):
    return " ".join(text.split())


class Prose(HTMLParser):
    """Read paragraphs as text. Never distribute publisher markup, frames or images."""
    def __init__(self, section):
        super().__init__()
        self.section = section
        self.stack = []
        self.parts = []
        self.author = ""

    def handle_starttag(self, tag, attrs):
        props = dict(attrs)
        if tag == "meta" and props.get("name") == "author":
            self.author = props.get("content") or ""
        if tag == "br":
            self.parts.append("\n")
        if tag in "area base br col embed hr img input link meta param source track wbr".split():
            return
        classes = (props.get("class") or "").split()
        blocked = tag in ("script", "style", "iframe", "figure", "noscript", "video", "svg")
        blocked |= bool({"wp-caption", "wp-caption-text", "originally-published", "postfooter",
                         "twitter-tweet", "instagram-media"}.intersection(classes))
        blocked |= (props.get("id") or "").startswith("read-next")
        self.stack.append((tag, self.section in classes, blocked))
        if tag in ("p", "h2", "h3", "li", "div", "blockquote", "tr"):
            self.parts.append("\n")

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                if tag in ("p", "h2", "h3", "li", "div", "blockquote", "tr"):
                    self.parts.append("\n")
                return

    def handle_data(self, text):
        if any(blocked for _, _, blocked in self.stack):
            return
        if not self.section or any(inside for _, inside, _ in self.stack):
            self.parts.append(re.sub(r"\s+", " ", text))


def prose(markup, section=None):
    parser = Prose(section)
    parser.feed(markup)
    parser.close()
    parts = [clean(x) for x in "".join(parser.parts).splitlines() if x.strip()]
    return "\n".join(parts), clean(parser.author)


def published(value):
    try:
        dt = parsedate_to_datetime(value)
    except ValueError:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("ambiguous date")
    return int(dt.timestamp() * 1000)


def topic(source, title):
    if source == "bank":
        return "Economy"
    if source in ("science", "tech"):
        return "Science"
    return next((k for k, pattern in TOPICS.items() if re.search(pattern, title.lower())), "World")


def entry(item, source, now):
    def field(name):
        return (item.findtext("{*}" + name) or "").strip()

    title = clean(html.unescape(field("title")))
    if not re.search("[а-яё]{3}", title, re.I) or len(title) > 400:
        return
    date = published(field("pubDate") or field("date"))
    if not now - 30 * DAY <= date <= now + 3600000:
        return
    link = urlsplit(field("link"))
    if link.scheme != "https" or link.netloc != FEEDS[source][1] or not link.path.startswith("/"):
        return
    url = link._replace(query=link.query if source == "bank" else "", fragment="").geturl()
    if len(url) > 1800:
        return
    story = dict(id=hashlib.sha256(url.encode()).hexdigest()[:20], source=source,
                 title=title, date=date, url=url, topic=topic(source, title))
    if source == "bank":
        body, _ = prose(field("description"))
        if 100 <= len(body) <= 40000:
            story.update(body=body, credit="Пресс-служба Банка России")
    elif source == "voices":
        article, _, footer = field("encoded").partition("<div class='gv-rss-footer'>")
        authors = re.findall(r"class='user-link'>([^<]+)", footer)
        body, _ = prose(article)
        # Skip material explicitly reproduced under other terms.
        if (authors and 300 <= len(body) <= 40000 and
                not re.search("с разрешения|впервые опубликован|была опубликована|перепечат|все права защищены", body, re.I)):
            story.update(body=body, credit=html.unescape(" · ".join(authors)))
            original = re.search(r"class='source-link'><a href='(https://globalvoices\.org/\d{4}/[\w/-]+/)'", footer)
            if original:
                story["original"] = original[1]
    return story


def parse_feed(data, source, now):
    if b"<!DOCTYPE" in data.upper() or b"<!ENTITY" in data.upper() or b"\x00" in data:
        raise ValueError("unsupported XML")
    stories, titles = {}, set()
    for item in ET.fromstring(data).iterfind(".//{*}item"):
        try:
            story = entry(item, source, now)
        except (ValueError, OverflowError, TypeError):
            continue
        if story and norm(story["title"]) not in titles:
            titles.add(norm(story["title"]))
            stories[story["id"]] = story
        if len(stories) >= (10 if source == "science" else 20):
            break
    return list(stories.values())


def supplement(story, old):
    original = story.get("original")
    science = story["source"] == "science" and re.fullmatch(
        r"https://nplus1\.ru/news/\d{4}/\d\d/\d\d/[\w-]+", story["url"])
    if not (original or science):
        return
    reuse = old and old["title"] == story["title"] and old.get("original") == original
    if reuse and science and old.get("body"):
        story.update(body=old["body"], credit=old["credit"])
    elif reuse and original and old.get("english"):
        story["english"] = old["english"]
    else:
        page = download(original or story["url"]).decode()
        text, author = prose(page, "entry" if original else "n1_material")
        if 400 <= len(text) <= 40000:
            if original:
                story["english"] = text
            elif author:
                story.update(body=text, credit=author)


def collect(source, now, previous):
    results = parse_feed(download(FEEDS[source][0]), source, now)
    for row in results:
        try:
            supplement(row, previous.get(row["id"]))
        except Exception as e:
            print(source, "supplement unavailable", type(e).__name__)
    return results


def norm(word):
    return word.lower().replace("ё", "е").replace("\u0301", "")


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, list):
        yield from chain.from_iterable(map(strings, value))


GRAMMAR = dict(NOUN="noun", ADJF="adjective", ADJS="short adjective", COMP="comparative",
               VERB="verb", INFN="infinitive", PRTF="participle", PRTS="short participle",
               GRND="adverbial participle", NUMR="numeral", ADVB="adverb", NPRO="pronoun",
               PRED="predicative", PREP="preposition", CONJ="conjunction", PRCL="particle",
               INTJ="interjection", nomn="nominative", gent="genitive", datv="dative",
               accs="accusative", ablt="instrumental", loct="prepositional", gen2="partitive",
               loc2="locative", sing="singular", plur="plural", masc="masculine", femn="feminine",
               neut="neuter", perf="perfective", impf="imperfective", past="past", pres="present",
               futr="future", impr="imperative")
CATS = dict(NOUN=0, INFN=1, VERB=1, ADJF=2, ADJS=2, PRTF=1, PRTS=1, GRND=1, ADVB=4, NPRO=5, PREP=6, NUMR=7)


def glossary(stories):
    import pymorphy3  # Only needed by the scheduled publisher.
    morph = pymorphy3.MorphAnalyzer()
    entries, stress = {}, {}
    for path in sorted((ROOT / "data/or").glob("w*.json")):
        for row in json.loads(path.read_text())["w"]:
            entries.setdefault(norm(row[2]), []).append(row)
    tables = json.loads((ROOT / "data/dict.json").read_text())
    verbs = json.loads((ROOT / "data/course.json").read_text())["verbs"]
    tables["v"] = {k: [v.get("np"), v.get("pa"), v.get("im")] for k, v in verbs.items()}
    for table in tables.values():
        for key, forms in table.items():
            for form in strings(forms):
                if "\u0301" in form or "ё" in form:
                    pair = (norm(key), norm(form))
                    if stress.setdefault(pair, form) != form:
                        stress[pair] = ""  # No reliable choice for forms with two stress patterns.
    terms = {w for row in stories for w in WORDS.findall((row["title"] + " " + row.get("body", "")).lower())
             if len(w) <= 55}
    result = {}
    for word in sorted(terms):
        analysis = morph.parse(word)[0]
        tag = analysis.tag
        lemma = analysis.normal_form
        rows = entries.get(norm(lemma), [])
        best = next((r for r in rows if r[4] == CATS.get(tag.POS, 9)), rows[0] if rows else None)
        details = (tag.POS, tag.case, tag.number, tag.gender, tag.aspect, tag.tense, tag.mood)
        grammar = " · ".join(GRAMMAR[x] for x in details if x in GRAMMAR)
        marked, meaning, rank = (best[2], best[3][:220], best[1]) if best else (lemma, "", 0)
        form = stress.get((norm(lemma), norm(word)), marked if norm(marked) == norm(word) else "")
        result[word] = [marked, meaning, grammar, rank, form, best[0] if best else 0]
    return result


def edition(previous):
    now = int(time.time() * 1000)
    old = {r["id"]: r for r in previous.get("stories", [])}
    stories, fresh = [], []
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        jobs = {k: pool.submit(collect, k, now, old) for k in FEEDS}
        for source, job in jobs.items():
            try:
                rows = job.result()
            except Exception as e:
                print(source, type(e).__name__)
                rows = []
            if rows:
                fresh.append(source)
            else:
                rows = [r for r in old.values() if r["source"] == source and r["date"] > now - 14 * DAY]
            stories.extend(rows)
            print(source, len(rows), "stories,", sum("body" in r for r in rows), "articles")
    if len(fresh) < 3 or not any(r.get("body") for r in stories):
        raise ValueError("too few available sources to replace previous edition")
    stories.sort(key=lambda r: -r["date"])
    return dict(version=1, generated=now, fresh=fresh, stories=stories, words=glossary(stories),
                glossaryLicense="OpenRussian.org and OpenCorpora.org, adapted under CC BY-SA 4.0")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--previous", type=Path)
    args = parser.parse_args()
    previous = json.loads(args.previous.read_text()) if args.previous else {}
    result = edition(previous)
    raw = json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode()
    if len(raw) > 5_000_000:
        raise ValueError("edition too large")
    args.output.write_bytes(raw)
    print(len(raw), "bytes,", len(result["words"]), "word forms")
