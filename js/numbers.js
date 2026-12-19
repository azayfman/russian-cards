// Numbers in Russian words, and the questions and answer checks of the Numbers trainer (js/drills.js).
// Nothing here touches the page, so tools/test/trainers.test.mjs runs it under Node.
const U = ['ноль', 'оди́н', 'два', 'три', 'четы́ре', 'пять', 'шесть', 'семь', 'во́семь', 'де́вять', 'де́сять', 'оди́ннадцать', 'двена́дцать', 'трина́дцать', 'четы́рнадцать', 'пятна́дцать', 'шестна́дцать', 'семна́дцать', 'восемна́дцать', 'девятна́дцать'];
const TENS = ['', '', 'два́дцать', 'три́дцать', 'со́рок', 'пятьдеся́т', 'шестьдеся́т', 'се́мьдесят', 'во́семьдесят', 'девяно́сто'], HUN = ['', 'сто', 'две́сти', 'три́ста', 'четы́реста', 'пятьсо́т', 'шестьсо́т', 'семьсо́т', 'восемьсо́т', 'девятьсо́т'];
function under1000(n, fem) { const out = []; if (n >= 100) { out.push(HUN[Math.floor(n / 100)]); n %= 100; } if (n >= 20) { out.push(TENS[Math.floor(n / 10)]); n %= 10; } if (n > 0) out.push(fem && n === 1 ? 'одна́' : fem && n === 2 ? 'две' : U[n]); return out; }
export const form = (n, one, few, many) => { const a = n % 100, b = n % 10; return a >= 11 && a <= 14 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many; };
export function ruNumber(n, fem) {
  if (n === 0) return U[0]; const out = [];
  // one thousand and one million are said without the numeral: тысяча двести
  if (n >= 1e6) { const m = Math.floor(n / 1e6); out.push(...(m === 1 ? [] : under1000(m)), form(m, 'миллио́н', 'миллио́на', 'миллио́нов')); n %= 1e6; }
  if (n >= 1000) { const t = Math.floor(n / 1000); out.push(...(t === 1 ? [] : under1000(t, true)), form(t, 'ты́сяча', 'ты́сячи', 'ты́сяч')); n %= 1000; }
  out.push(...under1000(n, fem)); return out.join(' ');
}
// Ordinals, as dates, clock times and years need them: c 0 the neuter nominative (пя́тое), 1 the genitive (пя́того), 2 the prepositional (пя́том).
const ORD = { 1: 'пе́рв', 2: 'втор*', 4: 'четвёрт', 5: 'пя́т', 6: 'шест*', 7: 'седьм*', 8: 'восьм*', 9: 'девя́т', 10: 'деся́т', 11: 'оди́ннадцат', 12: 'двена́дцат', 13: 'трина́дцат', 14: 'четы́рнадцат', 15: 'пятна́дцат', 16: 'шестна́дцат', 17: 'семна́дцат', 18: 'восемна́дцат', 19: 'девятна́дцат', 20: 'двадца́т', 30: 'тридца́т', 40: 'сороков*', 50: 'пятидеся́т', 60: 'шестидеся́т', 70: 'семидеся́т', 80: 'восьмидеся́т', 90: 'девяно́ст' };
const ordOne = (n, c) => { if (n === 3) return ['тре́тье', 'тре́тьего', 'тре́тьем'][c]; const s = ORD[n]; return s.endsWith('*') ? s.slice(0, -1) + ['о́е', 'о́го', 'о́м'][c] : s + ['ое', 'ого', 'ом'][c]; };
export const ordinal = (n, c) => n < 20 || n % 10 === 0 ? ordOne(n, c) : TENS[Math.floor(n / 10)] + ' ' + ordOne(n % 10, c);      // 1 to 99: only the last word takes the ending
const MONTHS = ['января́', 'февраля́', 'ма́рта', 'апре́ля', 'ма́я', 'ию́ня', 'ию́ля', 'а́вгуста', 'сентября́', 'октября́', 'ноября́', 'декабря́'];
const HOURS = ['', 'час', 'два', 'три', 'четы́ре', 'пять', 'шесть', 'семь', 'во́семь', 'де́вять', 'де́сять', 'оди́ннадцать', 'двена́дцать'];      // «без пяти́ час»
const BEZ = { 5: 'пяти́', 10: 'десяти́', 15: 'че́тверти', 20: 'двадцати́', 25: 'двадцати́ пяти́' };
export const yearWords = y => 'в ' + (y === 2000 ? 'двухты́сячном' : y > 2000 ? 'две ты́сячи ' + ordinal(y - 2000, 2) : 'ты́сяча ' + (y === 1900 ? 'девятисо́том' : 'девятьсо́т ' + ordinal(y - 1900, 2))) + ' году́';
export const group = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');      // 787 878, as Russian prints it
// The genitive, as о́коло, бо́лее, до and the like take it: every word of the number declines (двухсо́т тридцати́ пяти́), ты́сяча and миллио́н as nouns.
const UG = ['ноля́', 'одного́', 'двух', 'трёх', 'четырёх', 'пяти́', 'шести́', 'семи́', 'восьми́', 'девяти́', 'десяти́', 'оди́ннадцати', 'двена́дцати', 'трина́дцати', 'четы́рнадцати', 'пятна́дцати', 'шестна́дцати', 'семна́дцати', 'восемна́дцати', 'девятна́дцати'];
const TENSG = ['', '', 'двадцати́', 'тридцати́', 'сорока́', 'пяти́десяти', 'шести́десяти', 'семи́десяти', 'восьми́десяти', 'девяно́ста'], HUNG = ['', 'ста', 'двухсо́т', 'трёхсо́т', 'четырёхсо́т', 'пятисо́т', 'шестисо́т', 'семисо́т', 'восьмисо́т', 'девятисо́т'];
function gen1000(n, fem) { const out = []; if (n >= 100) { out.push(HUNG[Math.floor(n / 100)]); n %= 100; } if (n >= 20) { out.push(TENSG[Math.floor(n / 10)]); n %= 10; } if (n > 0) out.push(fem && n === 1 ? 'одно́й' : UG[n]); return out; }
const ends1 = n => n % 10 === 1 && n % 100 !== 11;
export function ruGen(n) {
  if (n === 0) return UG[0]; const out = [];
  if (n >= 1e6) { const m = Math.floor(n / 1e6); out.push(...(m === 1 ? [] : gen1000(m)), ends1(m) ? 'миллио́на' : 'миллио́нов'); n %= 1e6; }
  if (n >= 1000) { const t = Math.floor(n / 1000); out.push(...(t === 1 ? [] : gen1000(t, true)), ends1(t) ? 'ты́сячи' : 'ты́сяч'); n %= 1000; }
  out.push(...gen1000(n)); return out.join(' ');
}
// A noun after a number in the genitive: the genitive singular after «одного́», the plural after everything else (о́коло двухсо́т челове́к).
const GEN_NOUNS = [['челове́ка', 'челове́к'], ['рубля́', 'рубле́й'], ['киломе́тра', 'киломе́тров'], ['солда́та', 'солда́т'], ['до́ллара', 'до́лларов'], ['ме́тра', 'ме́тров']];
const GEN_PREP = ['о́коло', 'бо́лее', 'ме́нее', 'до', 'бо́льше', 'ме́ньше', 'от'];
// A telephone number as it is said: 8, the three-digit code, then 3, 2 and 2 digits, each group as one number («ноль пять» for 05).
const phoneGroup = g => g === '0'.repeat(g.length) ? Array(g.length).fill('ноль').join(' ') : (g[0] === '0' ? 'ноль ' : '') + ruNumber(+g);

export const NUM_KINDS = [['hear', 'Hear → digits'], ['read', 'Words → digits'], ['write', 'Digits → words'], ['price', 'Prices'], ['kop', 'Rubles and kopecks'], ['pricew', 'Prices → words'], ['time', 'Clock times'], ['clock', 'Time of day'], ['date', 'Dates'], ['age', 'Ages'], ['year', 'Years'], ['gen', 'Numbers in other cases'], ['phone', 'Phone numbers']];
export const HEAR_KINDS = new Set(['hear', 'price', 'kop', 'time', 'clock', 'date', 'age', 'year', 'gen', 'phone']);
// A number up to max. Each band gets the same share (up to 99, the hundreds, the thousands …), so a higher limit adds big numbers without losing the everyday ones.
export function pickNum(max, R = Math.random) {
  const r = (a, b) => a + Math.floor(R() * (b - a + 1)), small = () => R() < .5 ? r(0, Math.min(20, max)) : r(21, Math.min(99, max));
  if (max <= 20) return r(0, max); if (max <= 100) return R() < .5 ? r(0, 20) : r(21, max);
  const bands = [[0, 99]]; for (let lo = 100; lo <= max; lo *= 10) { if (lo === max) { bands[bands.length - 1][1] = max; break; } bands.push([lo, Math.min(lo * 10 - 1, max)]); }
  const [a, b] = bands[Math.floor(R() * bands.length)]; return a === 0 ? small() : r(a, b);
}
// One question: words (what is said or shown in Russian), ans (the answer as the check expects it), hint (the field's placeholder),
// digits (a number pad will do), show (what a production question shows instead of the words), mod12 (either half of the day is right).
export function numQ(kind, max, R = Math.random) {
  const r = n => Math.floor(R() * n), one = a => a[r(a.length)], pad = n => String(n).padStart(2, '0');
  if (kind === 'time') { const h = r(24), m = one([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, r(60)]); return { words: (h === 1 ? 'час' : ruNumber(h) + ' ' + form(h, 'час', 'часа́', 'часо́в')) + (m ? ' ' + ruNumber(m, true) + ' ' + form(m, 'мину́та', 'мину́ты', 'мину́т') : ' ро́вно'), ans: h + ':' + pad(m), hint: 'h:mm, for example 14:05', digits: true }; }
  if (kind === 'clock') {
    if (R() < .25) { const h = r(24); if (h === 0 || h === 12) return { words: h ? 'по́лдень' : 'по́лночь', ans: h + ':00', hint: 'h:mm, for example 15:00', digits: true };      // the hour with the part of the day: «три часа́ дня» is 15:00
      const h12 = h % 12, part = h < 4 ? 'но́чи' : h < 12 ? 'утра́' : h < 17 ? 'дня' : 'ве́чера'; return { words: (h12 === 1 ? 'час' : ruNumber(h12) + ' ' + form(h12, 'час', 'часа́', 'часо́в')) + ' ' + part, ans: h + ':00', hint: 'h:mm, for example 15:00', digits: true }; }
    const h = 1 + r(12), m = 5 * r(12), next = h % 12 + 1;      // «пять мину́т тре́тьего», «полови́на тре́тьего», «без че́тверти три»
    const words = m === 0 ? 'ро́вно ' + HOURS[h] : m === 30 ? 'полови́на ' + ordOne(next, 1) : m === 15 ? 'че́тверть ' + ordOne(next, 1) : m < 30 ? ruNumber(m, true) + ' ' + form(m, 'мину́та', 'мину́ты', 'мину́т') + ' ' + ordOne(next, 1) : 'без ' + BEZ[60 - m] + ' ' + HOURS[next];
    return { words, ans: h + ':' + pad(m), hint: 'h:mm, for example 2:30', digits: true, mod12: true };
  }
  if (kind === 'date') { const mo = r(12), d = 1 + r([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo]); return { words: ordinal(d, 0) + ' ' + MONTHS[mo], ans: d + '.' + pad(mo + 1), hint: 'day.month, for example 5.05', digits: true }; }
  if (kind === 'age') { const n = R() < .3 ? 1 + r(20) : 2 + r(88); return { words: one(['Мне', 'Ему́', 'Ей']) + ' ' + ruNumber(n) + ' ' + form(n, 'год', 'го́да', 'лет'), ans: String(n), hint: 'the age in digits', digits: true }; }
  if (kind === 'year') { const y = R() < .6 ? 1900 + r(100) : 2000 + r(31); return { words: yearWords(y), ans: String(y), hint: 'the year in digits', digits: true }; }
  if (kind === 'gen') { const n = Math.max(2, pickNum(max, R)), nn = R() < .5 ? one(GEN_NOUNS) : null; return { words: one(GEN_PREP) + ' ' + ruGen(n) + (nn ? ' ' + nn[ends1(n) ? 0 : 1] : ''), ans: String(n), hint: 'the number in digits', digits: true }; }
  if (kind === 'phone') { const d = k => Array.from({ length: k }, () => r(10)).join(''), g = ['8', '9' + d(2), String(1 + r(9)) + d(2), d(2), d(2)]; return { words: g.map(phoneGroup).join(', '), ans: g.join(''), hint: 'the digits, for example 8 916 123-45-67', digits: true }; }
  if (kind === 'kop') { const n = R() < .3 ? 0 : pickNum(Math.min(max, 1000), R), k = 1 + r(99); return { words: (n ? ruNumber(n) + ' ' + form(n, 'рубль', 'рубля́', 'рубле́й') + ' ' : '') + ruNumber(k, true) + ' ' + form(k, 'копе́йка', 'копе́йки', 'копе́ек'), ans: n + ',' + pad(k), hint: 'rubles,kopecks, for example 20,50', digits: true }; }
  if (kind === 'price' || kind === 'pricew') { const n = Math.max(1, pickNum(max, R)), words = ruNumber(n) + ' ' + form(n, 'рубль', 'рубля́', 'рубле́й'); return kind === 'price' ? { words, ans: String(n), hint: 'the amount in digits', digits: true } : { words, ans: words, show: group(n) + ' ₽', hint: 'in Russian words, with рубль', digits: false }; }
  const n = pickNum(max, R); return { words: ruNumber(n), n, ans: kind === 'write' ? ruNumber(n) : String(n), show: kind === 'write' ? group(n) : '', digits: kind !== 'write', hint: kind === 'write' ? 'in Russian words' : 'in digits' };
}
const low = s => String(s).replace(/\u0301/g, '').toLowerCase().replace(/ё/g, 'е');
// Words as typed: stress marks, ё, capitals and punctuation do not count; «одна́ ты́сяча» and «ты́сяча» are both right, but only at the start (два́дцать одна́ ты́сяча keeps its одна́).
export const wordsKey = v => low(v).replace(/[.,!?;:«»"—–-]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^одна\s+(?=тысяч)/, '').replace(/^один\s+(?=миллион)/, '');
// Digits as typed: a space, dot or comma between groups of three is a separator, a ruble sign does not count, nor do leading zeros.
export const digitsKey = v => String(v).trim().replace(/\s*(₽|руб\.?|р\.)$/i, '').replace(/(\d)[\s.,\u00a0\u202f](?=\d{3}(?!\d))/g, '$1').replace(/^0+(?=\d)/, '');
// A clock time typed as 14:05, 14.05, 14,05, 14-05, 14 05 or 1405.
export const timeOf = v => { const m = String(v).trim().match(/^(\d{1,2})\s*[:.,\s-]?\s*(\d{2})$/); return m && +m[1] < 24 && +m[2] < 60 ? [+m[1], +m[2]] : null; };
const dateOf = v => { const m = String(v).trim().match(/^(\d{1,2})\s*[./\s-]\s*(\d{1,2})\.?$/); return m ? [+m[1], +m[2]] : null; };
const kopOf = v => { const m = String(v).trim().replace(/\s*(₽|руб\.?|р\.)/gi, '').replace(/(\d)[\s\u00a0\u202f](?=\d{3}(?!\d))/g, '$1').match(/^(\d*)\s*[.,:\s]\s*(\d{1,2})$/); return m ? [+(m[1] || 0), +m[2]] : null; };
export function numCheck(k, q, val) {
  if (k === 'write' || k === 'pricew') return wordsKey(val) === wordsKey(q.ans);
  if (k === 'time' || k === 'clock') { const t = timeOf(val), a = timeOf(q.ans); return !!t && t[1] === a[1] && (q.mod12 ? t[0] % 12 === a[0] % 12 : t[0] === a[0]); }
  if (k === 'date') { const t = dateOf(val), a = dateOf(q.ans); return !!t && t[0] === a[0] && t[1] === a[1]; }
  if (k === 'kop') { const t = kopOf(val), a = kopOf(q.ans); return !!t && t[0] === a[0] && t[1] === a[1]; }
  if (k === 'phone') { const t = String(val).replace(/\D/g, ''); return t === q.ans || (t[0] === '7' && '8' + t.slice(1) === q.ans); }      // any spaces, dashes or brackets; +7 for the leading 8
  return digitsKey(k === 'price' ? String(val).trim().replace(/[.,]00$/, '') : val) === q.ans;
}
