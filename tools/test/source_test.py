"""Synthetic pages, wrapped cells, repeated words and release failures."""
from tempfile import TemporaryDirectory
from pathlib import Path
import json
from tools.source_refs import write_refs
from tools.verify_release import read_url
from unittest.mock import patch, MagicMock
from urllib.error import HTTPError

def row_ids(rows, n, kind):
    ids=[]
    for i,row in enumerate(rows):
        key=f'{kind}:{n}:{row[0]}'
        ids.append(key+(f'#{i}' if key in ids else ''))
    return ids
rows=[['час','hour',0,'n'],['в час','at one',1,'p'],['час','hour',0,'n']]
course={'built':'2026-01-01','vocab':{1:rows},'alias':{},'extra':{1:[['дом','house',2,'n']]}}
entries={1:{'v':[dict(sub=0,sources=[[1,4,140,1]]),
    dict(sub=1,sources=[[1,4,604,2],[1,5,20,3]]),dict(sub=0,sources=[])],
    'x':[dict(sub=0,sources=[[1,5,25,1]])]}}
raw={'1':{'src':'Part A.pdf','vocab':[{'c':['час','hour']},{'c':['в час','at']},
    {'file':'Part B.pdf','c':['','one']}],'extra':[{'c':['дом','house']}]}}
with TemporaryDirectory() as work:
    p=Path(work)/'course-references.private.json'
    def build(): return write_refs(work,entries,raw,course,row_ids)
    first=build()
    assert len(first)==4
    k='v:1:в час'
    row=first[k]
    assert row['suggestedParent']=='v:1:час' and row['subentry']
    assert [s['pdfPage'] for s in row['pdfRows']]==[4,5]
    assert row['pdfRows'][1]['file']=='Part B.pdf'
    assert first['v:1:час#2']['pdfRows']==[]
    assert first['additional:1:1']['section']=='extra'
    row.update(edition='A',printedPage='3',checked='initials',notes='Page wraps')
    p.write_text(json.dumps(first),encoding='utf-8')
    course['built']='2026-01-02'
    assert build()[k]['checked']=='initials'
    rows[1][1]='at one o’clock'
    changed=build()[k]
    assert changed['checked']=='' and changed['history'][0]['checked']=='initials'
    assert changed['history'][0]['en']=='at one'
    assert changed['edition']=='A' and changed['printedPage']=='3'
    assert build()[k]==changed
    rows[1][0]='в час дня'
    new='v:1:в час дня'
    course['alias']={k:'old', 'old':new}
    renamed=build()
    assert renamed[k]['retired'] and renamed[new]['notes']=='Page wraps'
    assert set(renamed[new]['previousIds'])=={k,'old'}
    assert build()==renamed
    checked=renamed[new]
    checked.update(checked='ok')
    p.write_text(json.dumps(renamed),encoding='utf-8')
    entries[1]['v'][1]['sources'][0][1]=6
    assert build()[new]['checked']==''
    prior=p.read_bytes()
    entries[1]['v'].pop()
    try: build()
    except ValueError: pass
    else: raise AssertionError('Bad row count should stop the build')
    assert p.read_bytes()==prior
# A transient server response gets an isolated retry. A missing file is a failure.
response=MagicMock()
response.__enter__.return_value.read.return_value=b'course'
with patch('tools.verify_release.time.sleep') as wait, patch('tools.verify_release.urlopen',
         side_effect=[HTTPError('url',503,'temporary',{},None),response]) as get:
    assert read_url('url')==b'course' and get.call_count==2
    wait.assert_called_once_with(1)
with patch('tools.verify_release.urlopen', side_effect=HTTPError('url',404,'missing',{},None)) as get:
    try: read_url('url')
    except HTTPError: pass
    else: raise AssertionError('A missing asset is a failure')
    assert get.call_count==1
print('Private edition ledger, corrections, previous IDs and release retries passed.')
