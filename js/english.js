// News and quoted English stay in the Russian narrator's voice. Only the
// speech copy is changed. The original is still used for study and display.
export const hasLatin = text=>/\p{Script=Latin}/u.test(text);
const letters='эй би си ди и эф джи эйч ай джей кей эл эм эн оу пи кью ар эс ти ю ви да́блъю экс уай зэд'.split(' ');
const initials=word=>[...word].map(c=>letters[c.charCodeAt(0)-97]).join(' ');
const names={
  // Conventional readings, including brands and common outlet names.
  google:'гу́гл', youtube:'юту́б', tiktok:'тикто́к', instagram:'инстагра́м', whatsapp:'ватса́п',
  facebook:'фе́йсбук', telegram:'телегра́м', twitter:'тви́ттер', spotify:'спо́тифай',
  microsoft:'ма́йкрософт', apple:'э́пл', iphone:'айфо́н', android:'андро́ид', amazon:'а́мазон',
  openai:'о́упен эй ай', chatgpt:'чат джи пи ти', github:'гитха́б', spacex:'спейс экс',
  bloomberg:'блу́мберг', reuters:'ро́йтерс', politico:'поли́тико', axios:'а́ксиос',
  new:'нью', york:'йорк', times:'таймс', post:'поуст', washington:'во́шингтон', wall:'уо́л',
  street:'стрит', journal:'джёрнал', guardian:'га́рдиан', news:'ньюз', world:'уо́рлд',
  global:'гло́убал', voices:'во́йсиз', watch:'уо́тч', rights:'райтс', science:'са́йенс',
  business:'би́знес', insider:'инса́йдер', language:'лэ́нгвидж', english:'и́нглиш',
  united:'юна́йтед', states:'стейтс', international:'интернэ́шнл', hello:'хэло́у',
  nasa:'на́са', nato:'на́то', unesco:'юне́ско', unicef:'юнисе́ф', covid:'ко́вид',
  the:'зэ', of:'ов', and:'энд', to:'ту', for:'фор', you:'ю', a:'э', i:'ай',
  windows:'ви́ндоус', ios:'ай оу эс', macos:'мак оу эс', linux:'ли́нукс', nvidia:'энви́диа',
  tesla:'те́сла', elon:'и́лон', musk:'маск', biden:'ба́йден', donald:'до́нальд', trump:'трамп',
  china:'ча́йна', russia:'ра́ша', europe:'ю́роп', ukraine:'юкре́йн', uk:'ю кей',
  nature:'не́йчер', financial:'файнэ́ншл', university:'юниве́рсити', associated:'эсо́ушиэйтид',
  com:'ком', ru:'ру', org:'орг', pdf:'пи ди эф', www:'даблъю даблъю даблъю'
};
const acronyms=new Set('AI API AP BBC CEO CIA CNN DNA EU FDA FBI FT GDP GPS GPT HBO HTML HTTP HTTPS IBM IMF IT MIT NBC NGO NYT PDF PR TV UK UN US USA USB WHO WSJ WTO'.split(' '));

// Search sorted lines in place. No 124,000-entry JS object on a phone.
function lookup(index,word) {
  let start=0,end=index.length;
  while (start<end) {
    const mid=index.lastIndexOf('\n',Math.floor((start+end)/2)-1)+1;
    const space=index.indexOf(' ',mid), stop=index.indexOf('\n',space);
    if (space<0 || stop<0 || mid<start) break;
    const key=index.slice(mid,space);
    if (key===word) return index.slice(space+1,stop);
    if (key<word) start=stop+1;
    else end=mid;
  }
}

// Unlisted names and newly coined terms still sound like words.
const sounds={
  a:'а',b:'б',c:'к',d:'д',e:'е',f:'ф',g:'г',h:'х',i:'и',j:'дж',k:'к',l:'л',m:'м',
  n:'н',o:'о',p:'п',q:'к',r:'р',s:'с',t:'т',u:'у',v:'в',w:'в',x:'кс',y:'и',z:'з',
  tion:'шн',tch:'ч',sh:'ш',ch:'ч',th:'т',ph:'ф',ck:'к',qu:'кв',ee:'и',oo:'у',ou:'ау',ay:'эй',ai:'эй',ow:'оу',oy:'ой',ea:'и',ng:'нг'
};
function approximate(word) {
  return word.replace(/c(?=[eiy])/g,'s').replace(/tion|tch|sh|ch|th|ph|ck|qu|ee|oo|ou|ay|ai|ow|oy|ea|ng|[a-z]/g,part=>sounds[part]);
}
function pronounce(token,index) {
  const word=token.toLowerCase();
  if (acronyms.has(token)) return initials(word);
  if (Object.hasOwn(names,word)) return names[word];
  if (/^[A-Z]$/.test(token)) return initials(word);
  const spoken=lookup(index,word);
  if (/^[A-Z]{2,6}$/.test(token) && (!spoken || !/[AEIOUY]/.test(token))) return initials(word);
  if (spoken) return spoken;
  const parts=token.split(/(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])|'/);
  if (parts.length>1) return parts.map(part=>pronounce(part,index)).join(' ');
  return approximate(word);
}
export function englishSpeech(text,index='') {
  return text
    .replace(/\bhttps?:\/\/(?:www\.)?|\bwww\.(?=[a-z0-9])/gi,'')
    .replace(/\bA(?=[-–]?\d)/g,'эй ')
    .replace(/([a-zA-Z])(?=\d)|(\d)(?=[a-zA-Z])/g,'$1$2 ')
    .replace(/\b(?:[A-Z]\.){2,}/g,(abbr,i,s)=>initials(abbr.replaceAll('.','').toLowerCase())+(i+abbr.length===s.length?'.':''))
    .replace(/([\p{Script=Latin}])\.(?=\p{Script=Latin})/gu,'$1 то́чка ')
    .replace(/\p{Script=Latin}+(?:['’]\p{Script=Latin}+)*/gu,token=>{
      const bare=token.normalize('NFKD').replace(/\p{M}/gu,'').replace(/’/g,"'")
        .replace(/[øœ]/gi,'o').replace(/æ/gi,'ae').replace(/ł/gi,'l').replace(/ß/g,'ss');
      return bare.replace(/[A-Za-z]+(?:'[A-Za-z]+)*/g,part=>pronounce(part,index));
    });
}

let loading;
export async function mixedSpeech(text) {
  if (!hasLatin(text)) return text;
  if (!globalThis.DecompressionStream) return englishSpeech(text);
  loading ||= (async()=>{
    const response=await fetch('data/english.bin',{signal:globalThis.AbortSignal?.timeout?.(5000)});
    if (!response.ok) throw Error('English dictionary unavailable');
    return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text();
  })().catch(()=>{ loading=null; return ''; });
  return englishSpeech(text,await loading);
}
