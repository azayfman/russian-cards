"""Local reading edition and deterministic network for browser checks."""
import json

NEWS_URL = 'https://raw.githubusercontent.com/azayfman/russian-cards/news-data/latest.json'
STORY = {
    "id": "ab" * 10, "date": 1700000000000, "source": "voices", "topic": "Science",
    "title": "Новый телескоп для школьников",
    "url": "https://ru.globalvoices.org/2023/11/11/123/",
    "body": "Школьники получили новый телескоп, чтобы наблюдать за звёздами.\nВ проекте участвуют 23 школы.",
    "english": "The pupils received a telescope.", "credit": "Test author",
    "original": "https://globalvoices.org/2023/11/11/test/"
}
SAMPLE = {
    "version": 1, "generated": 1700001000000,
    "stories": [STORY] + [
        dict(id=str(i)*20, source="bbc", topic="World", date=1699999000000-i,
             title=title, url=f"https://www.bbc.com/russian/{i}")
        for i, title in enumerate(["Школьникам подарили телескоп", "В городе открыли новый парк", "В горах выпал снег"], 1)
    ],
    "words": {
        "школьников": ["шко́льник", "schoolchild", "noun · genitive · plural", 8200, "", 13],
        "школьникам": ["шко́льник", "schoolchild", "noun · dative · plural", 8200, "", 13],
        "телескоп": ["телеско́п", "telescope", "noun", 21000, "телеско́п", 100001],
        "школы": ["шко́ла", "school", "noun", 200, ""],
        "новый": ["но́вый", "new", "adjective", 103, "но́вый"]
    }
}


def local_news(context):
    # Offline tests run a real service worker. Avoid routing or switching off
    # the HTTP cache for unrelated requests. Record only this one request.
    context.add_init_script("""(() => {
        const real = window.fetch;
        window.edition = """ + json.dumps(SAMPLE) + """;
        window.newsChecks = [];
        window.fetch = async (url,options) => {
            if (url!==""" + json.dumps(NEWS_URL) + """) return real(url,options);
            newsChecks.push(options?.credentials);
            return Response.json(edition);
        };
    })()""")
