// Only imported by the module worker. One inference at a time, off the UI thread.
import * as ort from '../vendor/ort/ort.wasm.min.mjs';
import { phoneIds } from './phonetics.js';
import { key, shared, models, cacheURL } from './voice-storage.js';

let model,dict,current;
async function load(voice) {
  const cache=await caches.open(key);
  async function file(entry) {
    const res=await cache.match(cacheURL(entry));
    if (!res) throw Error('Missing voice file');
    return res;
  }
  if (!dict) {
    const packed=await file(shared.find(([path])=>path.endsWith('.bin')));
    dict=await new Response(packed.body.pipeThrough(new DecompressionStream('gzip'))).json();
    ort.env.wasm.numThreads=1;
    ort.env.wasm.proxy=false;
    ort.env.wasm.wasmPaths=new URL('../vendor/ort/',import.meta.url).href;
    ort.env.wasm.wasmBinary=await (await file(shared.find(([path])=>path.endsWith('.wasm')))).arrayBuffer();
  }
  // Reuse the runtime, but keep only one speaker in memory on phones.
  if (model) { await model.release(); model=null; }
  const weights=new Uint8Array(await (await file(models[voice])).arrayBuffer());
  model=await ort.InferenceSession.create(weights,{executionProviders:['wasm'],enableCpuMemArena:false,enableMemPattern:false});
  ort.env.wasm.wasmBinary=undefined;
  current=voice;
}
async function generate(text,rate) {
  const ids=phoneIds(text,dict);
  const out=await model.run({
    input:new ort.Tensor('int64',BigInt64Array.from(ids,BigInt),[1,ids.length]),
    input_lengths:new ort.Tensor('int64',BigInt64Array.of(BigInt(ids.length)),[1]),
    scales:new ort.Tensor('float32',Float32Array.of(.46,1/rate,.29),[3])
  });
  const samples=out.output.data;
  let max=0,sum=0;
  for (const x of samples) { max=Math.max(max,Math.abs(x)); sum+=x*x; }
  if (!Number.isFinite(sum) || !max || samples.length<500) throw Error('Empty audio');
  const gain=Math.min(.84/max,.125/Math.sqrt(sum/samples.length));
  const data=new Float32Array(samples.length);
  for (let i=0;i<data.length;i++) data[i]=samples[i]*gain*Math.min(i/110,(data.length-1-i)/110,1);
  out.output.dispose();
  return data;
}
if (typeof self!=='undefined' && !self.document) self.onmessage=async ({data:{id,text,rate,voice}})=>{
  try {
    if (!model || current!==voice) await load(voice);
    const data=await generate(text,rate);
    self.postMessage({id,data},[data.buffer]);
  } catch (e) { self.postMessage({id,error:String(e.message).slice(0,250)}); }
};
