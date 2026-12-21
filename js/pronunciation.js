// Speech spellings only. Never change displayed Russian, learner input or answers.
export const splitReading = t => {
  const out = [], ws = String(t).trim().split(/\s+/);
  let cur = '';
  ws.forEach((w,i)=>{
    cur += (cur ? ' ' : '') + w;
    const nx = /^[—–-]$/.test(ws[i+1]) ? ws[i+2] : ws[i+1];
    if (/[.!?…]["»”)]*$/.test(w) && (nx == null || /^["«“(—–-]*[А-ЯЁA-Z0-9]/.test(nx))) {
      out.push(cur); cur = '';
    }
  });
  if (cur) out.push(cur);
  return out;
};

const names = {
  СССР:'эс эс эс э́р', США:'сэ шэ а́', НАТО:'на́то', ООН:'о о э́н', РФ:'эр э́ф', ЕС:'е э́с', ВОЗ:'воз',
  ОРВИ:'о эр вэ и́', ОДКБ:'о дэ ка бэ́', МИД:'мид', МЧС:'эм чэ э́с', ПВО:'пэ вэ о́', ЧС:'чэ э́с',
  ВВС:'вэ вэ э́с', ЦБ:'цэ бэ́', ФСБ:'эф эс бэ́', ДНК:'дэ эн ка́', ПДД:'пэ дэ дэ́', ДТП:'дэ тэ пэ́',
  ПМЖ:'пэ эм жэ́', СМС:'эс эм э́с', ВДВ:'вэ дэ вэ́', ЧП:'чэ пэ́', УК:'у ка́', ВВП:'вэ вэ пэ́',
  СМИ:'сми', СНГ:'эс эн гэ́', ВТО:'вэ тэ о́', АЭС:'а э э́с', МВФ:'эм вэ э́ф', БПЛА:'бэ пэ эл а́'
};
const simple = s => s.replace(/\u0301/g,'').toLowerCase();
function contextual(text) {
  return text.replace(/[а-яё́]+/giu,(w,i)=>{
    if (names[w]) return names[w];
    if (w.includes('\u0301') || !/^(замок|замка|замке|замки|плачу|мука|стоит|уже|все|еще|идет|дает|живет|ребенок|самолет|рублей|сегодня|сейчас|пришел|ушел|нашел|время|вперед|ее)$/iu.test(w)) return w;
    const low = w.toLowerCase();
    const before=simple(text.slice(Math.max(0,i-64),i)), after=simple(text.slice(i+w.length,i+w.length+55));
    let spoken = {еще:'ещё', идет:'идёт', дает:'даёт', живет:'живёт', ребенок:'ребёнок', самолет:'самолёт',
      рублей:'рубле́й', сейчас:'сейча́с', пришел:'пришёл', ушел:'ушёл', нашел:'нашёл',
      время:'вре́мя', вперед:'вперёд', ее:'её'}[low];
    if (low==='все' && (/^\s+(?:равно|ещ[её]|время|это|получилось|прошло|хорошо|плохо|будет|изменилось|закончилось)(?![а-яё])/u.test(after) ||
        /(?:это|за|про|решил|сделал|знаю|понял)\s+$/u.test(before) && /^[.?!,]/.test(after))) spoken='всё';
    const ctx=before.split(/[.!?]/).pop()+' '+after.split(/[.!?]/)[0];
    if (low==='плачу') {
      if (/деньг|рубл|сч[её]т|картой|наличн| за |оплат/.test(ctx)) spoken='плачу́';
      else if (/груст|сл[её]з|гор[яе]|счастья|боли/.test(ctx)) spoken='пла́чу';
    }
    if (low==='мука') {
      if (/пшенич|ржан|пирог|тест[оа]|хлеб|блин|печь/.test(ctx)) spoken='мука́';
      else if (/страдан|сплошная|такая/.test(ctx)) spoken='му́ка';
    }
    if (low==='стоит') {
      if (/сколько|рубл|доллар|дорого|д[её]шево|ли |цена|этого/.test(ctx)) spoken='сто́ит';
      else if (/на столе|на углу|перед|рядом|у окна|на улице|около|у двери/.test(ctx)) spoken='стои́т';
    }
    if (low==='уже' && /стал[аи]? |был[аи]? |гораздо |намного $/.test(before) && /чем|дорог|мост/.test(ctx)) spoken='у́же';
    if (['замок','замка','замке','замки'].includes(low)) {
      if (/ключ|двер|навесн|кодовый|запер|сломал|чемодан|запир|отпер|взлом|защёлк|отмыч/.test(ctx)) spoken=({замок:'замо́к',замка:'замка́',замке:'замке́',замки:'замки́'})[low];
      else if (/древн|средневеков|старинн|рыцар|корол|башн|крепост|холм|на горе|дворец|постро|принцесс|княз/.test(ctx)) spoken=({замок:'за́мок',замка:'за́мка',замке:'за́мке',замки:'за́мки'})[low];
    }
    return !spoken ? w : w[0]===low[0] ? spoken : spoken[0].toUpperCase()+spoken.slice(1);
  });
}

export function prepareRussian(text, neural=false) {
  const clean = String(text).normalize('NFC').replace(/\s+/g,' ').trim()
    .replace(/^\s*[—–]\s*/,'').replace(/\s+[—–]\s+/g,', ').replace(/[,;:]\s*,/g,',')
    .replace(/[()[\]]/g,', ').replace(/\s+([,.!?;:])/g,'$1').replace(/,\s*([.!?])/g,'$1')
    .replace(/^[, ]+|[, ]+$/g,'');
  let result=contextual(expandNumbers(clean));
  if (neural) {
    result=result.replace(/([Сс])егодня(?![а-яё́])/gu,'$1его́дня');
    // eSpeak treats explicitly accented genitive endings as literal г.
    result=result.replace(/[а-яё́]+[ое]́?го́?(?![а-яё́])/giu,word=>
      /^(?:(?:не|слишком)?много|(?:не)?дорого|(?:не)?строго|итого|убого|полого|лого|лего|ого)$/.test(simple(word))
        ? word : word.replace(/г(о́?)$/i,'в$1'));
  }
  return result.replace(/\s+/g,' ').trim();
}

// Common textbook and news figures. Keep digit strings (phone numbers,
// routes with leading zero, IDs) distinct from quantities and dates.
const list=s=>s.split(' ');
const units=list('ноль оди́н два три четы́ре пять шесть семь во́семь де́вять де́сять оди́ннадцать двена́дцать трина́дцать четы́рнадцать пятна́дцать шестна́дцать семна́дцать восемна́дцать девятна́дцать');
const tens=list('_ _ два́дцать три́дцать со́рок пятьдеся́т шестьдеся́т се́мьдесят во́семьдесят девяно́сто');
const hundreds=list('_ сто две́сти три́ста четы́реста пятьсо́т шестьсо́т семьсо́т восемьсо́т девятьсо́т');
const gen=list('нуля́ одного́ двух трёх четырёх пяти́ шести́ семи́ восьми́ девяти́ десяти́ оди́ннадцати двена́дцати трина́дцати четы́рнадцати пятна́дцати шестна́дцати семна́дцати восемна́дцати девятна́дцати два́дцати');
const ordinal=list('_ пе́рв втор тре́ть четвёрт пя́т шесто́ седьмо́ восьмо́ девя́т деся́т оди́ннадцат двена́дцат трина́дцат четы́рнадцат пятна́дцат шестна́дцат семна́дцат восемна́дцат девятна́дцат двадца́т');
const form=(n,one,few,many)=>n%100>=11 && n%100<=14 ? many : n%10===1 ? one : [2,3,4].includes(n%10) ? few : many;
function count(n,female=false) {
  if (n<20) return female && n===1 ? 'одна́' : female && n===2 ? 'две' : units[n];
  const scale = n<100 ? 10 : n<1000 ? 100 : n<1e6 ? 1000 : n<1e9 ? 1e6 : 1e9;
  const big=Math.floor(n/scale), rest=n%scale;
  const first=scale===10 ? tens[big] : scale===100 ? hundreds[big] :
    scale===1000 ? (big===1 ? '' : count(big,true)+' ')+form(big,'ты́сяча','ты́сячи','ты́сяч') :
    count(big)+' '+(scale===1e6 ? form(big,'миллио́н','миллио́на','миллио́нов') : form(big,'миллиа́рд','миллиа́рда','миллиа́рдов'));
  return first+(rest ? ' '+count(rest,female) : '');
}
function genitive(n) {
  return gen[n] || (n<30 ? 'два́дцати '+gen[n-20] : n===30 ? 'три́дцати' : count(n));
}
function order(n,ending) {
  const last=n%100>20 ? n%10 || n%100 : n%100;
  if (last===3) return (n>3?count(n-3)+' ':'')+'тре́ть'+({его:'его',ом:'ем',ое:'е',ая:'я',ый:'ий'})[ending];
  if (n===2000) return 'двухты́сячн'+ending;
  const stem=ordinal[last] || {30:'тридца́т',40:'сороково́',50:'пятидеся́т',60:'шестидеся́т',70:'семидеся́т',80:'восьмидеся́т',90:'девяно́ст'}[last];
  if (!stem) return count(n);
  const end=ending==='его' ? 'ого' : ending;
  const stressed=[2,6,7,8,40].includes(last);
  return (n>last ? count(n-last)+' ' : '')+stem.replace(/о́$/,'')+
    (stressed ? (end==='ый'?'о́й':end[0]+'́'+end.slice(1)) : end);
}
const afterPrep=s=>/(?:^| )(?:с|со|до|от|после|около|из|более|менее|без) $/.test(simple(s));
function expandNumbers(s) {
  if (!/\d/.test(s)) return s;
  const digits=d=>[...d].map(c=>units[c]).join(' ');
  return s.replace(/(\d) (?=\d{3}(?!\d))/g,'$1')
    .replace(/№\s*/g,'но́мер ')
    .replace(/\b\d{2,4}(?:-\d{2,3}){2,}\b/g,d=>d.split('-').map(digits).join(', '))
    .replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g,(_,h,m,i,t)=>{
      if (+m===0 && +h) {
        if (afterPrep(t.slice(0,i))) return genitive(+h);
        return +h===1 ? 'час' : count(+h);
      }
      return count(+h)+' '+(m[0]==='0'?'ноль ':'')+count(+m);
    })
    .replace(/\b(\d{1,2})[.\/](\d{1,2})[.\/](\d{4})\b/g,(m,d,k,y)=>{
      const month=list('_ января́ февраля́ ма́рта апре́ля ма́я ию́ня ию́ля а́вгуста сентября́ октября́ ноября́ декабря́')[+k];
      return month && +d>=1 && +d<=31 ? d+' '+month+' '+y+' го́да' : m;
    })
    .replace(/\b(\d{1,4})-(я|й|го|м)(?![а-яё])/giu,(_,d,k)=>order(+d,({я:'ая',й:'ый',го:'его',м:'ом'})[k]))
    .replace(/(\d+)[–—-](?=\d)/g,(_,d,i,t)=>(afterPrep(t.slice(0,i))?'':'от ')+d+' до ')
    .replace(/(\d+)[,.](\d{1,2})(?!\d)/g,(_,a,b)=>count(+a,true)+' '+form(+a,'це́лая','це́лых','це́лых')+' '+count(+b,true)+' '+
      (b.length===1 ? form(+b,'деся́тая','деся́тых','деся́тых') : form(+b,'со́тая','со́тых','со́тых')))
    .replace(/(\d+)\s*%/g,(_,n)=>count(+n)+' '+form(+n,'проце́нт','проце́нта','проце́нтов'))
    .replace(/%/g,' проце́нта')
    .replace(/тыс\./gu,'ты́сячи').replace(/млн\.?/g,'миллио́нов').replace(/млрд\.?/g,'миллиа́рдов')
    .replace(/\d+/g,(d,i,t)=>{
      const n=+d, before=t.slice(0,i), after=simple(t.slice(i+d.length,i+d.length+42));
      if (n>=1 && n<=31 && /^(?: и \d+)? (января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)/.test(after))
        return order(n,/(?:сегодня|завтра|вчера|на|по) $/.test(simple(before)) ? 'ое':'его');
      if (n>=1000 && n<3000 && /^ год(?:а|у|ом)?(?![а-яё])/.test(after))
        return order(n,after.startsWith(' году')?'ом':after.startsWith(' года')?'его':'ый');
      if (d.length>11 || /^0\d/.test(d)) return digits(d);
      if (afterPrep(before) && n<=30) return genitive(n);
      return count(n,/^ (?:тысяч|минут|недел|женщин|машин|книг|стран|школ|команд|секунд)/.test(after));
    });
}
