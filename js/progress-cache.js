// Small independent stores (Texts, Translation and unfinished practice).
// A failed write must survive a reload even if the previous value is valid.
// Replay it only over that exact value. A later restore or a different tab
// may already have changed it. Normal writes never duplicate a full history.
import { idbDel, idbGet, idbSet } from './store.js';
import { ownsWriter } from './writer.js';

export function progressSlot(key) {
  const repair = 'pending:' + key;
  let pending, revision = 0, failed = false;
  const disk = () => { try { return localStorage.getItem(key); } catch { return undefined; } };
  const read = () => failed ? pending : disk();
  const store = value => {
    if (!ownsWriter()) return false;
    revision++;
    const before = disk();
    try {
      if (before !== value) {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
      if (disk() !== value) throw Error('Save failed');
      if (failed) idbDel(repair);
      failed = false;
      pending = undefined;
      return true;
    } catch {
      failed = true;
      pending = value;
      idbSet(repair, { before, value });
      window.dispatchEvent(new CustomEvent('rc-storage-full'));
      return false;
    }
  };
  const ready = idbGet(repair).then(row => {
    if (!row || !ownsWriter()) return false;
    if (revision) {
      if (!failed) idbDel(repair);
      return false;
    }
    const before = disk();
    if (before === undefined) return false;
    if ((row.value !== null && typeof row.value !== 'string') || row.before !== before) {
      idbDel(repair);
      return false;
    }
    failed = true;
    store(row.value);
    return true;
  });
  return { ready, store, read, disk, failed: () => failed };
}

// Compare the saved, sanitized state with the current state. Older files can
// omit empty fields. Treat an unavailable or unreadable store as unverified.
export function checkSlot(slot, state, empty, sanitize) {
  if (slot.failed() || !ownsWriter()) return false;
  try {
    const raw = slot.disk();
    if (raw === JSON.stringify(state)) return true;
    const saved = raw === null ? empty() : JSON.parse(raw);
    return saved?.v === 1 && JSON.stringify(state) === JSON.stringify(sanitize(saved));
  } catch { return false; }
}
