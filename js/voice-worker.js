// Only imported by the module worker. One inference at a time, off the UI thread.
import * as ort from '../vendor/ort/ort.wasm.min.mjs';
import { phoneIds } from './phonetics.js';
import { voiceFiles } from './voice-files.js';

let model,dict;
async function load(cacheName) {
  const cache=await caches.open(cacheName);
  async function file(suffix) {
    const entry=voiceFiles.find(([path])=>path.endsWith(suffix));
    const res=await cache.match(new URL('../'+entry[0],import.meta.url));
    if (!res) throw Error('Missing voice file');
    return res;
  }
  const packed=await file('.bin');
  dict=await new Response(packed.body.pipeThrough(new DecompressionStream('gzip'))).json();
  ort.env.wasm.numThreads=1;
  ort.env.wasm.proxy=false;
  ort.env.wasm.wasmPaths=new URL('../vendor/ort/',import.meta.url).href;
  ort.env.wasm.wasmBinary=await (await file('.wasm')).arrayBuffer();
  const weights=new Uint8Array(await (await file('.onnx')).arrayBuffer());
  model=await ort.InferenceSession.create(weights,{executionProviders:['wasm'],enableCpuMemArena:false,enableMemPattern:false});
  ort.env.wasm.wasmBinary=undefined;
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
if (typeof self!=='undefined' && !self.document) self.onmessage=async ({data:{id,text,rate,cache}})=>{
  try {
    if (!model) await load(cache);
    const data=await generate(text,rate);
    self.postMessage({id,data},[data.buffer]);
  } catch (e) { self.postMessage({id,error:String(e.message).slice(0,250)}); }
};
