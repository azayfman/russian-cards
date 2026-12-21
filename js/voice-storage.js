import { voiceFiles } from './voice-files.js';
import { voiceIds } from './voice-choice.js';

const root=new URL('../',import.meta.url);
export const prefix='rc-voice-'+encodeURIComponent(root.pathname)+'-';
export const shared=voiceFiles.filter(([path])=>!path.endsWith('.onnx'));
export const models=Object.fromEntries(voiceIds.map(id=>[id,voiceFiles.find(([path])=>path==='voice/'+id+'.onnx')]));
// Preserve the original installed Denis files and on/off preference. Give
// additional models their own versioned cache entries, independent of order.
export const key=prefix+[models.denis,...shared].map(f=>f[2].slice(0,12)).join('-');
export const url=([path])=>new URL(path,root).href;
export const cacheURL=file=>url(file)+(shared.includes(file)||file===models.denis?'':'?v='+file[2]);
