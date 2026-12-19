// Class-test policy. Maintain one question per word. The written fallback
// removes the listening section, never converts a technical failure to a miss.
export function audioPaper(cards,kinds,recorded,mode) {
  const pool = cards.map((card,i)=>({card,kind:kinds[i]}));
  const listening = kinds.filter(k=>k==='listen').length;
  if (mode==='full' || !listening) return pool;
  if (mode==='written') {
    const written = pool.filter(p=>p.kind!=='listen');
    return written.length ? written : pool.map(p=>({...p,kind:'ruen'}));
  }
  // Preserve the paper's length where possible. Swap a recorded written
  // card for an unrecorded prompt, keeping its original written direction.
  const spare = pool.filter(p=>p.kind!=='listen' && p.card.t==='v' && recorded(p.card));
  for (const p of pool) {
    if (p.kind!=='listen' || recorded(p.card)) continue;
    const replacement = spare.shift();
    if (!replacement) { p.exclude=true; continue; }
    [p.card,replacement.card] = [replacement.card,p.card];
  }
  return pool.filter(p=>!p.exclude);
}

export function testOutcome(s) {
  const answered = s.right+s.wrong;
  const status = !s.total ? 'unavailable' : s.expired ? 'expired'
    : answered === s.total && !s.preflight ? 'submitted' : 'abandoned';
  return { status, answered, total:s.total, planned:s.originalTotal ?? s.total,
    scored:status==='submitted' || status==='expired', listening:s.tk?.filter(k=>k==='listen').length || 0 };
}
