"""Edition-specific crosswalk. All output stays in the private PDF workspace."""
from collections import defaultdict
import json
from pathlib import Path
from tempfile import NamedTemporaryFile


def lines_from_pdf(entry, source, section):
    lines = []
    rows = source.get(section, [])
    for book, page, y, i in entry.get('sources', []):
        row = rows[i - 1] if 1 <= i <= len(rows) else {}
        lines.append(dict(book=book, file=row.get('file', source.get('src', '')),
                          pdfPage=page, y=y, row=i, cells=row.get('c', [])))
    return lines


def previous_ids(aliases):
    """A corrected card may have changed spelling in more than one build."""
    reverse = defaultdict(list)
    for former, target in aliases.items():
        seen = {former}
        while target not in seen:
            reverse[target].append(former)
            seen.add(target)
            if target not in aliases:
                break
            target = aliases[target]
    return reverse


def update_reference(old, key, current, aliases):
    # Manual notes survive a refresh. A check is only valid for the same
    # entry and source location, even when a gloss changes under the same ID.
    candidates = [key, *aliases]
    former = next((k for k in candidates if k in old and not old[k].get('retired')), key)
    prior = old.get(former, {})
    result = {**prior, **current, 'previousIds': sorted(aliases)}
    result.pop('retired', None)
    for field in ('edition', 'printedPage', 'checked', 'notes', 'confirmedParent'):
        result.setdefault(field, '')
    changed = (former != key or prior.get('retired') or any(
        prior.get(k) != v for k, v in current.items() if k != 'build'))
    if prior and changed:
        history = list(prior.get('history', []))
        history.append(dict(id=former, **{k: v for k, v in prior.items()
                                         if k not in ('history', 'id')}))
        result.update(history=history, checked='', confirmedParent='')
    return result


def write_refs(work, voc, raw, course, row_ids):
    """Preserve both occurrences of repeated entries and all wrapped lines.

    Suggested parents come from indentation and list order. Confirm them
    against the actual edition. Additional lists use lesson-local row keys
    because several such appearances may resolve to one study card.
    """
    path = Path(work) / 'course-references.private.json'
    old = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    result = {}
    previous = previous_ids(course.get('alias', {}))
    for section, kind in [('vocab', 'v'), ('extra', 'x')]:
        for lesson, rows in course.get(section, {}).items():
            ids = row_ids(rows, lesson, kind)
            source = raw.get(str(lesson), {})
            head = None
            for index, (cid, row, entry) in enumerate(zip(ids, rows, voc[int(lesson)][kind], strict=True)):
                key = cid if kind == 'v' else f'additional:{lesson}:{index + 1}'
                if key in result:
                    raise ValueError('Duplicate source key ' + key)
                sub = bool(entry['sub'])
                current = {
                    'section': section, 'lesson': int(lesson), 'listRow': index + 1,
                    'ru': row[0], 'en': row[1], 'partOfSpeech': row[3],
                    'subentry': sub, 'suggestedParent': head if sub else None,
                    'book': source.get('src', ''),
                    'pdfRows': lines_from_pdf(entry, source, section),
                    'build': course['built']
                }
                if not sub:
                    head = key
                result[key] = update_reference(old, key, current, previous.get(key, []))
    for key, former in old.items():
        if key not in result:
            result[key] = {**former, 'retired': True}
    if result != old or not path.exists():
        # Never truncate a hand-annotated ledger if writing fails.
        with NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent,
                               suffix='.private.json', delete=False) as temporary:
            json.dump(result, temporary, ensure_ascii=False, indent=2)
        Path(temporary.name).replace(path)
    return result
