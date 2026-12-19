// Data safety: checking a backup, merging records field by field, Replace all and Reset all with an undo copy, saving at the
// storage limit, the record-at-a-time journal, and start-up with damaged or newer saved data.
//   node tools/test/platform.test.mjs
import './shim.mjs';
import assert from 'node:assert/strict';

// IndexedDB stand-in: one object store that answers on a later turn, as the real one does.
const IDB = new Map(), later = f => setTimeout(f, 0);
globalThis.indexedDB = { open() { const r = {}; later(() => { r.result = { transaction() { const t = { objectStore: () => ({
  get(k) { const q = {}; later(() => { q.result = IDB.get(k); q.onsuccess && q.onsuccess(); }); return q; },
  getAllKeys() { const q = {}; later(() => { q.result = [...IDB.keys()]; q.onsuccess && q.onsuccess(); }); return q; },
  put(v, k) { IDB.set(k, v); later(() => t.oncomplete && t.oncomplete()); }, delete(k) { IDB.delete(k); later(() => t.oncomplete && t.oncomplete()); } }) }; return t; } }; r.onsuccess && r.onsuccess(); }); return r; } };
const nodes = new Map(), node = sel => { if (!nodes.has(sel)) nodes.set(sel, { style: { setProperty() { } }, dataset: {}, hidden: true, classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } }, addEventListener() { }, querySelector() { return null; }, querySelectorAll() { return []; }, append() { }, appendChild: x => x }); return nodes.get(sel); };
document.querySelector = node; document.body.style = {}; document.createElement = () => ({ textContent: '', innerHTML: '', remove() { this.gone = true; } });
Object.assign(globalThis, { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false }), requestAnimationFrame() { }, cancelAnimationFrame() { } });

// Saved by an earlier version: the evidence rows inside rc3, a whole rc3c, and two values a crafted backup could have left behind.
const DAY0 = Date.now() - 864e5, today = new Date().toISOString().slice(0, 10);
localStorage.setItem('rc3', JSON.stringify({ v: 3, set: { fcV: 2, flipAnim: 'flip"><img src=x onerror=alert(1)>', theme: 'stanczyk', lessons: [18] },
  meta: { xp: 5, log: { [today]: { n: 3, c: 2, xp: 5, t: 9, nw: 1, rv: 2 } }, quests: { [today]: { ids: [['review', '<img src=x onerror=alert(1)>']], prog: {}, done: {} } },
    evidence: { cards: { 'v:18:старый': { read: [1, 1, DAY0, 0, 1, 0, 0, 0] } }, delayed: { 'v:18:старый': { read: [1, 1, DAY0] } }, topics: {}, pairs: {}, misses: [] } }, custom: [], del: [], decks: [] }));
localStorage.setItem('rc3c', JSON.stringify({ 'v:18:старый': { s: 2, d: DAY0 + 5 * 864e5, i: 5, e: 250, r: 3, l: 0, p: 0, t: DAY0, m: DAY0 } }));

const store = await import('../../js/store.js');
const { S, ST, META, save, flush, restoreNewer, storageFailing } = store;
assert.equal(S.flipAnim, 'flip', 'a choice setting outside its list falls back to the default');
assert.equal(META.quests[today], undefined, 'a quest with a goal that is not a number is dropped');
assert.equal(META.evidence.cards['v:18:старый'].read[2], DAY0, 'evidence rows saved inside rc3 by an earlier version are kept');
assert.deepEqual(META.evidence.delayed['v:18:старый'].read, [1, 1, DAY0], 'older inline delayed results survive migration');
const { track, undoTrack } = await import('../../js/learning.js');
const { loadData, CARDS, byL } = await import('../../js/data.js');
await loadData();
const srs = await import('../../js/srs.js');
const B = await import('../../js/backup.js');
const { confirmTap } = await import('../../js/ui.js');
Object.assign(S, { sfx: false, haptics: false });
assert.equal((await restoreNewer()).how, null, 'nothing to bring back: the IndexedDB copy is empty');
let ok = 0; const pass = (msg) => { ok++; if (process.env.V) console.log('ok', msg); };

// ----- a backup is checked before anything in it is used
assert.equal(B.parseBackup('not json').error, 'json');
assert.equal(B.parseBackup('{"v":4,"cards":{}}').error, 'newer');
assert.equal(B.parseBackup('{"v":3}').error, 'kind');
const crafted = B.parseBackup(JSON.stringify({ v: 3, cards: { 'v:18:x': { s: 2, r: 1, t: 1, m: 1, evil: { a: 1 } }, 'v:18:y': { s: 'x' } },
  set: { syncPass:'private', githubToken:'private', flipAnim: 'flip" onmouseover="x', theme: '<b>', goal: 'lots', cardStyle: 'glass' },
  meta: { xp: 9, foo: '<script>', quests: { [today]: { ids: [['review', 5], ['<x>', 3]], prog: { review: 2 }, done: {} } }, log: { 'not a day': {}, [today]: { n: 'x' } } },
  custom: [{ id: 'v:18:x', ru: 'a', en: 'b' }, { id: 'u:abc', ru: 'да', en: 'yes', deck: '"><img src=x>' }, { id: 'u:def', ru: 'нет', en: 'no', deck: 1500000000 }],
  decks: [{ id: 18, name: 'steals a lesson' }, { id: 1500000000, name: 'Mine' }] })).j;
assert.deepEqual(Object.keys(crafted.cards), ['v:18:x']); assert.equal(crafted.cards['v:18:x'].evil, undefined);
assert.equal(crafted.set.syncPass,undefined); assert.equal(crafted.set.githubToken,undefined);
assert.equal(crafted.set.flipAnim, undefined); assert.equal(crafted.set.theme, undefined); assert.equal(crafted.set.goal, undefined); assert.equal(crafted.set.cardStyle, 'glass');
assert.equal(crafted.meta.foo, undefined); assert.deepEqual(crafted.meta.quests[today].ids, [['review', 5]]); assert.deepEqual(Object.keys(crafted.meta.log), [today]); assert.equal(crafted.meta.log[today].n, 0);
assert.deepEqual(crafted.custom.map(u => [u.id, u.deck]), [['u:abc', 1000], ['u:def', 1500000000]], 'a custom card never takes a course id, and its deck is a number');
assert.deepEqual(crafted.decks, [{ id: 1500000000, name: 'Mine' }], 'a deck never takes a lesson number');
pass('backup checks');

// ----- one card from two devices
const T = Date.now() - 1e6, sched = (r, t, extra) => ({ s: 2, d: t + 5 * 864e5, i: 5, e: 250, r, l: 0, p: 0, S: 5, D: 5, t, m: t, ...extra });
// a note typed on A, a review done later on B: both survive, either way round
let A = sched(2, T, { no: 'stress moves', ft: { no: T + 10 }, m: T + 10 }), Bv = sched(3, T + 20);
for (const m of [B.mergeCard(A, Bv), B.mergeCard(Bv, A)]) { assert.equal(m.r, 3); assert.equal(m.t, T + 20); assert.equal(m.no, 'stress moves'); }
// a star set on B after a review on A: the schedule stays A's
A = sched(4, T + 30); Bv = sched(1, T, { st: 1, ft: { st: T + 40 }, m: T + 40 });
for (const m of [B.mergeCard(A, Bv), B.mergeCard(Bv, A)]) { assert.equal(m.r, 4); assert.equal(m.st, 1); }
// a note removed later on one side stays removed
A = sched(2, T, { no: 'old', ft: { no: T } }); Bv = sched(2, T, { ft: { no: T + 5 } });
assert.equal(B.mergeCard(A, Bv).no, undefined); assert.equal(B.mergeCard(Bv, A).no, undefined);
// "mark as known" on a new device never beats real reviews, however much later it was done
const stub = { s: 2, p: 0, i: 30, e: 250, r: 0, l: 0, S: 30, D: 5, d: Date.now() + 9e8, t: Date.now(), m: Date.now() };
A = sched(6, T, { l: 1 }); for (const m of [B.mergeCard(A, stub), B.mergeCard(stub, A)]) { assert.equal(m.r, 6); assert.equal(m.l, 1); }
// a reset beats older reviews, not later ones
const reset = { s: 0, d: 0, i: 0, e: 250, r: 0, l: 0, p: 0, m: T + 50, rs: T + 50 };
assert.equal(B.mergeCard(sched(5, T + 40), reset).s, 0); assert.equal(B.mergeCard(reset, sched(5, T + 60)).r, 5);
pass('field-by-field merge');

// ----- merging a whole backup or another device
const [c1, c2, c3] = byL[18];
srs.applySrs(c1.id, 3); srs.applySrs(c1.id, 3); srs.patchCard(c2.id, { no: 'mine' }); srs.applySrs(c3.id, 3);
ST.decks.push({ id: 1001, name: 'Kitchen' }); ST.custom.push({ id: 'u:here1', ru: 'стол', en: 'table', deck: 1001 }); save('both');
const real = JSON.parse(JSON.stringify(ST.cards[c1.id]));
// The other device was set up new and marked the earlier lessons known: its stubs are newer than this device's reviews.
const other = { v: 3, cards: { [c1.id]: { ...stub }, [c2.id]: sched(2, Date.now() - 5000, { m: Date.now() - 5000 }) }, meta: { xp: 1 },
  decks: [{ id: 1001, name: 'Verbs' }], custom: [{ id: 'u:there1', ru: 'идти', en: 'to go', deck: 1001 }] };
let out = await B.mergeInto(B.parseBackup(other).j);
assert.equal(ST.cards[c1.id].r, real.r, 'a "known" stub from another device leaves the real schedule'); assert.equal(ST.cards[c1.id].d, real.d);
assert.equal(ST.cards[c2.id].no, 'mine', 'a review on the other device keeps the note typed here'); assert.equal(ST.cards[c2.id].r, 2);
const verbs = ST.decks.find(d => d.name === 'Verbs'), there = ST.custom.find(u => u.id === 'u:there1');
assert.ok(verbs && verbs.id !== 1001 && there.deck === verbs.id, 'a deck number taken here by another deck gets a new number, and its cards follow');
assert.equal(ST.custom.find(u => u.id === 'u:here1').deck, 1001);
pass('merge');

// A deletion from another device must remove a card, its index and its
// active study evidence, including on a later merge with an older phone.
const cid = there.id;
srs.patchCard(cid, { st: 1 });
const ev = META.evidence = {cards:{[cid]:{read:[0,1,T,T,0,T,0,0]}},topics:{},
  misses:[{id:cid}],pairs:{[JSON.stringify([cid,c1.id])]:[1,T]},tids:{winter:[cid,c1.id]}};
const oldDeck = { v:3, cards:{[cid]:sched(2,T)}, custom:[there,there], meta:{evidence:structuredClone(ev)} };
assert.equal(B.parseBackup(oldDeck).j.custom.length,1);
const deleted = await B.mergeInto(B.parseBackup({ v:3, cards:{}, del:[cid,c1.id] }).j);
assert.equal(deleted.removed,1);
await B.mergeInto(B.parseBackup(oldDeck).j);
assert.ok(!CARDS[cid] && !ST.custom.some(c=>c.id===cid) && !ST.cards[cid] && !ev.cards[cid]);
assert.ok(!ev.misses.length && !Object.keys(ev.pairs).length && !ev.tids.winter.includes(cid));
assert.ok(ST.cards[c1.id] && CARDS[c1.id], 'a deletion can only refer to a custom card');
pass('deletions and stale devices');

// ----- Reset all progress: schedules go, notes stay, an undo copy brings everything back, and a sync does not undo the reset
srs.patchCard(c1.id, { st: 1 }); const xp = META.xp = 120; save('both'); flush();
assert.ok(await B.keepUndo('Before Reset all progress'));
await B.resetAllProgress();
assert.equal(ST.cards[c1.id].s, 0); assert.equal(ST.cards[c1.id].r, 0); assert.equal(ST.cards[c1.id].st, 1, 'stars stay'); assert.equal(ST.cards[c2.id].no, 'mine', 'notes stay');
assert.equal(META.xp, 0); assert.ok(META.resetAt > 0);
// an older device that has not seen the reset
const stale = { v: 3, cards: { [c3.id]: sched(9, T), [c2.id]: sched(9, T, { no: 'theirs', ft: { no: Date.now() + 1 } }) }, meta: { xp: 500, log: { '2020-01-01': { n: 50 } } } };
await B.mergeInto(B.parseBackup(stale).j);
assert.equal(ST.cards[c3.id].s, 0, 'a schedule from before the reset does not come back'); assert.equal(META.xp, 0, 'nor do counters from before it');
assert.equal(ST.cards[c2.id].no, 'theirs', 'notes from that device still merge');
const u = await B.undoLast();
assert.ok(u && u.label === 'Before Reset all progress');
assert.equal(ST.cards[c1.id].r, real.r, 'undo brings the schedules back'); assert.equal(ST.cards[c1.id].st, 1); assert.equal(META.xp, xp);
pass('reset and undo');
// A device that has not seen a reset made elsewhere applies it when it merges with that device.
const resetAt = Date.now(); srs.applySrs(c3.id, 3);
await B.mergeInto(B.parseBackup({ v: 3, cards: {}, meta: { resetAt: resetAt - 1 } }).j);
assert.equal(ST.cards[c1.id].s, 0, 'reset made on another device applies here'); assert.ok(ST.cards[c3.id].r > 0, 'a review after that reset stays');
pass('reset from another device');

// ----- Replace all: the device ends up holding the backup, and the copy kept before it puts everything back
srs.applySrs(c1.id, 3); srs.applySrs(c1.id, 3); save('both'); flush();
const before = JSON.stringify(ST.cards[c1.id]), nCards = Object.keys(ST.cards).length;
assert.ok(await B.keepUndo('Before replacing with a backup'));
await B.mergeInto(B.parseBackup('{"v":3,"cards":{}}').j, { replace: true });
assert.equal(Object.keys(ST.cards).length, 0); assert.equal(ST.custom.length, 0);
await B.undoLast();
assert.equal(Object.keys(ST.cards).length, nCards); assert.equal(JSON.stringify(ST.cards[c1.id]).replace(/"m":\d+,?/, ''), before.replace(/"m":\d+,?/, ''));
assert.ok(ST.custom.some(u => u.id === 'u:here1'), 'own cards come back');
pass('replace and undo');

// ----- two taps: the second tap of a double tap does not confirm, and the row keeps its name
let ran = 0; const row = { dataset: {}, querySelector: () => null, appendChild: x => x };
confirmTap(row, () => ran++); confirmTap(row, () => ran++); assert.equal(ran, 0, 'a double tap does not confirm');
row.dataset.armed = Date.now() - 700; confirmTap(row, () => ran++); assert.equal(ran, 1); assert.equal(row.dataset.armed, undefined);
pass('confirm tap');

// ----- sync: a pasted Gist address gives its ID
const { gistId } = await import('../../js/sync.js');
assert.equal(gistId(' https://gist.github.com/someone/0123456789abcdef0123456789abcdef '), '0123456789abcdef0123456789abcdef');
assert.equal(gistId('0123456789abcdef0123456789abcdef'), '0123456789abcdef0123456789abcdef');
pass('gist id');

// ----- saving a record at a time
save('both'); flush();
const whole = localStorage.getItem('rc3c'); assert.match(whole, /^\{"#":/);
assert.equal(JSON.parse(localStorage.getItem('rc3')).meta.evidence?.cards, undefined, 'the evidence rows of each card live under rc3v');
assert.ok(localStorage.getItem('rc3v'));
srs.applySrs(c3.id, 1); flush();
assert.equal(localStorage.getItem('rc3c'), whole, 'one answer does not rewrite every schedule'); assert.ok(JSON.parse(localStorage.getItem('rc3cj')).r[c3.id]);
const again = await import('../../js/store.js?run=2'); await again.restoreNewer();
assert.deepEqual(again.ST.cards[c3.id], ST.cards[c3.id], 'the journal is read back on top of the whole copy');
assert.deepEqual(Object.keys(again.ST.cards).sort(), Object.keys(ST.cards).sort());
assert.deepEqual(again.META.evidence.cards, META.evidence.cards, 'and the evidence rows from rc3v');
pass('journal');

// Only changed IDs are serialized after a whole write. A change to one
// record must not skip a second answer, a batch edit or a deletion.
track(c1,'write',false);
const prior = META.evidence.cards[c1.id].write;
prior[2] = DAY0;
save('both'); flush();
const baseCopies = ['rc3c','rc3v','rc3a','rc3d'].map(k => localStorage.getItem(k));
const undo = track(c1,'write',true);
track(c2,'listen',true,{aided:true});
srs.patchCard(c1.id,{no:'Keep me'});
srs.applySrs(c2.id,3);
flush();
assert.ok(store.verifyProgress());
assert.deepEqual(baseCopies,['rc3c','rc3v','rc3a','rc3d'].map(k => localStorage.getItem(k)));
for (const k of ['cards','attempts','delayed']) assert.equal(JSON.parse(localStorage.getItem('rc3')).meta.evidence[k],undefined);
assert.deepEqual(JSON.parse(localStorage.getItem('rc3dj')).r[c1.id].write.slice(0,2),[1,1]);
assert.equal(JSON.parse(localStorage.getItem('rc3aj')).r[c2.id].listen[3],1);
const reboot = await import('../../js/store.js?run=answers');
await reboot.restoreNewer();
assert.deepEqual(reboot.META.evidence,JSON.parse(JSON.stringify(META.evidence)));
assert.equal(reboot.ST.cards[c1.id].no,'Keep me');
undoTrack(undo);
flush();
assert.ok(store.verifyProgress());
assert.equal(META.evidence.delayed?.[c1.id]?.write,undefined);
assert.equal(JSON.parse(localStorage.getItem('rc3dj')).r[c1.id],0);
srs.applySrs(c1.id,2);
srs.markKnown([c2.id,c3.id],false);
track(c1,'write',true);
save('both');
track(c2,'listen',true,{retry:true});
flush();
assert.ok(store.verifyProgress());
const beforeReset = structuredClone(META.evidence);
delete META.evidence;
save('both'); flush();
const empty = await import('../../js/store.js?run=emptyEvidence');
await empty.restoreNewer();
assert.equal(empty.META.evidence,undefined,'an empty replacement never revives deleted evidence');
META.evidence = beforeReset;
save('both'); flush();
assert.ok(store.verifyProgress());
pass('skill journals and undo');

// ----- the storage limit: a refused write keeps the change, puts the whole state in IndexedDB, and the next start takes it
const setItem = localStorage.setItem; let refused = 0;
localStorage.setItem = (k, v) => { if (/^rc3/.test(k) && v.length > 40) { refused++; throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' }); } return setItem(k, v); };
track(c2,'listen',false);
for (let i = 0; i < 3; i++) srs.applySrs(c2.id, 3);
const wanted = JSON.stringify(ST.cards[c2.id]); META.xp = 777; save('both'); flush();
assert.ok(refused > 0 && storageFailing(), 'the refusal is noticed');
await new Promise(r => setTimeout(r, 30));
assert.equal(JSON.parse(IDB.get('state')).cards[c2.id].r, ST.cards[c2.id].r, 'the second copy holds the answers at once');
localStorage.setItem = setItem;
const third = await import('../../js/store.js?run=3'); const r3 = await third.restoreNewer();
assert.equal(r3.how, 'newer'); assert.equal(JSON.stringify(third.ST.cards[c2.id]), wanted); assert.equal(third.META.xp, 777);
assert.deepEqual(third.META.evidence, JSON.parse(JSON.stringify(META.evidence)));
pass('storage limit');

// ----- damaged or newer saved data is never written over before a good copy is looked for
localStorage.setItem('rc3', '{"v":3,"set":{'); IDB.delete('state');
const fourth = await import('../../js/store.js?run=4'); assert.equal(fourth.storageIssue(), 'damaged');
const r4 = await fourth.restoreNewer(); assert.equal(r4.issue, 'damaged'); assert.ok([...IDB.keys()].some(k => k.startsWith('bad:')), 'the unreadable text is kept aside');
localStorage.setItem('rc3', JSON.stringify({ v: 4, set: {}, meta: {} })); const keep = localStorage.getItem('rc3');
const fifth = await import('../../js/store.js?run=5'); assert.equal(fifth.storageIssue(), 'newer');
await fifth.restoreNewer(); fifth.save('both'); fifth.flush(); assert.equal(localStorage.getItem('rc3'), keep, 'what a newer version saved is left alone');
pass('damaged and newer');

console.log('platform: all ' + ok + ' groups passed (backup checks, field merge, merge, reset, undo, replace, confirm, journal, storage limit, damaged and newer data)');
process.exit(0);
