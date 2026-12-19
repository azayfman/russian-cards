import { launch } from './writer.js';
if (typeof location !== 'undefined' && document.getElementById('v-home')) {
  launch().catch(error => {
    const box = document.querySelector('#v-home .boot');
    if (!box) return;
    window.__rcBoot=2;
    const btn = document.createElement('button');
    btn.className='btn p';
    btn.textContent='Retry opening the app';
    btn.onclick=()=>location.reload();
    box.replaceChildren('Could not load the study app. ',btn);
    console.warn('Launch failed',error);
  });
}
