// Lee estados de cuenta: saca el texto en el navegador, revisa y detecta repetidos.
// Todo ocurre en este equipo.
const IMP = (() => {
  const carga = src => new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src;  s.onload = ok; s.onerror = () => mal({ code: 'lib' }); document.head.append(s); });

  // Filas de palabras con su posición
  function palabras(items) {
    const filas = [];
    for (const it of items) {
      if (!it.str.trim()) continue;
      const x = it.transform[4], y = it.transform[5], u = (it.width || it.str.length * 5) / it.str.length;
      let f = filas.find(r => Math.abs(r.y - y) < 3); if (!f) filas.push(f = { y, t: [] });
      for (const m of it.str.matchAll(/\S+/g)) f.t.push({ s: m[0], x: x + m.index * u, x2: x + (m.index + m[0].length) * u });
    }
    return filas.sort((a, b) => b.y - a.y).map(f => f.t.sort((a, b) => a.x - b.x));
  }
  function csv(t) {
    const p = t.split('\n').slice(0, 15).join('\n'), sep = [';', '\t', ','].map(c => [c, p.split(c).length]).sort((a, b) => b[1] - a[1])[0][0], out = [[]]; let c = '', q = false;
    for (let i = 0; i < t.length; i++) { const k = t[i]; if (q) { if (k === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += k; } else if (k === '"' && !c) q = true; else if (k === sep) { out[out.length - 1].push(c); c = ''; } else if (k === '\n') { out[out.length - 1].push(c); c = ''; out.push([]); } else if (k !== '\r') c += k; }
    out[out.length - 1].push(c); return out;
  }
  const celdas = fs => fs.map(f => f.map((s, i) => ({ s: String(s ?? '').trim(), x: i * 100, x2: i * 100 + 1 })).filter(w => w.s));
  async function pdf(buf, clave) {
    if (!window.pdfjsLib) await carga('pdf.min.js');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';
    let d;
    try { d = await pdfjsLib.getDocument({ data: buf.slice(0), password: clave || undefined, isEvalSupported: false }).promise; }
    catch (e) { throw { code: e?.name === 'PasswordException' ? (clave ? 'clave_mal' : 'clave') : 'archivo' }; }
    const filas = [];
    for (let i = 1; i <= d.numPages; i++) { const p = await d.getPage(i), t = (await p.getTextContent()).items;  filas.push(...palabras(t)); }
    d.destroy(); return { lineas: filas.map(f => f.map(w => w.s).join(' ')), filas, tabla: false };
  }
  async function texto(file, clave) {
    const buf = await file.arrayBuffer(), n = file.name.toLowerCase(), b = new Uint8Array(buf.slice(0, 5));
    if (String.fromCharCode(...b) === '%PDF-') return pdf(buf, clave);
    if (/\.(csv|txt|tsv)$/.test(n)) { let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { t = new TextDecoder('windows-1252').decode(buf); } return { lineas: t.split(/\r?\n/), filas: celdas(csv(t.replace(/^\ufeff/, ''))), tabla: true }; }
    if (/\.xlsx?$/.test(n)) {
      if (!window.XLSX) await carga('xlsx.min.js');
      try { const w = XLSX.read(buf, { type: 'array' }); const f = w.SheetNames.flatMap(s => XLSX.utils.sheet_to_json(w.Sheets[s], { header: 1, raw: false, dateNF: 'yyyy-mm-dd', blankrows: false, defval: '' })); return { lineas: f.map(r => r.join(' ; ')), filas: celdas(f), tabla: true }; }
      catch (e) { throw { code: /password|encrypt/i.test(e?.message) ? 'xls_clave' : 'archivo' }; }
    }
    throw { code: 'tipo' };
  }

  const clave = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
  const montos = t => new Set([...(t.match(/\d[\d.,]*/g) || []), ...(t.match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{1,3}(?:\.\d{3})+,\d{1,2}|\d+[.,]\d{1,2}|\d+/g) || [])].map(x => Math.round(L.num(x.replace(/[.,]+$/, '')) * 100)));
  const TIPOS = ['gasto', 'ingreso', 'pago_tarjeta', 'traspaso', 'devolucion', 'prestamo', 'desembolso'];
  // Valida la respuesta; "visto" dice si el monto de verdad está en el archivo
  function limpia(r, src, { cats, hoy, corte }) {
    const ms = montos(src), out = [];
    for (const x of Array.isArray(r?.movs) ? r.movs : []) {
      const m = Math.abs(typeof x?.m === 'number' ? x.m : L.num(x?.m)); let f = String(x?.f || '');
      if (!isFinite(m) || m < .005 || !/^\d{4}-\d\d-\d\d$/.test(f) || L.iso(L.toD(f)) !== f || f > L.addD(hoy, 1) || f < '2000') continue;
      const t = TIPOS.includes(x.t) ? x.t : 'gasto', cu = /^(\d{1,2})\s*\/\s*(\d{1,2})$/.exec(x.cu || ''), o = String(x.o || x.n || '').slice(0, 120);
      let n = (String(x.n || '').trim() || o || 'Movimiento').slice(0, 60);
      if (cu && +cu[2] > 1) { n = `${n.slice(0, 44)} (cuota ${+cu[1]}/${+cu[2]})`; if (+cu[1] > 1 && corte && corte > f) f = corte; }
      out.push({ f, o, n, m: L.r2(m), c: x.c === 'USD' ? 'USD' : 'PEN', t, cat: t === 'prestamo' || t === 'desembolso' ? 'deudas' : cats[x.cat] ? x.cat : 'otros', h: t === 'gasto' && x.h === true, cu: !!cu, cuN: cu && +cu[2] > 1 ? [+cu[1], +cu[2]] : null, tea: x.tea || 0, visto: ms.has(Math.round(m * 100)) });
    }
    return out;
  }
  // Uno a uno: dos cafés iguales el mismo día no se confunden con uno ya guardado
  function repetidos(filas, guardados, dias = 3) {
    const libres = guardados.slice();
    for (const r of [...filas].sort((a, b) => a.f < b.f ? -1 : 1)) {
      const k = r.t === 'ingreso' ? 'i' : 'g';
      let mejor = -1, d = dias + 1;
      libres.forEach((g, i) => { if (g.k !== k || g.c !== r.c || Math.abs(g.m - r.m) > .005) return; const x = Math.abs(L.days(g.f, r.f)); if (x < d) { d = x; mejor = i; } });
      r.rep = mejor > -1; if (r.rep) libres.splice(mejor, 1);
    }
    return filas;
  }
  return { texto, limpia, repetidos, clave };
})();
if (typeof module !== 'undefined') module.exports = IMP;
