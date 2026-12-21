// These are the Russian Piper speakers offered for offline playback.
export const speakers={
  denis:{name:'Denis',gender:'m'},
  dmitri:{name:'Dmitri',gender:'m'},
  irina:{name:'Irina',gender:'f'},
  natasha:{name:'Natasha',gender:'f'},
  ruslan:{name:'Ruslan',gender:'m'}
};
export const voiceIds=Object.keys(speakers);

const plain=text=>String(text).normalize('NFC').toLowerCase().replace(/\u0301/g,'').trim().replace(/\s+/g,' ');
// Only use subject pronouns. Его, её, etc. may refer to someone else.
// An explicit first-person form takes priority over a reported subject.
export function speakerCue(text) {
  const line=plain(text);
  const first=new Set(), subjects=new Set();
  for (const word of line.match(/[\p{L}\p{M}]+/gu)||[]) {
    if (word==='она') subjects.add('f');
    if (word==='он') subjects.add('m');
  }
  const forms=/(?:^|[^\p{L}])я (?:(?:не|уже|ещё|еще|тоже|только|вчера|сегодня|очень|бы) )*([а-яё]+)/gu;
  for (const [,word] of line.matchAll(forms)) {
    if (/^(?:готова|рада|должна|согласна|уверена|одна|сама|счастлива|больна|занята|права|могла|[а-яё]*(?:[аеиоуыя]ла|шла|несла|везла)(?:сь)?)$/.test(word)) first.add('f');
    if (/^(?:готов|рад|должен|согласен|уверен|один|сам|счастлив|болен|занят|прав|мог|[а-яё]*(?:[аеиоуыя]л|ш[её]л)(?:ся)?)$/.test(word)) first.add('m');
  }
  const cues=first.size ? first : subjects;
  return cues.size===1 ? [...cues][0] : null;
}

// News IDs are stable hexadecimal digests of the publisher URL. Use one
// narrator for the whole story, even after a restart or a jump to a quote.
export function articleVoice(id,enabled) {
  if (!enabled.length) return;
  return enabled[parseInt(id.slice(0,8),16)%enabled.length];
}

// Keep the same speaker for normal, slow and repeated plays. This small
// session-only history never writes pasted text to storage.
const recent=new Map();
export function chooseVoice(text,enabled,random=Math.random) {
  if (enabled.length<2) return enabled[0];
  const key=enabled.join(',')+'|'+plain(text);
  if (recent.has(key)) return recent.get(key);
  const gender=speakerCue(text);
  const matches=enabled.filter(id=>speakers[id].gender===gender);
  const pool=matches.length ? matches : enabled;
  const id=pool[Math.floor(random()*pool.length)];
  if (recent.size>=128) recent.delete(recent.keys().next().value);
  recent.set(key,id);
  return id;
}
