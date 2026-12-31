// Guarda todo en este equipo (IndexedDB). No hay ningún servidor.
const LOCAL = (() => {
  let bd, oye, docs = {};
  const abre = () => bd ||= new Promise((ok, mal) => { const r = indexedDB.open('hormiguita', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  const tx = async fn => { const d = await abre(); return new Promise((ok, mal) => { const t = d.transaction('docs', 'readwrite'); fn(t.objectStore('docs')); t.oncomplete = ok; t.onerror = t.onabort = () => mal({ code: t.error?.name === 'QuotaExceededError' ? 'quota_exceeded' : 'guardar' }); }); };
  const lee = async () => { const d = await abre(); return new Promise((ok, mal) => { const o = {}, r = d.transaction('docs').objectStore('docs').openCursor(); r.onsuccess = () => { const c = r.result; if (c) { o[c.key] = c.value; c.continue(); } else ok(o); }; r.onerror = () => mal(r.error); }); };
  const mezcla = (a, b) => { const o = { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && o[k] && typeof o[k] === 'object' ? mezcla(o[k], b[k]) : b[k]; return o; };
  const avisa = () => oye?.({ docs: Object.entries(docs).map(([id, v]) => ({ id, data: () => v })), metadata: { fromCache: false } });
  const canal = 'BroadcastChannel' in self ? new BroadcastChannel('hormiguita') : null;
  if (canal) canal.onmessage = async () => { docs = await lee(); avisa(); };
  // Se lee y escribe en la misma transacción, para no pisar cambios de otra ventana
  const pon = (id, fn) => tx(s => { const r = s.get(id); r.onsuccess = () => { docs = { ...docs, [id]: fn(r.result) }; s.put(docs[id], id); }; }).then(() => { avisa(); canal?.postMessage(1); });
  const col = {
    doc: id => ({ set: v => pon(id, () => v), update: v => pon(id, a => mezcla(a || {}, v)), delete: () => tx(s => s.delete(id)).then(() => { docs = { ...docs }; delete docs[id]; avisa(); canal?.postMessage(1); }) }),
    onSnapshot(ok, mal) { oye = ok; lee().then(d => { docs = d; avisa(); }).catch(mal); }
  };
  const reemplaza = todo => tx(s => { s.clear(); for (const id in todo) s.put(todo[id], id); }).then(() => { docs = todo; avisa(); canal?.postMessage(1); });

  async function descarga({ filename, data }) {
    const f = new File([data], filename, { type: /csv$/.test(filename) ? 'text/csv' : /ics$/.test(filename) ? 'text/calendar' : 'application/octet-stream' });
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') throw { code: 'declined' }; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  // Copia cifrada: AES-256-GCM, con la clave derivada por PBKDF2
  const b64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); }, de = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const llave = async (k, sal, n) => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: n }, await crypto.subtle.importKey('raw', new TextEncoder().encode(k.normalize('NFC')), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  async function cifra(todo, k) {
    const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), n = 600000;
    return JSON.stringify({ app: 'hormiguita', v: 1, n, sal: b64(sal), iv: b64(iv), datos: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await llave(k, sal, n), new TextEncoder().encode(JSON.stringify(todo)))) });
  }
  async function descifra(txt, k) {
    let c; try { c = JSON.parse(txt); } catch { throw { code: 'copia' }; }
    if (c?.app !== 'hormiguita' || c.v !== 1 || !(c.n >= 1e5 && c.n <= 5e6)) throw { code: 'copia' };
    let o; try { o = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: de(c.iv) }, await llave(k, de(c.sal), c.n), de(c.datos)))); } catch { throw { code: 'copia_clave' }; }
    for (const id in o) if (!/^(cfg|[a-z]-[\w-]+)$/.test(id) || typeof o[id] !== 'object' || !o[id] || Object.keys(o[id].items || {}).some(i => !/^\w+$/.test(i))) throw { code: 'copia' };
    return o;
  }
  return { col, reemplaza, descarga, cifra, descifra };
})();
