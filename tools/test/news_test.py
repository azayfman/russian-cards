"""Offline checks for the publisher. No production endpoints or installed NLP packages."""
from tools.publish_news import parse_feed, published, prose

now = published("2026-12-20T20:00:00Z")
item = """<item><title>Банк России сохранил ставку</title>
<link>https://www.cbr.ru/press/PR/?file=18122026_133000key.htm</link>
<pubDate>Fri, 18 Dec 2026 13:30:00 +0300</pubDate>
<description><![CDATA[<script>bad</script><p>В декабре совет директоров принял решение
сохранить ключевую ставку.</p><p>Следующее заседание состоится в феврале.</p>]]></description></item>"""
feed = "<rss><channel>" + item * 2 + item.replace("www.cbr.ru", "www.cbr.ru@evil.example") + "</channel></rss>"
bank = parse_feed(feed.encode(), "bank", now)
assert len(bank) == 1 and bank[0]["url"].endswith("?file=18122026_133000key.htm")
assert bank[0]["date"] == published("2026-12-18T10:30:00Z")
assert "bad" not in bank[0]["body"] and "\nСледующее" in bank[0]["body"]
assert not parse_feed(feed.encode(), "bank", now + 60*86400000)
assert not parse_feed(feed.encode(), "bbc", now)
assert not parse_feed(feed.replace("Fri, 18 Dec", "INVALID").encode(), "bank", now)
rdf = """<rss xmlns="urn:news" xmlns:d="urn:dates"><item>
<title>Новости науки</title><link>https://www.dw.com/ru/example?tracker=test</link>
<d:date>2026-12-20T18:30:00Z</d:date><description>Protected</description></item></rss>"""
dw = parse_feed(rdf.encode(), "dw", now)
assert dw[0]["url"] == "https://www.dw.com/ru/example" and "body" not in dw[0]
assert prose("""<div class="entry"><figure>ignore</figure><p>Hello <b>world</b></p>
<p>Another paragraph.</p></div><p>Other</p>""", "entry")[0] == "Hello world\nAnother paragraph."
try:
    parse_feed(b'<!DOCTYPE rss><rss/>', "bank", now)
except ValueError:
    pass
else:
    raise AssertionError("unsafe XML accepted")
print("News feeds, date normalization, credit boundaries, host filtering, duplicate ids and plain text passed.")
