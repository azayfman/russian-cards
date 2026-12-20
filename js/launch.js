import { launch } from './writer.js';
if (typeof location !== 'undefined' && document.getElementById('v-home')) {
  launch().catch(error => {
    const box = document.querySelector('#v-home .boot');
    if (!box) return;
    window.__rcBoot=2;
    const btn = document.createElement('button');
    btn.className='btn p';
    btn.textContent='Retry opening the app';
    btn.onclick=async()=>{
      if (btn.disabled) return;
      btn.disabled=true;
      btn.textContent='Retrying…';
      // WebKit may reuse a failed modulepreload across a normal reload.
      // Refresh just that URL, then start over with a fresh module graph
      // and writer lock. The active offline worker still owns its version.
      let timer;
      try {
        const controller=new AbortController();
        timer=setTimeout(()=>controller.abort(),5000);
        const res=await fetch(new URL('./main.js',import.meta.url),{cache:'reload',signal:controller.signal});
        if (res.ok) await res.arrayBuffer();
      } catch { /* A fresh navigation may still reach the cached app. */ }
      finally { clearTimeout(timer); location.reload(); }
    };
    box.replaceChildren('Could not load the study app. ',btn);
    console.warn('Launch failed',error);
  });
}
