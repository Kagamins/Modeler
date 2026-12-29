// Install button, offline storage and the update notice.
(() => {
  const button = (text, tap) => { const b = document.createElement('button'); b.className = 'go'; b.textContent = text; b.style.cssText = 'background:var(--key);margin-left:8px'; b.addEventListener('click', tap); return b; };
  // The button sits in the Gestures sheet, which opens on the first visit and from the menu.
  let ask = null; const install = button('Install app', async () => { const p = ask; if (!p) return; ask = null; install.remove(); p.prompt(); await p.userChoice; });
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; install.style.margin = '0 0 16px'; document.getElementById('gest').before(install); });
  addEventListener('appinstalled', () => { install.remove(); navigator.storage?.persist?.(); });
  if (matchMedia('(display-mode:standalone)').matches) navigator.storage?.persist?.();

  if (!('serviceWorker' in navigator)) return;
  let asked = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (asked) location.reload(); });
  const offer = w => {
    if (document.getElementById('update')) return;
    const box = document.createElement('div'); box.id = 'update'; box.className = 'float'; box.setAttribute('role', 'status');
    box.style.cssText = 'left:50%;bottom:calc(16px + var(--b));transform:translateX(-50%);z-index:14;display:flex;align-items:center;gap:8px;padding:6px 6px 6px 16px;background:#1b1c1f;white-space:nowrap';
    const later = button('Later', () => box.remove()), now = button('Update', () => { asked = true; now.disabled = true; setTimeout(() => w.postMessage('update'), 1500); });
    for (const b of [later, now]) { b.className = 'tog'; b.style.margin = '0'; } now.classList.add('on');
    box.append('New version ready', later, now); document.body.append(box);
  };
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    const watch = w => { if (!w) return; const see = () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); }; see(); w.addEventListener('statechange', see); };
    watch(reg.waiting); watch(reg.installing); reg.addEventListener('updatefound', () => watch(reg.installing));
    // An installed app can stay open for days, so look again when it comes back to the front.
    document.addEventListener('visibilitychange', () => { if (!document.hidden && navigator.onLine) reg.update().catch(() => {}); });
  }).catch(e => console.warn('Offline use is not available', e));
})();
