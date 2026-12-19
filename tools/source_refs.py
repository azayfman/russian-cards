"""Private ledger for checking the extracted vocabulary against a course edition."""
from pathlib import Path
import json


def write_refs(work, voc, raw, course, row_ids):
    path = Path(work) / 'course-references.private.json'
    old = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    result = {}
    for lesson, rows in course['vocab'].items():
        ids = row_ids(rows, lesson, 'v')
        for index, (key, entry) in enumerate(zip(ids, voc[int(lesson)]['v'])):
            prior = old.get(key, {})
            if not prior:
                prior = next((old[k] for k, v in course['alias'].items()
                              if v == key and k in old), {})
            src = raw.get(str(lesson), {})
            result[key] = {
                'edition': prior.get('edition', ''),
                'printedPage': prior.get('printedPage', ''),
                'checked': prior.get('checked', '') if key in old else '',
                'book': src.get('src', ''), 'listRow': index + 1,
                'subentry': bool(entry['sub']),
                'pdfRows': [dict(book=b, pdfPage=p, y=y, row=i)
                            for b,p,y,i in entry.get('sources', [])],
                'build': course['built'],
                'previousIds': [k for k, v in course['alias'].items() if v == key],
            }
    path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
