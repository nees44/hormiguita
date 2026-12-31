{
const VERSION = 7; // igual que el número de sw.js
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoy = () => L.iso(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
const mesN = p => MES[+p.slice(5) - 1] + ' ' + p.slice(0, 4);
const fecha = s => +s.slice(8) + ' ' + MES[+s.slice(5, 7) - 1].slice(0, 3) + (s.slice(0, 4) !== hoy().slice(0, 4) ? ' ' + s.slice(0, 4) : '');
const plata = (n, c = 'PEN', dec) => (n < -.004 ? '−' : '') + (c === 'USD' ? '$ ' : 'S/ ') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dec ?? (Math.abs(n % 1) > .004 ? 2 : 0), maximumFractionDigits: dec ?? 2 });
const sol = n => plata(Math.round(n), 'PEN', 0);
const CATS = { antojos: 'Café y antojos', delivery: 'Delivery', comida: 'Comida y mercado', transporte: 'Transporte', compras: 'Compras', ocio: 'Salidas y ocio', suscripciones: 'Suscripciones', casa: 'Casa y servicios', salud: 'Salud', educacion: 'Educación', deudas: 'Préstamos y deudas', otros: 'Otros' };
const PAGO = { efectivo: 'Efectivo', yape: 'Yape o Plin', debito: 'Débito o transferencia' };
const RAPIDOS = [['Café', 'antojos'], ['Snack', 'antojos'], ['Gaseosa', 'antojos'], ['Taxi', 'transporte'], ['Delivery', 'delivery']];

/* ---------- Datos ---------- */
// Un documento por cosa: cfg, m-AAAA-MM (movimientos del mes), l- préstamo, t- tarjeta, f- pago fijo, p- persona, g- meta
let docs = {}, real = {}, modo = 'carga', col = LOCAL.col, dl = { save: LOCAL.descarga }, cola = Promise.resolve(), pend = 0, ultimo = null;
const enServidor = new Set();
const V = { tab: 'inicio', sub: 'prestamos', mes: L.per(hoy()), q: '', solo: false, met: 'avalancha', cuts: {} };
const cfg = () => ({ tc: 0, umbral: 15, pct: 10, extra: 0, pres: {}, reto: null, ...(docs.cfg || {}) });
const listo = () => {
  if (modo === 'carga') { toast('Aún estoy abriendo tus datos. Intenta en unos segundos.'); return false; }
  return true;
};
function mezcla(a, b) { const o = { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && o[k] && typeof o[k] === 'object' ? mezcla(o[k], b[k]) : b[k]; return o; }
function encolar(fn) {
  if (modo !== 'db') return;
  pend++;
  cola = cola.then(async () => {
    try { await fn(); }
    catch (e) {
      try { if (e?.code !== 'unavailable') throw e; await new Promise(r => setTimeout(r, 900)); await fn(); }
      catch (x) { toast(x?.code === 'quota_exceeded' ? 'No se guardó: se llenó el espacio de la app.' : 'No se guardó el último cambio. Revisa tu conexión y vuelve a intentarlo.'); }
    }
  }).finally(() => { pend--; if (!pend && ultimo && modo === 'db') aplicar(ultimo); });
}
function guardar(id, parte) {
  docs = { ...docs, [id]: mezcla(docs[id] || {}, parte) };
  const todo = docs[id];
  encolar(async () => {
    if (enServidor.has(id)) await col.doc(id).update(parte);
    else { await col.doc(id).set(todo); enServidor.add(id); }
  });
  pintar();
}
function borrar(id) {
  const o = docs[id]; docs = { ...docs }; delete docs[id];
  encolar(async () => { await col.doc(id).delete(); enServidor.delete(id); });
  pintar(); return o;
}
function aplicar(snap) {
  ultimo = null; docs = {}; enServidor.clear();
  for (const d of snap.docs) { docs[d.id] = d.data(); enServidor.add(d.id); }
  pintar();
}
const lista = pre => Object.entries(docs).filter(([k, v]) => k.startsWith(pre) && v).map(([id, v]) => ({ id, ...v }));
let memoDocs, memoMovs;
function movs() {
  if (memoDocs === docs) return memoMovs;
  memoDocs = docs; memoMovs = [];
  for (const m of lista('m-')) for (const [id, x] of Object.entries(m.items || {})) if (x) memoMovs.push({ id, ...x });
  memoMovs.sort((a, b) => a.f < b.f ? 1 : a.f > b.f ? -1 : (b.ts || 0) - (a.ts || 0));
  return memoMovs;
}
const enSol = x => x.c === 'USD' ? x.m * (x.tc || cfg().tc || 0) : x.m;
const aSol = (n, c) => c === 'USD' ? n * (cfg().tc || 0) : n;
const suma = a => a.reduce((t, x) => t + enSol(x), 0);
const gastos = p => movs().filter(x => x.k === 'g' && (!p || L.per(x.f) === p));
const ingresos = p => movs().filter(x => x.k === 'i' && (!p || L.per(x.f) === p));
function ponMov(id, x, antes) {
  if (antes && L.per(antes.f) !== L.per(x.f)) guardar('m-' + L.per(antes.f), { items: { [id]: null } });
  guardar('m-' + L.per(x.f), { items: { [id]: x } });
}
const limpio = ({ id, ...x }) => x;
const nuevoMov = o => ({ k: 'g', n: '', m: 0, c: 'PEN', tc: null, cat: 'otros', h: false, f: hoy(), p: 'efectivo', q: 1, si: true, r: null, ts: Date.now(), ...o });
function quitaMov(x) {
  guardar('m-' + L.per(x.f), { items: { [x.id]: null } });
  toast('Borrado: ' + x.n, () => ponMov(x.id, limpio(x)));
}

/* ---------- Derivados ---------- */
const pagosDe = (t, id) => movs().filter(x => x.r?.t === t && x.r.id === id);
const saldo = l => L.r2(l.s - pagosDe('loan', l.id).reduce((t, x) => t + (x.r.cap || 0), 0));
const vencePrestamo = l => saldo(l) <= .005 ? null : L.nextDue(l.dia, l.cr, p => pagosDe('loan', l.id).some(x => x.r.per === p));
// Préstamos con número de cuotas. l.tar: se cobra dentro de esa tarjeta
const pagosCuota = l => pagosDe('loan', l.id).filter(x => x.r.per && !x.r.cuo).length;
const cuotaAct = l => Math.min(l.nt || 0, Math.max((l.cn || 0) + pagosCuota(l), ...pagosDe('loan', l.id).map(x => x.r.cuo || 0)));
const saldoTras = (l, k) => { const q = Math.max(0, l.nt - k), i = L.tem(l.tea); return L.r2(i ? l.cu * (1 - Math.pow(1 + i, -q)) / i : l.cu * q); };
const txCuota = l => { if (!l.nt) return ''; const k = cuotaAct(l), q = l.nt - k; return `${k ? `Cuota ${k} de ${l.nt}` : `${l.nt} cuotas`}${q ? `, ${q === 1 ? 'falta 1' : 'faltan ' + q}` : ', era la última'}`; };
// Interés de la próxima cuota y de todo lo que falta, si la tasa se conoce
function txInteres(l) {
  const s = saldo(l); if (s <= .005) return '';
  if (!l.tea) return l.tar ? '<br>El saldo incluye los intereses que falten. Toca aquí y agrega la TEA para ver cuánto son.' : '';
  const m = L.r2(s * L.tem(l.tea)), p = L.plan([{ id: l.id, s, c: l.cu, tea: l.tea }], { roll: false });
  return `<br>De tu próxima cuota, unos ${plata(m, l.c)} son interés.${p.ok ? ` Hasta terminar pagarás unos ${plata(p.interes, l.c)} de interés.` : ' Con esta cuota la deuda no baja.'}`;
}
const venceFijo = f => L.nextDue(f.dia, f.cr, p => pagosDe('fijo', f.id).some(x => x.r.per === p), f.fr === 'anual' ? +f.mes : 0);
const comprasDe = t => gastos().filter(x => x.p === t.id).map(x => ({ m: enSol(x), f: x.f, q: x.q, tea: x.si === false ? t.tea : 0 }));
function tarjeta(t) {
  const co = comprasDe(t), H = hoy(), abierto = L.closeFor(t, H);
  let desde = L.per(t.cr); for (const c of co) if (L.closeFor(t, c.f) < desde) desde = L.closeFor(t, c.f);
  let pagar = null, usado = 0;
  for (let p = desde; p < abierto; p = L.addP(p, 1)) {
    const m = L.statement(t, co, p), due = L.payOf(t, p);
    if (m > 0 && due >= t.cr && !t.pag?.[p]) { usado += m; pagar ||= { per: p, m, due }; }
  }
  const fin = Math.max(1, ...co.map(c => L.diffP(abierto, L.addP(L.closeFor(t, c.f), c.q || 1))));
  for (let i = 0; i < fin; i++) usado += L.statement(t, co, L.addP(abierto, i));
  return { pagar, abierto: { per: abierto, m: L.statement(t, co, abierto), cierra: L.dueOf(abierto, t.corte), due: L.payOf(t, abierto) }, usado, hoy: L.payOf(t, abierto) };
}
// Lo abonado a una persona: abonos anotados a mano y movimientos marcados como pago de esa deuda
const enMon = (x, c) => x.c === c ? x.m : c === 'PEN' ? enSol(x) : (x.tc || cfg().tc) ? x.m / (x.tc || cfg().tc) : 0;
const abonado = p => L.r2(Object.values(p.ab || {}).filter(Boolean).reduce((t, a) => t + a.m, 0) + pagosDe('pers', p.id).reduce((t, x) => t + enMon(x, p.c), 0));
const resta = p => Math.max(0, L.r2(p.m - abonado(p)));
const leDebo = act => lista('p-').filter(p => p.d === 'debo' && (resta(p) > .005 || p.id === act));
const SINNOMBRE = /^(yape\w*|plin\w*|transf\w*|pago|envio|enviado|ope\w*|inmediata|interbancaria|banca|movil|celular|terceros?|cuentas?|otros?|bancos?|constancia|a|al|cta|cci|bcp|bbva|interbank|scotiabank)$/;
// Si el banco no pone el nombre («PLIN»), solo lo reconoce cuando también coincide el monto
function personaDe(r) {
  for (const p of leDebo()) if (r.f >= p.f) for (const t of [r.o, r.n]) { const k = claveN(t || ''), m = k && Object.hasOwn(p.reg || {}, k) && p.reg[k]; if (m && (k.split(' ').some(w => w.length > 2 && !SINNOMBRE.test(w) && !RUIDO.test(w)) || Math.abs(m - r.m) < .005)) return p.id; }
  return null;
}
const recuerdaP = (id, n, m) => { const k = claveN(n); if (docs[id] && k.length > 2) guardar(id, { reg: { [k]: m } }); };
const abIgual = (p, r) => Object.entries(p.ab || {}).filter(([, a]) => a && Math.abs(a.m - r.m) < .005 && Math.abs(L.days(a.f, r.f)) <= 3).map(([k]) => k)[0];
const juntado = g => Object.values(g.ap || {}).filter(Boolean).reduce((t, a) => t + a.m, 0);
const ahorradoMes = p => lista('g-').reduce((t, g) => t + aSol(Object.values(g.ap || {}).filter(a => a && L.per(a.f) === p).reduce((s, a) => s + a.m, 0), g.c), 0);
function vencimientos() {
  const v = [];
  for (const l of lista('l-')) { const d = !l.tar && vencePrestamo(l); if (d) v.push({ n: l.n, due: d.due, m: Math.min(l.cu, saldo(l) * (1 + L.tem(l.tea))), c: l.c, a: 'pagaLoan', id: l.id, x: 'Cuota de préstamo' }); }
  for (const t of lista('t-')) { const d = tarjeta(t).pagar; if (d) v.push({ n: t.n, due: d.due, m: d.m, c: 'PEN', a: 'pagaTar', id: t.id, x: 'Tarjeta de crédito' }); }
  for (const f of lista('f-')) { const d = venceFijo(f); if (d) v.push({ n: f.n, due: d.due, m: f.m, c: f.c, a: 'pagaFijo', id: f.id, x: 'Pago fijo' }); }
  for (const p of lista('p-')) if (p.v && resta(p) > .005) v.push({ n: p.n, due: p.v, m: resta(p), c: p.c, a: 'abono', id: p.id, x: p.d === 'debo' ? 'Le debes' : 'Te debe' });
  return v.sort((a, b) => a.due < b.due ? -1 : 1);
}
const cuando = d => { const n = L.days(hoy(), d); return n < -1 ? `Venció hace ${-n} días` : n === -1 ? 'Venció ayer' : n === 0 ? 'Vence hoy' : n === 1 ? 'Vence mañana' : `Vence en ${n} días`; };
const clave = n => n.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Gastos hormiga de los últimos 30 días por concepto, llevados a un mes
function habitos() {
  const ini = L.addD(hoy(), -29), hs = gastos().filter(x => x.h);
  const prim = hs.length ? hs[hs.length - 1].f : hoy();
  const dias = Math.max(7, Math.min(30, L.days(prim, hoy()) + 1)), o = {};
  for (const x of hs) if (x.f >= ini && x.f <= hoy()) { const k = clave(x.n); (o[k] ||= { k, n: x.n, v: 0, m: 0 }); o[k].v++; o[k].m += enSol(x) * 30 / dias; }
  return { dias, reg: hs.length ? L.days(prim, hoy()) + 1 : 0, l: Object.values(o).sort((a, b) => b.m - a.m) };
}
function racha() { const u = gastos().find(x => x.h && x.f <= hoy()); return u ? L.days(u.f, hoy()) : null; }
function alertas(p) {
  return Object.entries(cfg().pres).filter(([, v]) => v > 0).map(([k, v]) => ({ k, v, g: suma(gastos(p).filter(x => x.cat === k)) })).sort((a, b) => b.g / b.v - a.g / a.v);
}

/* ---------- Vistas ---------- */
const barra = (p, c = '') => `<div class="bar ${c}"><i style="width:${Math.max(0, Math.min(100, p || 0))}%"></i></div>`;
const vacio = (t, b) => `<div class="empty"><p>${t}</p>${b}</div>`;
const bot = (a, t, c = '', id = '') => `<button class="btn ${c}" data-a="${a}" data-id="${esc(id)}">${t}</button>`;
const sec = (h, x) => `<section class="s"><div class="wrap"><h2>${h}</h2>${x}</div></section>`;
const filaMov = x => `<li><button class="item" data-a="editaMov" data-id="${x.id}"><b>${esc(x.n)}</b><br><span class="soft sm">${fecha(x.f)}, ${x.k === 'i' ? 'ingreso' : esc(CATS[x.cat] || 'Otros')}${x.h ? ', <span style="color:var(--main);font-weight:700">hormiga</span>' : ''}${x.q > 1 ? `, ${x.q} cuotas` : ''}${x.r?.t === 'pers' && docs[x.r.id] ? `, pago a ${esc(docs[x.r.id].n)}` : ''}</span></button><span class="amt ${x.k === 'i' ? 'good' : ''}">${x.k === 'i' ? '+ ' : ''}${plata(x.m, x.c)}</span></li>`;

const vistas = {
  inicio() {
    const P = L.per(hoy()), hs = gastos(P).filter(x => x.h), th = suma(hs), g = suma(gastos(P)), i = suma(ingresos(P)), a = ahorradoMes(P);
    const todo = Object.keys(docs).length, hb = habitos(), anual = hb.l.reduce((t, x) => t + x.m, 0) * 12, r = racha();
    const vs = vencimientos().filter(v => L.days(hoy(), v.due) <= 15), al = alertas(P).filter(x => x.g >= x.v * .8);
    const freq = {}; for (const x of gastos().slice(0, 300)) if (x.h) { const k = clave(x.n); (freq[k] ||= { ...x, v: 0 }).v++; }
    const ch = Object.values(freq).sort((a, b) => b.v - a.v).slice(0, 5);
    const base = RAPIDOS.filter(([n]) => !freq[clave(n)]).slice(0, Math.max(0, 6 - ch.length));
    return `<section class="hero"><div class="wrap"><h1>${hs.length ? `${sol(th)} se fueron en gastos hormiga` : todo ? 'Ninguna hormiga este mes' : 'Atrapa tus gastos hormiga'}</h1>
      <p>${hs.length ? `${hs.length} ${hs.length === 1 ? 'gasto chico' : 'gastos chicos'} en ${MES[+P.slice(5) - 1]}.${hb.reg >= 7 ? ` A este ritmo serían ${sol(anual)} al año.` : ''}${r > 1 ? ` Llevas ${r} días sin ninguno.` : ''}` : todo ? 'Cuando registres un gasto chico, aparecerá aquí cargando su moneda.' : 'Registra el café, el taxi o el snack apenas lo pagues. Cada uno será una hormiga que se lleva una moneda.'}</p></div>
      <svg id="trail" role="img" aria-label="${hs.length} hormigas llevan monedas hacia el hormiguero, una por cada gasto hormiga del mes"></svg></section>
    <section class="s"><div class="wrap"><h2>¿En qué gastaste?</h2><div class="chips">
      ${ch.map(x => `<button class="chip" data-a="rapido" data-id="${x.id}">${esc(x.n)} <b>${plata(x.m, x.c)}</b></button>`).join('')}
      ${base.map(([n, c]) => `<button class="chip" data-a="nuevo" data-id="${n}|${c}">${n}</button>`).join('')}</div>
      <div class="row">${bot('nuevo', 'Registrar gasto')}${bot('ingreso', 'Registrar ingreso', 'alt')}${bot('importar', 'Subir estado de cuenta', 'alt')}${todo ? '' : `<button class="txt" data-a="demo">Ver la app con datos de ejemplo</button>`}</div>
      ${ch.length ? '<p class="soft sm" style="margin-top:8px">Los que ya tienen monto se guardan con un toque.</p>' : ''}</div></section>
    ${sec('Por pagar', vs.length ? `<ul class="l">${vs.map(filaVence).join('')}</ul>` : `<p class="soft">${lista('l-').length + lista('t-').length + lista('f-').length ? 'Nada vence en los próximos 15 días.' : 'Agrega tus préstamos, tarjetas y pagos fijos para ver aquí lo que vence.'}</p>${vs.length || lista('l-').length ? '' : '<button class="txt" data-a="tab" data-id="pagos">Ir a Pagos</button>'}`)}
    ${al.length ? sec('Presupuestos al límite', `<ul class="l">${al.map(filaPres).join('')}</ul>`) : ''}
    ${todo ? sec('Tu ' + MES[+P.slice(5) - 1], `<div class="figs"><div><p class="soft">Entró</p><p class="big">${sol(i)}</p></div><div><p class="soft">Gastaste</p><p class="big">${sol(g)}</p></div><div><p class="soft">Ahorraste</p><p class="big good">${sol(a)}</p></div>${i ? `<div><p class="soft">Te queda</p><p class="big ${i - g - a < 0 ? 'warn' : ''}">${sol(i - g - a)}</p></div>` : ''}</div>`) : ''}`;
  },
  gastos() {
    const pr = alertas(V.mes);
    return `<section class="s"><div class="wrap"><div class="row sb"><button class="btn alt" data-a="mes" data-id="-1" aria-label="Mes anterior">‹</button><h1 style="font-size:28px">${mesN(V.mes)}</h1><button class="btn alt" data-a="mes" data-id="1" aria-label="Mes siguiente">›</button></div>
      <div class="row" style="margin-top:14px"><input class="f" style="flex:1 1 180px;width:auto" id="q" type="search" placeholder="Buscar en este mes" aria-label="Buscar en este mes" value="${esc(V.q)}"><button class="chip" data-a="solo" aria-pressed="${V.solo}">Solo hormigas</button>${bot('nuevo', 'Registrar gasto')}${bot('importar', 'Subir estado de cuenta', 'alt')}</div><div id="lista">${this.listaG()}</div></div></section>
      ${sec('Presupuesto del mes', (pr.length ? `<ul class="l">${pr.map(filaPres).join('')}</ul>` : '<p class="soft" style="margin-bottom:12px">Pon un tope por categoría y te aviso cuando llegues al 80%.</p>') + bot('pres', pr.length ? 'Cambiar topes' : 'Poner topes', 'alt'))}`;
  },
  listaG() {
    const q = clave(V.q), l = movs().filter(x => L.per(x.f) === V.mes && (!V.solo || x.h) && (!q || clave(x.n + ' ' + (CATS[x.cat] || '')).includes(q)));
    return l.length ? `<p class="soft" style="margin-top:12px">${l.length} ${l.length === 1 ? 'movimiento' : 'movimientos'}, ${plata(suma(l.filter(x => x.k === 'g')))} en gastos</p><ul class="l">${l.map(filaMov).join('')}</ul>` : `<p class="soft" style="margin-top:16px">${V.q || V.solo ? 'Nada coincide con el filtro.' : 'No hay movimientos en este mes.'}</p>`;
  },
  pagos() {
    const S = { prestamos: 'Préstamos', tarjetas: 'Tarjetas', fijos: 'Fijos y suscripciones', personas: 'Entre personas' };
    const hay = lista('l-').length + lista('t-').length + lista('f-').length;
    return `<section class="s"><div class="wrap"><div class="chips" style="margin-top:0">${Object.entries(S).map(([k, v]) => `<button class="chip" data-a="sub" data-id="${k}" aria-pressed="${V.sub === k}">${v}</button>`).join('')}</div></div></section>${this[V.sub]()}
      ${hay && dl ? sec('Avisos en tu celular', `<p style="margin-bottom:12px">Descarga tus fechas de pago y ábrelas en tu calendario. Te avisará un día antes, cada mes. Si cambias una fecha, vuelve a descargarlas.</p>${bot('ics', 'Descargar fechas de pago', 'alt')}`) : ''}`;
  },
  prestamos() {
    const ls = lista('l-'), viv = ls.filter(l => saldo(l) > .005);
    if (!ls.length) return sec('Préstamos', vacio('Anota el saldo, la cuota y la tasa de cada préstamo. Con eso calculo qué deuda conviene atacar primero y cuándo quedas libre.', bot('loan', 'Agregar préstamo')));
    return sec(`Debes ${plata(viv.reduce((t, l) => t + aSol(saldo(l), l.c), 0))}`, `<ul class="l">${ls.map(l => { const s = saldo(l), d = !l.tar && vencePrestamo(l); return `<li><button class="item" data-a="loan" data-id="${l.id}"><b>${esc(l.n)}</b><br><span class="soft sm">${plata(l.cu, l.c)} al mes${l.tea || !l.tar ? `, TEA ${l.tea}%` : ''}${l.nt ? `<br><b>${txCuota(l)}</b>` : ''}${l.tar ? `<br>Se cobra en ${docs[l.tar] ? esc(docs[l.tar].n) : 'tu tarjeta de crédito'}` : ''}${d ? `<br>${cuando(d.due)} (${fecha(d.due)})` : ''}${txInteres(l)}</span></button><span class="amt">${s > .005 ? plata(s, l.c) : '<span class="good">Pagado</span>'}</span><div class="full">${barra(l.nt ? cuotaAct(l) / l.nt * 100 : 100 - s / l.s * 100, 'g')}</div>${s > .005 && l.tar ? '<p class="full soft sm">Avanza sola cuando subes el estado de cuenta de la tarjeta.</p>' : s > .005 ? `<div class="full row">${bot('pagaLoan', 'Registrar pago', 'alt', l.id)}</div>` : ''}</li>`; }).join('')}</ul>${bot('loan', 'Agregar préstamo')}`)
      + (viv.length ? sec('Plan para salir de deudas', `<div class="chips" style="margin-top:0"><button class="chip" data-a="met" data-id="avalancha" aria-pressed="${V.met === 'avalancha'}">Pagar menos interés</button><button class="chip" data-a="met" data-id="bola" aria-pressed="${V.met === 'bola'}">Cerrar deudas rápido</button></div>
      <label for="extra" style="font-weight:600">Pago extra al mes: <output id="exo">${sol(cfg().extra)}</output></label><input type="range" id="extra" min="0" max="${Math.max(1000, Math.ceil(cfg().extra / 1000) * 1000)}" step="10" value="${cfg().extra}"><div id="plan">${this.plan(cfg().extra)}</div>`) : '');
  },
  plan(extra) {
    const ls = lista('l-').filter(l => saldo(l) > .005), D = ls.map(l => ({ id: l.id, s: aSol(saldo(l), l.c), c: aSol(l.cu, l.c), tea: l.tea }));
    const b = L.plan(D, { roll: false }), p = L.plan(D, { mode: V.met, extra }), nom = id => esc(ls.find(l => l.id === id).n);
    if (!p.ok) return `<p class="warn">Con estas cuotas la deuda no baja: el interés se come el pago. Sube el pago extra o consulta con tu banco por una reprogramación.</p>`;
    const cuandoM = n => mesN(L.addP(L.per(hoy()), n)), me = n => `${n} ${n === 1 ? 'mes' : 'meses'}`;
    return `<div class="panel g"><p class="big">Libre en ${cuandoM(p.meses)}</p><p>${me(p.meses)}, con ${plata(p.interes)} de interés en total.${b.ok ? (b.interes - p.interes > 1 ? ` Ahorras ${plata(b.interes - p.interes)} de interés${b.meses > p.meses ? ` y terminas ${me(b.meses - p.meses)} antes` : ''} que pagando solo las cuotas.` : '') : ' Pagando solo las cuotas, alguna deuda no terminaría nunca.'}</p></div>
      <ul class="l" style="margin-top:8px">${p.orden.map((o, i) => `<li><b>${nom(o.id)}</b><span class="amt">${cuandoM(o.fin)}</span><div class="full">${barra(o.fin / p.meses * 100)}</div>${i === 0 && ls.length > 1 ? `<span class="full soft sm">Pon aquí el dinero extra primero: ${V.met === 'avalancha' ? 'es la de tasa más alta' : 'es la de saldo más chico'}.</span>` : ''}</li>`).join('')}</ul>
      <p class="soft sm">Cuando una deuda termina, su cuota pasa a la siguiente. Es un estimado con tasa fija, sin seguros ni comisiones; confirma con tu banco cómo aplica los pagos adelantados.</p>`;
  },
  tarjetas() {
    const ts = lista('t-');
    if (!ts.length) return sec('Tarjetas de crédito', vacio('Agrega tu tarjeta con sus días de corte y de pago. Luego, al registrar un gasto, eliges con cuál pagaste y en cuántas cuotas.', bot('tar', 'Agregar tarjeta')));
    return sec('Tarjetas de crédito', `<div class="two">${ts.map(t => { const x = tarjeta(t); return `<div class="panel"><div class="row sb"><h3>${esc(t.n)}</h3><button class="txt" data-a="tar" data-id="${t.id}">Editar</button></div>
      ${x.pagar ? `<p class="big" style="margin-top:4px">${plata(x.pagar.m)}</p><p class="${L.days(hoy(), x.pagar.due) < 3 ? 'warn' : ''}">${cuando(x.pagar.due)} (${fecha(x.pagar.due)})</p><p style="margin-block:10px">${bot('pagaTar', 'Marcar como pagada', '', t.id)}</p>` : '<p class="good">No tienes un corte pendiente.</p>'}
      <p style="margin-top:8px">Corte en curso: <b>${plata(x.abierto.m)}</b>, cierra el ${fecha(x.abierto.cierra)}.</p><p>Si compras hoy, pagas el ${fecha(x.hoy)}.</p>
      ${t.lin ? `<p class="sm soft" style="margin:12px 0 4px">Usas ${sol(x.usado)} de ${sol(t.lin)} de línea</p>${barra(x.usado / t.lin * 100, x.usado > t.lin * .8 ? 'w' : '')}` : ''}</div>`; }).join('')}</div>
      <p class="soft sm" style="margin-block:12px">Solo cuenta las compras que registras aquí. Si arrastras saldo de meses anteriores, agrégalo como préstamo para que entre en tu plan.</p>${bot('tar', 'Agregar tarjeta')}`);
  },
  fijos() {
    const fs = lista('f-'), mens = f => aSol(f.m, f.c) / (f.fr === 'anual' ? 12 : 1), po = fs.filter(f => f.uso === 'poco');
    if (!fs.length) return sec('Fijos y suscripciones', vacio('Anota streaming, gimnasio, internet, luz o alquiler. Verás cuánto suman y cuáles casi no usas.', bot('fijo', 'Agregar pago fijo')));
    return sec(`${plata(L.r2(fs.reduce((t, f) => t + mens(f), 0)))} al mes en pagos fijos`, `${po.length ? `<div class="panel g" style="margin-bottom:8px"><p><b>${po.map(f => esc(f.n)).join(', ')}</b>: casi no ${po.length > 1 ? 'los usas' : 'lo usas'}. Si ${po.length > 1 ? 'los cancelas' : 'lo cancelas'}, juntas ${sol(po.reduce((t, f) => t + mens(f), 0) * 12)} al año.</p></div>` : ''}
      <ul class="l">${fs.map(f => { const d = venceFijo(f); return `<li><button class="item" data-a="fijo" data-id="${f.id}"><b>${esc(f.n)}</b><br><span class="soft sm">${f.fr === 'anual' ? 'Anual' : 'Mensual'}${d ? `. ${cuando(d.due)} (${fecha(d.due)})` : ''}</span></button><span class="amt">${plata(f.m, f.c)}</span><div class="full row">${bot('pagaFijo', 'Ya lo pagué', 'alt', f.id)}</div></li>`; }).join('')}</ul>${bot('fijo', 'Agregar pago fijo')}`);
  },
  personas() {
    const ps = lista('p-'), t = d => ps.filter(p => p.d === d).reduce((s, p) => s + aSol(resta(p), p.c), 0), ult = p => [...Object.values(p.ab || {}).filter(Boolean), ...pagosDe('pers', p.id).map(x => ({ m: enMon(x, p.c), f: x.f }))].sort((a, b) => a.f < b.f ? 1 : -1)[0];
    if (!ps.length) return sec('Entre personas', vacio('Lleva la cuenta de lo que prestaste y de lo que te prestaron, con sus abonos.', bot('pers', 'Agregar')));
    return sec('Entre personas', `<div class="figs"><div><p class="soft">Te deben</p><p class="big good">${plata(t('preste'))}</p></div><div><p class="soft">Debes</p><p class="big">${plata(t('debo'))}</p></div></div><ul class="l" style="margin-top:12px">${ps.map(p => { const r = resta(p), u = ult(p), q = u && u.m > 0 ? Math.ceil(r / u.m - .001) : 0; return `<li><button class="item" data-a="pers" data-id="${p.id}"><b>${esc(p.n)}</b><br><span class="soft sm">${p.d === 'debo' ? 'Te prestó' : 'Le prestaste'} ${plata(p.m, p.c)} el ${fecha(p.f)}${p.v && r > .005 ? `<br>${cuando(p.v)}` : ''}${u ? `<br><b>${p.d === 'debo' ? 'Pagaste' : 'Te pagó'} ${plata(abonado(p), p.c)}</b>. Último pago: ${plata(L.r2(u.m), p.c)}, ${fecha(u.f)}${r > .005 ? `<br>Con pagos iguales, ${q === 1 ? 'falta 1' : 'faltan ' + q}` : ''}` : ''}</span></button><span class="amt">${r > .005 ? plata(r, p.c) : '<span class="good">Saldado</span>'}</span><div class="full">${barra(abonado(p) / p.m * 100, 'g')}</div>${r > .005 ? `${p.d === 'debo' ? '<p class="full soft sm">Al subir tu estado de cuenta, elige en la categoría del plin o yape «Pago a ' + esc(p.n) + '» y se descuenta solo.</p>' : ''}<div class="full">${bot('abono', 'Registrar abono', 'alt', p.id)}</div>` : ''}</li>`; }).join('')}</ul>${bot('pers', 'Agregar')}`);
  },
  ahorro() {
    const gs = lista('g-'), hb = habitos(), C = cfg(), P = L.per(hoy()), i = suma(ingresos(P)), a = ahorradoMes(P), sep = i * C.pct / 100, r = C.reto, H = r?.h || {};
    const val = k => L.reto(r.b, k, r.inv), hechas = r ? [...Array(52)].map((_, k) => k + 1).filter(k => H['s' + k]) : [];
    return `${sec('Metas', gs.length ? `<ul class="l">${gs.map(g => { const j = juntado(g), falta = Math.max(0, g.m - j), me = g.v ? Math.max(1, L.diffP(P, L.per(g.v))) : 0; return `<li><button class="item" data-a="meta" data-id="${g.id}"><b>${esc(g.n)}</b><br><span class="soft sm">${falta < .005 ? 'Meta cumplida' : g.v ? (g.v < hoy() ? `La fecha pasó. Faltan ${plata(falta, g.c)}` : `Separa ${plata(Math.ceil(falta / me), g.c)} al mes para llegar en ${mesN(L.per(g.v))}`) : `Faltan ${plata(falta, g.c)}`}</span></button><span class="amt">${plata(j, g.c)}<br><span class="soft sm">de ${plata(g.m, g.c)}</span></span><div class="full">${barra(j / g.m * 100, 'g')}</div><div class="full">${bot('aporte', 'Poner dinero', 'save', g.id)}</div></li>`; }).join('')}</ul>${bot('meta', 'Crear meta', 'alt')}` : vacio('Ponle nombre, monto y fecha a lo que quieres lograr. Un buen comienzo es un fondo de emergencia.', bot('meta', 'Crear meta', 'save')))}
      ${sec('De hormiga a ahorro', hb.l.length ? `<p class="soft">Mueve cada barra: ¿cuánto podrías recortar?</p>${hb.l.slice(0, 6).map((x, n) => `<div style="margin-top:12px"><label for="cut${n}" class="row sb"><b>${esc(x.n)}</b><span class="soft sm">${sol(x.m)} al mes, ${x.v} ${x.v === 1 ? 'vez' : 'veces'}</span></label><input type="range" id="cut${n}" data-cut="${esc(x.k)}" min="0" max="100" step="10" value="${V.cuts[x.k] ?? 50}"></div>`).join('')}<div class="panel g" id="cuts">${this.cortes()}</div>${hb.dias < 30 ? `<p class="soft sm" style="margin-top:8px">Estimado con ${hb.dias} días de registro. Mejora cuando completes un mes.</p>` : ''}` : '<p class="soft">Registra algunos gastos hormiga y aquí verás cuánto juntarías al reducirlos.</p>')}
      ${sec(`Separa el ${C.pct}% de lo que ganas`, `${i ? `<p>Este mes entró ${plata(i)}. Te toca separar <b>${plata(L.r2(sep))}</b> y ya pusiste ${plata(a)} en tus metas.</p><div style="margin-block:10px">${barra(sep ? a / sep * 100 : 0, 'g')}</div>` : '<p class="soft" style="margin-bottom:12px">Registra tu sueldo o ingreso del mes y calculo cuánto separar.</p>'}<div class="row">${bot('ingreso', 'Registrar ingreso', 'alt')}<button class="txt" data-a="ajustes">Cambiar porcentaje</button></div>`)}
      ${sec('Reto de 52 semanas', r ? `<p><b class="good">${plata(hechas.reduce((t, k) => t + val(k), 0))}</b> de ${plata(r.b * 1378)}. Toca la semana cuando guardes el dinero.</p><div class="weeks">${[...Array(52)].map((_, k) => `<button data-a="sem" data-id="${k + 1}" aria-pressed="${!!H['s' + (k + 1)]}" aria-label="Semana ${k + 1}, ${plata(val(k + 1))}">${plata(val(k + 1))}</button>`).join('')}</div><button class="txt" data-a="reto">Cambiar el reto</button>` : vacio('Guarda un poco más cada semana. Empezando con S/ 1 y subiendo S/ 1 por semana, en un año juntas S/ 1,378.', bot('reto', 'Empezar el reto', 'save')))}`;
  },
  cortes() {
    const m = habitos().l.slice(0, 6).reduce((t, x) => t + x.m * (V.cuts[x.k] ?? 50) / 100, 0);
    return `<p class="big">${sol(m * 12)} al año</p><p style="margin-bottom:10px">Son ${sol(m)} al mes que se quedan contigo.</p>${m >= 1 ? bot('metaHormiga', 'Crear una meta con esto', 'save', Math.round(m)) : ''}`;
  },
  resumen() {
    const P = V.mes, g = gastos(P), t = suma(g), th = suma(g.filter(x => x.h)), ms = [...Array(6)].map((_, i) => L.addP(P, i - 5)).map(p => ({ p, t: suma(gastos(p)), h: suma(gastos(p).filter(x => x.h)) })), mx = Math.max(1, ...ms.map(m => m.t));
    const cs = Object.keys(CATS).map(k => ({ k, t: suma(g.filter(x => x.cat === k)) })).filter(x => x.t).sort((a, b) => b.t - a.t), an = ms[4].t;
    const ds = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((n, i) => ({ n, t: suma(g.filter(x => x.h && (L.toD(x.f).getDay() + 6) % 7 === i)) })), dm = Math.max(1, ...ds.map(d => d.t));
    const N = { lun: 'lunes', mar: 'martes', 'mié': 'miércoles', jue: 'jueves', vie: 'viernes', 'sáb': 'sábados', dom: 'domingos' };
    return `<section class="s"><div class="wrap"><div class="row sb"><button class="btn alt" data-a="mes" data-id="-1" aria-label="Mes anterior">‹</button><h1 style="font-size:28px">${mesN(P)}</h1><button class="btn alt" data-a="mes" data-id="1" aria-label="Mes siguiente">›</button></div>
      <p style="margin-top:16px;font-size:18px">${t ? `Gastaste <b>${plata(t)}</b>${an ? `, ${t === an ? 'igual que' : `${sol(Math.abs(t - an))} ${t > an ? 'más' : 'menos'} que`} el mes anterior` : ''}. De cada S/ 100, <b>${sol(th / t * 100)}</b> se fueron en hormigas.` : 'No hay gastos en este mes.'}</p>
      <div class="cols">${ms.map(m => `<div><span>${m.t ? Math.round(m.t).toLocaleString('en-US') : ''}</span><i style="height:${(m.t - m.h) / mx * 140}px"></i><i class="h" style="height:${m.h / mx * 140}px"></i><span>${MES[+m.p.slice(5) - 1].slice(0, 3)}</span></div>`).join('')}</div><p class="soft sm">Gasto por mes, en soles. La parte <b style="color:var(--main)">granate</b> son gastos hormiga.</p></div></section>
      ${cs.length ? sec('En qué se fue', `<ul class="l">${cs.map(c => `<li><b>${CATS[c.k]}</b><span class="amt">${plata(c.t)}</span><div class="full">${barra(c.t / cs[0].t * 100)}</div></li>`).join('')}</ul>`) : ''}
      ${th ? sec(`Tus hormigas salen más los ${N[ds.reduce((a, b) => b.t > a.t ? b : a).n]}`, `<div class="cols" style="height:150px">${ds.map(d => `<div><span>${d.t ? Math.round(d.t) : ''}</span><i class="h" style="height:${d.t / dm * 100}px"></i><span>${d.n}</span></div>`).join('')}</div>`) : ''}
      ${sec('Ajustes y datos', `<div class="row">${bot('ajustes', 'Ajustes', 'alt')}${bot('csv', 'Descargar movimientos (CSV)', 'alt')}</div>`)}
      ${sec('Copia de respaldo', `<p style="margin-bottom:12px">Tus datos están solo en este equipo. Si lo pierdes o borras la app, se van con él. Guarda una copia cifrada cada semana; también sirve para pasar tus datos a otro equipo.</p><p class="${cfg().copia && L.days(cfg().copia, hoy()) < 15 ? 'soft' : 'warn'}" style="margin-bottom:12px">${cfg().copia ? 'Última copia: ' + fecha(cfg().copia) : 'Aún no tienes ninguna copia.'}</p><div class="row">${bot('copia', 'Hacer una copia')}${bot('restaura', 'Restaurar una copia', 'alt')}</div>`)}
      ${sec('Versión de la app', `<p style="margin-bottom:12px">Tienes la versión ${VERSION}. Actualizarla no borra tus datos.</p>${bot('actualiza', 'Buscar actualización', 'alt')}`)}
      ${sec('Empezar de cero', `<p style="margin-bottom:12px">Borra todo lo que anotaste en este equipo: gastos, ingresos, deudas, metas y ajustes.</p>${bot('cero', 'Borrar todo', 'alt')}`)}`;
  }
};
const filaPres = x => `<li><b>${CATS[x.k]}</b><span class="amt ${x.g > x.v ? 'warn' : ''}">${sol(x.g)} de ${sol(x.v)}</span><div class="full">${barra(x.g / x.v * 100, x.g >= x.v * .8 ? 'w' : '')}</div>${x.g > x.v ? `<span class="full warn sm">Te pasaste por ${plata(L.r2(x.g - x.v))}</span>` : x.g >= x.v * .8 ? `<span class="full sm">Te quedan ${plata(L.r2(x.v - x.g))}</span>` : ''}</li>`;
const filaVence = v => `<li><div><b>${esc(v.n)}</b><br><span class="sm ${L.days(hoy(), v.due) < 0 ? 'warn' : 'soft'}">${v.x}. ${cuando(v.due)}</span></div><div class="row" style="justify-content:flex-end"><span class="amt">${plata(L.r2(v.m), v.c)}</span><button class="btn alt" data-a="${v.a}" data-id="${v.id}">${v.a === 'abono' ? 'Abono' : 'Pagar'}</button></div></li>`;

// Fila de hormigas: una por gasto hormiga del mes, hasta 24
function hormigas() {
  const s = $('#trail'); if (!s) return;
  const w = s.clientWidth || 360, h = 140, n = gastos(L.per(hoy())).filter(x => x.h).length;
  const k = Math.min(n || 1, Math.max(8, Math.min(24, Math.floor(w / 42)))), fin = w - 74, y = x => 104 + Math.sin(x / 78) * 15, ant = 'var(--ink)';
  const uno = i => { const x = fin - 18 - i * Math.min(74, (fin - 30) / k), a = Math.atan2(y(x + 4) - y(x - 4), 8) * 57.3;
    return `<g transform="translate(${x} ${y(x) - 13}) rotate(${a})"><g stroke="${ant}" stroke-width="1.8" fill="none" stroke-linecap="round"><path d="M-3 2l-6 10M1 2l0 11M4 2l6 10M13-4q4-7 8-6M14-3q6-3 9 0"/></g><ellipse cx="-9" rx="8" ry="5.5" fill="${ant}"/><ellipse rx="5" ry="3.6" cx="2" fill="${ant}"/><circle cx="11" cy="-2" r="4.6" fill="${ant}"/>${n ? `<circle cy="-14" r="9" fill="var(--coin)" stroke="${ant}" stroke-width="1.5"/><path d="M0-18v8" stroke="${ant}" stroke-width="1.8" stroke-linecap="round"/><path d="M-2-6l1 4M4-7l0 4" stroke="${ant}" stroke-width="1.6"/>` : ''}</g>`; };
  let d = `M0 ${y(0)}`; for (let x = 12; x <= w; x += 12) d += `L${x} ${y(x)}`;
  s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  d += `L${w} ${y(w)}`;
  s.innerHTML = `<path d="M${w - 104} ${y(w - 104) + 2}Q${w - 66} 44 ${w - 40} 48T${w + 20} ${y(w)}V${h}H${w - 104}Z" fill="var(--main)"/><path d="${d}V${h}H0Z" fill="var(--bg)"/><ellipse cx="${w - 38}" cy="84" rx="17" ry="20" fill="light-dark(#33091a,#1d0a12)"/>${[...Array(k)].map((_, i) => uno(i)).join('')}`;
}
let arrastra = false;
function pintar() {
  if (arrastra) return;
  const f = document.activeElement, id = f?.closest?.('main') && f.id, sel = id && f.type === 'search' ? [f.selectionStart, f.selectionEnd] : null;
  $('#main').innerHTML = vistas[V.tab]();
  document.querySelectorAll('#tabs button').forEach(b => b.dataset.id === V.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (id && $('#' + id)) { $('#' + id).focus({ preventScroll: true }); if (sel) $('#' + id).setSelectionRange(...sel); }
  hormigas(); nota();
}
let lento = false;
function nota() {
  const enSafari = navigator.standalone === false; // iPhone o iPad, sin instalar
  const t = modo === 'demo' ? '<span>Datos de ejemplo, no se guardan</span><button class="txt" data-a="salir">Usar mis datos</button>' : modo === 'mem' ? '<span>Este navegador no me deja guardar. Sal del modo privado y vuelve a abrir la app.</span>' : modo === 'carga' && lento ? '<span>Tus datos están tardando en abrir.</span>' : enSafari ? '<span>Instálala antes de anotar nada: toca Compartir y luego «Agregar a inicio». Lo que anotes aquí en Safari no pasa a la app instalada.</span>' : '';
  $('#note').hidden = !t; $('#note').innerHTML = `<div class="wrap row sb">${t}</div>`;
}
let tt;
function toast(m, undo) {
  const t = $('#toast'); t.innerHTML = `<span></span>${undo ? '<button class="txt">Deshacer</button>' : ''}`; t.firstChild.textContent = m; t.hidden = false;
  if (undo) t.lastChild.onclick = () => { t.hidden = true; undo(); };
  clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 6000);
}

/* ---------- Formularios ---------- */
let F = null;
// campo: [id, etiqueta, tipo, {op, ayuda, medio, si(v), min0, opc}]
const MON = ['c', 'Moneda', 'sel', { op: { PEN: 'Soles', USD: 'Dólares' }, medio: 1 }];
const TC = ['tc', 'Tipo de cambio', 'num', { ayuda: 'Soles por dólar', si: v => v.c === 'USD' }];
function form(o) {
  if (!listo()) return;
  const v = o.v; if (o.campos.includes(TC) && !v.tc) v.tc = cfg().tc || '';
  F = o; const d = $('#dlg');
  d.innerHTML = `<div class="row sb"><h2 id="dt">${esc(o.t)}</h2><button class="txt" data-a="cierra">Cerrar</button></div><form novalidate>${o.campos.map(([k, e, t, x = {}]) => {
    const id = 'f-' + k, ay = x.ayuda ? `<small>${x.ayuda}</small>` : '';
    if (t === 'ck') return `<label class="ck" data-k="${k}"><input type="checkbox" id="${id}" ${v[k] ? 'checked' : ''}><span>${e}${ay}</span></label>`;
    const c = t === 'sel' ? `<select class="f" id="${id}">${Object.entries(x.op).map(([a, b]) => `<option value="${esc(a)}" ${String(v[k]) === a ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>` : `<input class="f" id="${id}" type="${t === 'fecha' ? 'date' : t === 'clave' ? 'password' : 'text'}" ${t === 'num' ? 'inputmode="decimal"' : t === 'ent' ? 'inputmode="numeric"' : 'maxlength="60"'} autocomplete="off" value="${esc(v[k] ?? '')}">`;
    return `<label class="${x.medio ? 'h' : ''}" data-k="${k}">${e}${ay}${c}</label>`;
  }).join('')}<p class="err warn" role="alert" hidden></p><div class="row"><button class="btn" type="submit">${o.b || 'Guardar'}</button>${o.del ? '<button type="button" class="txt" data-a="borraF">Borrar</button>' : ''}</div></form>`;
  visibles(); if (!d.open) d.showModal();
  const fo = o.foco && $('#f-' + o.foco); if (fo) fo.focus();
}
function leer() { const v = {}; for (const [k, , t] of F.campos) { const e = $('#f-' + k); v[k] = t === 'ck' ? e.checked : e.value; } return v; }
function visibles() { const v = leer(); for (const [k, , , x = {}] of F.campos) if (x.si) $(`#dlg [data-k="${k}"]`).hidden = !x.si(v); }
function enviar() {
  const v = leer(), mal = (k, m) => { const e = $('#dlg .err'); e.textContent = m; e.hidden = false; $('#f-' + k).focus(); };
  for (const [k, e, t, x = {}] of F.campos) {
    if (x.si && !x.si(v)) { v[k] = t === 'ck' ? false : null; continue; }
    if (t === 'txt' && !(v[k] = v[k].trim()) && !x.opc) return mal(k, `Falta: ${e.toLowerCase()}.`);
    if (t === 'fecha' && !v[k]) { if (x.opc) { v[k] = null; continue; } return mal(k, 'Elige una fecha.'); }
    if (t === 'num' || t === 'ent') {
      if (x.opc && !v[k].trim()) { v[k] = 0; continue; }
      const n = L.num(v[k]); if (!isFinite(n) || (x.min0 ? n < 0 : n <= 0) || (t === 'ent' && n % 1)) return mal(k, `${e}: escribe un número ${x.min0 ? 'desde 0' : 'mayor que 0'}.`);
      if (x.max && n > x.max) return mal(k, `${e}: el máximo es ${x.max}.`);
      v[k] = n;
    }
  }
  const o = F, er = o.ok(v); if (er) return mal(er[0], er[1]);
  if (v.c === 'USD' && v.tc && v.tc !== cfg().tc) guardar('cfg', { tc: v.tc });
  if (F === o) cerrar();
}
function cerrar() { F = null; $('#dlg').close(); }

const DIA = { max: 31, medio: 1 };
const medios = () => ({ ...PAGO, credito: 'Otra tarjeta de crédito', ...Object.fromEntries(lista('t-').map(t => [t.id, t.n])) });
const esTar = v => String(v.p).startsWith('t-');
/* Recuerda la categoría que elegiste para cada comercio y la propone la próxima vez */
const RUIDO = /^(el|la|los|las|de|del|en|y|por|compra|consumo|cargo|pos|visa|mc|mastercard|izipay|izi|niubiz|culqi|openpay|payu|pyu|dlc|mercadopago|sac|srl|eirl|sa|cuota)$/;
const COMUN = /^(plaza|vea|clinica|centro|tienda|tiendas|restaurante|restaurant|farmacia|botica|hotel|grupo|inversiones|corporacion|empresa|servicio|servicios|comercial|mercado|market|minimarket|bodega|grifo|estacion|banco|peru|lima|san|santa|sur|norte|este|oeste|luz|pago|recibo|movil|banca|casa|super|gran|nuevo|nueva)$/;
const claveN = n => IMP.clave(String(n).replace(/ \(cuota .*$/, ''));
const palabrasDe = k => /\b(yape|plin|transf\w*)\b/.test(k) ? [] : k.split(' ').filter(w => w && !RUIDO.test(w)).slice(0, 2);
const marca = k => palabrasDe(k).find(w => w.length > 2 && !COMUN.test(w)) || null;
function mismaMarca(a, b) {
  const A = marca(a), B = marca(b); if (!A || !B || !(palabrasDe(b).includes(A) || palabrasDe(a).includes(B))) return false;
  const x = LECTOR.cat(a), y = LECTOR.cat(b); return x === y || x === 'otros' || y === 'otros'; // Uber y Uber Eats no son lo mismo
}
function recuerda(n) {
  const k = claveN(n), R = cfg().reglas || {}; if (k.length < 3) return null;
  const vale = g => g && CATS[g.cat] ? { cat: g.cat, h: !!g.h } : null;
  if (Object.hasOwn(R, k) && vale(R[k])) return vale(R[k]);
  const r = Object.entries(R).filter(([j, g]) => vale(g) && mismaMarca(k, j)).sort((a, b) => (b[1].t || 0) - (a[1].t || 0))[0]; if (r) return vale(r[1]);
  // Lo que ya tenías guardado con una categoría distinta de la automática
  const g = gastos().find(x => { const j = claveN(x.n); return !x.r && x.cat !== 'otros' && x.cat !== LECTOR.cat(j) && (j === k || mismaMarca(k, j)); });
  return vale(g);
}
const aprende = (n, cat, h) => { const k = claveN(n); if (k.length > 2) guardar('cfg', { reglas: { [k]: { cat, h: !!h, t: Date.now() } } }); };
const esCred = v => esTar(v) || v.p === 'credito';
const sugiere = v => ['antojos', 'delivery'].includes(v.cat) || (v.cat === 'transporte' && /taxi|uber|didi|cabify|indrive|yango/i.test(v.n)) || (['ocio', 'compras', 'otros'].includes(v.cat) && L.num(v.m) * (v.c === 'USD' ? L.num(v.tc) || 3 : 1) <= cfg().umbral);
const FORM = {
  mov(x, pre = {}) {
    const ing = (x || pre).k === 'i', v = x ? { ...x } : nuevoMov(pre), id = x?.id || uid();
    if (!v.m) v.m = '';
    const pd0 = x?.r?.t === 'pers' && docs[x.r.id] ? x.r.id : '', deb = !ing && (!x?.r || x.r.t === 'pers') ? leDebo(pd0) : []; v.pd = pd0;
    form({ nom: 'mov', arg: x?.id, pre, t: x ? 'Editar movimiento' : ing ? 'Registrar ingreso' : 'Registrar gasto', v, foco: 'm', hTocado: !!x || !!pre.h, catTocado: !!x || !!pre.cat, del: x && (() => quitaMov(x)),
      campos: [['m', 'Monto', 'num', { medio: 1 }], MON, TC, ['n', ing ? '¿De dónde viene?' : '¿En qué?', 'txt'], ...(ing ? [] : [...(deb.length ? [['pd', '¿Paga una deuda con alguien?', 'sel', { op: { '': 'No', ...Object.fromEntries(deb.map(p => [p.id, `Sí, a ${p.n} (le debes ${plata(resta(p), p.c)})`])) } }]] : []), ['cat', 'Categoría', 'sel', { op: CATS }], ['h', 'Es un gasto hormiga', 'ck', { ayuda: 'Chico, frecuente y prescindible' }], ['p', 'Pagaste con', 'sel', { op: medios() }], ['q', 'Cuotas', 'ent', { medio: 1, max: 60, si: esTar }], ['si', 'Sin intereses', 'ck', { si: v => esTar(v) && L.num(v.q) > 1 }]]), ['f', 'Fecha', 'fecha']],
      ok(n) {
        if (x?.r && x.r.t !== 'pers' && (n.m !== x.m || n.c !== x.c)) return ['m', 'Este pago está unido a una deuda o pago fijo. Para cambiar el monto, bórralo y regístralo otra vez.'];
        const pd = n.pd || ''; delete n.pd; delete v.pd;
        if (pd) { n.cat = 'deudas'; n.h = false; recuerdaP(pd, n.n, n.m); } else if (pd0) recuerdaP(pd0, x.n, null);
        if (deb.length) v.r = pd ? { t: 'pers', id: pd } : null;
        if (!ing && !pd && !pd0 && (x ? n.cat !== x.cat || n.h !== x.h : F.catTocado)) aprende(n.n, n.cat, n.h);
        ponMov(id, { ...limpio(v), ...n, tc: n.c === 'USD' ? n.tc : null, q: n.q || 1, si: n.q > 1 ? n.si : true }, x);
        if (!x) {
          if (pd) toast(`Guardado. A ${docs[pd].n} le debes ${plata(resta(doc(pd)), docs[pd].c)}.`, () => guardar('m-' + L.per(n.f), { items: { [id]: null } }));
          else if (ing) { const s = (n.c === 'USD' ? n.m * n.tc : n.m) * cfg().pct / 100; toast(`Ingreso guardado. Separa ${plata(L.r2(s))} para tu ahorro.`); }
          else { const a = alertas(L.per(n.f)).find(a => a.k === n.cat); toast(a && a.g >= a.v * .8 ? `Guardado. ${CATS[n.cat]}: vas ${sol(a.g)} de ${sol(a.v)}.` : n.h ? 'Guardado. Una hormiga más en la fila.' : 'Gasto guardado.', () => guardar('m-' + L.per(n.f), { items: { [id]: null } })); }
        }
      } });
  },
  loan(l) {
    const cap = l ? l.s - saldo(l) : 0;
    form({ nom: 'loan', arg: l?.id, t: l ? 'Editar préstamo' : 'Agregar préstamo', v: l ? { ...l, s: saldo(l), nt: l.nt || '', cn: l.nt ? cuotaAct(l) : '' } : { c: 'PEN' }, foco: l ? '' : 'n', del: l && (() => quita(l, 'préstamo')),
      campos: [['n', 'Nombre', 'txt', { ayuda: 'Por ejemplo, préstamo personal del banco' }], ['s', 'Saldo que debes hoy', 'num', { medio: 1, min0: !!l }], MON, TC, ['cu', 'Cuota mensual', 'num', { medio: 1 }], ['dia', 'Día de pago', 'ent', DIA], ['tea', 'Tasa anual (TEA %)', 'num', { min0: 1, max: 1000, ayuda: 'Está en tu contrato o cronograma. Pon 0 si no tiene interés.' }], ['nt', 'Total de cuotas (opcional)', 'ent', { opc: 1, medio: 1, max: 480 }], ['cn', 'Cuotas ya cobradas (opcional)', 'ent', { opc: 1, medio: 1, min0: 1, max: 480 }]],
      ok(n) {
        if (n.nt && n.cn > n.nt) return ['cn', 'No puede haber más cuotas cobradas que el total.'];
        // Al agregar la tasa a un préstamo de tarjeta, el saldo deja de incluir los intereses futuros
        if (l?.tar && n.nt && !l.tea && n.tea && Math.abs(n.s - saldo(l)) < .005) n.s = saldoTras(n, n.cn);
        guardar(l?.id || 'l-' + uid(), { ...(l && n.c !== l.c ? { cF: true } : {}), nt: n.nt || 0, cn: Math.max(0, n.cn - (l && !l.tar ? pagosCuota(l) : 0)), n: n.n, s: L.r2(n.s + cap), c: n.c, cu: n.cu, dia: n.dia, tea: n.tea, cr: l?.cr || hoy() }); if (!l) toast('Préstamo agregado.'); } });
  },
  pagaLoan(l) {
    const s = saldo(l), d = vencePrestamo(l), int = L.r2(s * L.tem(l.tea)); if (!d) return;
    form({ nom: 'pagaLoan', arg: l.id, t: 'Pago de ' + l.n, b: 'Registrar pago', foco: 'm', v: { tipo: 'cuota', m: L.r2(Math.min(l.cu, s + int)), f: hoy(), p: 'debito', c: l.c },
      campos: [['tipo', '¿Qué pagaste?', 'sel', { op: { cuota: `Cuota de ${mesN(d.per)}`, extra: 'Adelanto a capital' }, ayuda: `En la cuota, unos ${plata(int, l.c)} son interés. El adelanto baja todo del saldo.` }], ['m', `Monto en ${l.c === 'USD' ? 'dólares' : 'soles'}`, 'num'], ...(l.c === 'USD' ? [['tc', 'Tipo de cambio', 'num']] : []), ['p', 'Pagaste con', 'sel', { op: PAGO }], ['f', 'Fecha', 'fecha']],
      ok(n) {
        const ex = n.tipo === 'extra'; if (n.m > s + (ex ? 0 : int) + .01) return ['m', `Es más de lo que debes (${plata(L.r2(s + (ex ? 0 : int)), l.c)}).`];
        const id = uid(); ponMov(id, nuevoMov({ n: l.n, m: n.m, c: l.c, tc: n.tc || null, cat: 'deudas', p: n.p, f: n.f, r: { t: 'loan', id: l.id, per: ex ? null : d.per, cap: L.r2(ex ? n.m : n.m - int) } }));
        toast(saldo(l) <= .005 ? `Terminaste de pagar ${l.n}. ¡Felicitaciones!` : `Pago registrado. Te quedan ${plata(saldo(l), l.c)}.`, () => guardar('m-' + L.per(n.f), { items: { [id]: null } }));
      } });
  },
  tar(t) {
    form({ nom: 'tar', arg: t?.id, t: t ? 'Editar tarjeta' : 'Agregar tarjeta', v: t ? { ...t } : {}, foco: t ? '' : 'n', del: t && (() => quita(t, 'tarjeta')),
      campos: [['n', 'Nombre', 'txt', { ayuda: 'No escribas el número de la tarjeta' }], ['corte', 'Día de corte', 'ent', DIA], ['pago', 'Día de pago', 'ent', DIA], ['lin', 'Línea de crédito en soles (opcional)', 'num', { opc: 1 }], ['tea', 'Tasa anual (TEA %, opcional)', 'num', { opc: 1, max: 1000, ayuda: 'Para calcular compras en cuotas con intereses' }]],
      ok(n) { if (/\d{12,}/.test(n.n.replace(/[\s-]/g, ''))) return ['n', 'No guardes el número de tu tarjeta. Usa un nombre, como Visa del banco.']; guardar(t?.id || 't-' + uid(), { ...n, cr: t?.cr || hoy() }); if (!t) toast('Tarjeta agregada. Ya puedes elegirla al registrar un gasto.'); } });
  },
  fijo(f) {
    form({ nom: 'fijo', arg: f?.id, t: f ? 'Editar pago fijo' : 'Agregar pago fijo', v: f ? { ...f } : { c: 'PEN', fr: 'mensual', cat: 'suscripciones', uso: 'si', mes: hoy().slice(5, 7) * 1 }, foco: f ? '' : 'n', del: f && (() => quita(f, 'pago fijo')),
      campos: [['n', 'Nombre', 'txt'], ['m', 'Monto', 'num', { medio: 1 }], MON, TC, ['fr', 'Se paga', 'sel', { op: { mensual: 'Cada mes', anual: 'Cada año' }, medio: 1 }], ['dia', 'Día de pago', 'ent', DIA], ['mes', 'Mes de pago', 'sel', { op: Object.fromEntries(MES.map((m, i) => [i + 1, m])), si: v => v.fr === 'anual' }], ['cat', 'Categoría', 'sel', { op: CATS }], ['uso', '¿Lo usas?', 'sel', { op: { si: 'Sí, lo uso', poco: 'Casi no lo uso' } }]],
      ok({ tc, ...n }) { guardar(f?.id || 'f-' + uid(), { ...n, cr: f?.cr || hoy() }); if (!f) toast('Pago fijo agregado.'); } });
  },
  pagaFijo(f) {
    const d = venceFijo(f); if (!d) return;
    form({ nom: 'pagaFijo', arg: f.id, t: 'Pago de ' + f.n, b: 'Registrar pago', v: { m: f.m, c: f.c, p: 'debito', f: hoy() },
      campos: [['m', `Monto de ${mesN(d.per)}`, 'num', { medio: 1 }], MON, TC, ['p', 'Pagaste con', 'sel', { op: medios() }], ['f', 'Fecha', 'fecha']],
      ok(n) { const id = uid(); ponMov(id, nuevoMov({ n: f.n, ...n, cat: f.cat, r: { t: 'fijo', id: f.id, per: d.per } })); toast('Pago registrado.', () => guardar('m-' + L.per(n.f), { items: { [id]: null } })); } });
  },
  pers(p) {
    form({ nom: 'pers', arg: p?.id, t: p ? 'Editar' : 'Préstamo entre personas', v: p ? { ...p } : { d: 'preste', c: 'PEN', f: hoy() }, del: p && (() => quita(p, 'registro')), foco: p ? '' : 'n',
      campos: [['d', '¿Qué pasó?', 'sel', { op: { preste: 'Yo presté dinero', debo: 'Me prestaron dinero' } }], ['n', 'Persona', 'txt'], ['m', 'Monto', 'num', { medio: 1 }], MON, TC, ['f', 'Fecha', 'fecha', { medio: 1 }], ['v', 'Se devuelve el (opcional)', 'fecha', { medio: 1, opc: 1 }]],
      ok({ tc, ...n }) { guardar(p?.id || 'p-' + uid(), n); if (!p) toast('Guardado.'); } });
  },
  abono(p) {
    const r = resta(p);
    form({ nom: 'abono', arg: p.id, t: (p.d === 'debo' ? 'Pago a ' : 'Pago de ') + p.n, v: { m: r, f: hoy() }, foco: 'm', campos: [['m', `Monto en ${p.c === 'USD' ? 'dólares' : 'soles'}`, 'num'], ['f', 'Fecha', 'fecha']],
      ok(n) { if (n.m > r + .005) return ['m', `Solo quedan ${plata(r, p.c)}.`]; const id = uid(); guardar(p.id, { ab: { [id]: n } }); toast('Abono registrado.', () => guardar(p.id, { ab: { [id]: null } })); } });
  },
  meta(g, pre) {
    form({ nom: 'meta', arg: g?.id, pre, t: g ? 'Editar meta' : 'Crear meta', v: g ? { ...g } : { c: 'PEN', ...pre }, foco: g ? '' : 'n', del: g && (() => quita(g, 'meta')),
      campos: [['n', '¿Para qué ahorras?', 'txt'], ['m', 'Monto', 'num', { medio: 1 }], MON, TC, ['v', 'Fecha meta (opcional)', 'fecha', { opc: 1 }]], ok({ tc, ...n }) { guardar(g?.id || 'g-' + uid(), n); if (!g) toast('Meta creada.'); } });
  },
  aporte(g) {
    form({ nom: 'aporte', arg: g.id, t: g.n, v: { f: hoy(), s: '1' }, foco: 'm', campos: [['s', 'Movimiento', 'sel', { op: { 1: 'Poner dinero', '-1': 'Sacar dinero' } }], ['m', `Monto en ${g.c === 'USD' ? 'dólares' : 'soles'}`, 'num'], ['f', 'Fecha', 'fecha']],
      ok(n) { if (n.s < 0 && n.m > juntado(g) + .005) return ['m', `En esta meta hay ${plata(juntado(g), g.c)}.`]; const id = uid(); guardar(g.id, { ap: { [id]: { m: n.m * n.s, f: n.f } } }); toast(n.s < 0 ? 'Retiro registrado.' : 'Ahorro registrado. Recuerda moverlo también a tu cuenta.', () => guardar(g.id, { ap: { [id]: null } })); } });
  },
  pres() {
    form({ nom: 'pres', t: 'Topes por mes, en soles', v: { ...cfg().pres }, campos: Object.entries(CATS).map(([k, n]) => [k, n, 'num', { opc: 1, medio: 1, min0: 1 }]), ok(n) { guardar('cfg', { pres: n }); } });
  },
  reto() {
    const r = cfg().reto;
    form({ nom: 'reto', t: 'Reto de 52 semanas', b: r ? 'Guardar' : 'Empezar', v: { b: r?.b || 1, o: r?.inv ? 'mayor' : 'menor' }, campos: [['b', 'Aumento por semana, en soles', 'num', { ayuda: 'Con S/ 1 juntas S/ 1,378 en el año; con S/ 2, el doble' }], ['o', 'Empezar por', 'sel', { op: { menor: 'El monto más chico', mayor: 'El monto más grande' } }]], ok(n) { guardar('cfg', { reto: { b: n.b, inv: n.o === 'mayor', h: r?.h || {} } }); } });
  },
  ajustes() {
    const c = cfg();
    form({ nom: 'ajustes', t: 'Ajustes', v: { tc: c.tc || '', pct: c.pct, umbral: c.umbral }, campos: [['tc', 'Tipo de cambio', 'num', { opc: 1, ayuda: 'Soles por dólar. Actualízalo cuando cambie; los gastos ya guardados conservan el suyo.' }], ['pct', 'Porcentaje de ingresos para ahorrar', 'num', { max: 100, min0: 1 }], ['umbral', 'Monto hormiga, en soles', 'num', { ayuda: 'Hasta este monto te sugiero marcar el gasto como hormiga' }]], ok(n) { guardar('cfg', n); toast('Ajustes guardados.'); } });
  }
};
const TIPO = { mov: '', loan: 'l-', pagaLoan: 'l-', tar: 't-', fijo: 'f-', pagaFijo: 'f-', pers: 'p-', abono: 'p-', meta: 'g-', aporte: 'g-' };
const doc = id => docs[id] && { id, ...docs[id] };
function quita(o, que) { const x = borrar(o.id); toast(`Se borró ${que === 'tarjeta' || que === 'meta' ? 'la' : 'el'} ${que}.`, () => guardar(o.id, x)); }

/* ---------- Copia de respaldo ---------- */
FORM.copia = () => {
  if (modo === 'demo') return toast('Sal de los datos de ejemplo para copiar los tuyos.');
  form({ nom: 'copia', t: 'Hacer una copia', b: 'Crear copia', v: {}, foco: 'k', campos: [['k', 'Crea una clave para la copia', 'clave', { ayuda: 'Al menos 10 caracteres. Anótala: sin ella, nadie puede abrir la copia.' }], ['k2', 'Repite la clave', 'clave']],
    ok(n) {
      if (n.k.length < 10) return ['k', 'Usa al menos 10 caracteres.']; if (n.k !== n.k2) return ['k2', 'Las dos claves no son iguales.'];
      LOCAL.cifra(docs, n.k).then(t => LOCAL.descarga({ filename: `hormiguita-copia-${hoy()}.json`, data: t })).then(() => { guardar('cfg', { copia: hoy() }); toast('Copia creada. Comprueba que quedó guardada en Archivos.'); }).catch(e => { if (e?.code !== 'declined') toast('No se pudo crear la copia. Intenta otra vez.'); });
    } });
};
FORM.cero = () => {
  if (modo === 'demo') return toast('Sal de los datos de ejemplo primero.');
  form({ nom: 'cero', t: 'Borrar todo', b: 'Borrar todo', v: {}, foco: 'x', campos: [['x', 'Para confirmar, escribe BORRAR', 'txt', { ayuda: 'Se borra todo lo de este equipo. Si quieres conservarlo, cierra esto y haz antes una copia de respaldo.' }]],
    ok(n) {
      if (n.x.toUpperCase() !== 'BORRAR') return ['x', 'Escribe BORRAR para confirmar.'];
      const antes = docs; cola.then(() => LOCAL.reemplaza({})).then(() => { V.tab = 'inicio'; V.mes = L.per(hoy()); V.cuts = {}; pintar(); scrollTo(0, 0); toast('Listo: la app quedó vacía.', () => LOCAL.reemplaza(antes)); }).catch(() => toast('No se pudo borrar. Intenta otra vez.'));
    } });
};
function restaura() {
  if (!listo()) return; if (modo === 'demo') return toast('Sal de los datos de ejemplo para restaurar los tuyos.');
  I = {}; $('#imp').innerHTML = `<div class="row sb"><h2 id="it">Restaurar una copia</h2><button class="txt" data-a="cierraI">Cerrar</button></div><form id="fc" novalidate><p style="grid-column:1/-1">La copia <b>reemplaza todo</b> lo que hay en este equipo.</p><label>Copia<input class="f" type="file" id="c-a" accept=".json,application/json"></label><label>Clave de la copia<input class="f" type="password" id="c-k" autocomplete="off"></label><p class="err warn" role="alert" hidden></p><div class="row"><button class="btn" type="submit">Reemplazar con la copia</button></div></form>`;
  $('#imp').showModal();
}
async function restauraYa() {
  const yo = I, f = $('#c-a').files[0]; ERR.falta = 'Elige el archivo de la copia.'; if (!f) return fallaI(yo, 'falta');
  try { const n = await LOCAL.descifra(await f.text(), $('#c-k').value), antes = docs; if (I !== yo) return; await cola; await LOCAL.reemplaza(n); cierraI(); V.tab = 'inicio'; pintar(); toast('Copia restaurada.', () => LOCAL.reemplaza(antes)); }
  catch (e) { fallaI(yo, e?.code || 'x'); }
}

/* ---------- Descargas ---------- */
async function baja(filename, data) {
  try { await dl.save({ filename, data }); toast('Archivo listo.'); }
  catch (e) { if (e?.code !== 'declined') toast('No se pudo descargar aquí. Prueba abriendo la app en el navegador.'); }
}
function csv() {
  const q = v => { let s = String(v ?? ''); if (/^[=+@\-]/.test(s) && isNaN(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  baja('hormiguita-movimientos.csv', '\ufeff' + [['Fecha', 'Tipo', 'Concepto', 'Categoría', 'Monto', 'Moneda', 'Tipo de cambio', 'Monto en soles', 'Hormiga', 'Medio de pago', 'Cuotas'], ...movs().map(x => [x.f, x.k === 'i' ? 'Ingreso' : 'Gasto', x.n, x.k === 'i' ? '' : CATS[x.cat], x.m, x.c, x.tc || '', L.r2(enSol(x)), x.h ? 'Sí' : 'No', medios()[x.p] || '', x.q || 1])].map(r => r.map(q).join(',')).join('\r\n'));
}
function ics() {
  const ev = [], te = s => String(s).replace(/[\\;,]/g, '\\$&').replace(/\n/g, ' ');
  const pon = (id, n, due, dia, anual) => {
    const R = anual ? 'FREQ=YEARLY' : 'FREQ=MONTHLY;' + (dia > 28 ? `BYMONTHDAY=${Array.from({ length: dia - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1` : 'BYMONTHDAY=' + dia);
    ev.push('BEGIN:VEVENT', `UID:${id}@hormiguita`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART;VALUE=DATE:${due.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${L.addD(due, 1).replace(/-/g, '')}`, 'RRULE:' + R, 'SUMMARY:' + te('Pagar ' + n), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + te('Mañana vence ' + n), 'TRIGGER:-PT15H', 'END:VALARM', 'END:VEVENT');
  };
  for (const l of lista('l-')) { const d = !l.tar && vencePrestamo(l); if (d) pon(l.id, l.n, d.due, l.dia); }
  for (const f of lista('f-')) { const d = venceFijo(f); if (d) pon(f.id, f.n, d.due, f.dia, f.fr === 'anual'); }
  for (const t of lista('t-')) { const x = tarjeta(t); pon(t.id, t.n, (x.pagar || x.abierto).due, t.pago); }
  baja('hormiguita-pagos.ics', ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hormiguita//ES', ...ev, 'END:VCALENDAR', ''].join('\r\n'));
}

/* ---------- Datos de ejemplo (solo cuando se piden) ---------- */
function ejemplo() {
  const D = {}, H = hoy(), at = n => L.addD(H, -n), mete = o => { const p = 'm-' + L.per(o.f); (D[p] ||= { items: {} }).items[uid() + Math.random().toString(36).slice(2, 5)] = nuevoMov(o); };
  const A = [['Café', 8.5, 'antojos', 2], ['Taxi', 12, 'transporte', 4], ['Snack', 5, 'antojos', 3], ['Delivery', 32, 'delivery', 7]];
  for (let i = 0; i < 150; i++) for (const [n, m, cat, c] of A) if ((i + n.length) % c === 0) mete({ n, m, cat, h: true, f: at(i), p: i % 3 ? 'yape' : 'efectivo' });
  for (let i = 0; i < 150; i += 7) mete({ n: 'Mercado', m: 120 + i % 4 * 9, cat: 'comida', f: at(i) });
  for (let i = 0; i < 5; i++) { const p = L.addP(L.per(H), -i); mete({ k: 'i', n: 'Sueldo', m: 3200, cat: null, f: p + '-01' }); mete({ n: 'Alquiler', m: 850, cat: 'casa', f: p + '-01', p: 'debito' }); }
  const cr = at(40);
  D['t-ej'] = { n: 'Visa', corte: 20, pago: 5, lin: 4000, tea: 60, cr };
  mete({ n: 'Zapatillas', m: 360, cat: 'compras', f: at(25), p: 't-ej', q: 3 }); mete({ n: 'Cena de cumpleaños', m: 145, cat: 'ocio', f: at(12), p: 't-ej' });
  const d1 = +L.addD(H, 4).slice(8), d2 = +L.addD(H, 9).slice(8);
  D['l-a'] = { n: 'Préstamo personal', s: 6200, c: 'PEN', cu: 390, dia: d1, tea: 32, cr: H }; D['l-b'] = { n: 'Préstamo de laptop', s: 1450, c: 'PEN', cu: 160, dia: d2, tea: 68, cr: H };
  D['f-a'] = { n: 'Internet', m: 89, c: 'PEN', fr: 'mensual', dia: d1, cat: 'casa', uso: 'si', cr: H }; D['f-b'] = { n: 'Gimnasio', m: 110, c: 'PEN', fr: 'mensual', dia: d2, cat: 'suscripciones', uso: 'poco', cr: H };
  D['p-a'] = { n: 'Lucía', d: 'preste', m: 200, c: 'PEN', f: at(20), v: L.addD(H, 10), ab: { a: { m: 50, f: at(5) } } };
  D['g-a'] = { n: 'Fondo de emergencia', m: 3000, c: 'PEN', v: L.addD(H, 240), ap: { a: { m: 450, f: at(45) }, b: { m: 250, f: H } } };
  D.cfg = { extra: 150, pres: { antojos: 200, delivery: 150, comida: 700, transporte: 180 }, reto: { b: 1, inv: false, h: { s1: true, s2: true, s3: true } } };
  return D;
}

/* ---------- Estados de cuenta ---------- */
let I = null;
const TX = { gasto: 'Gasto', ingreso: 'Ingreso', pago_tarjeta: 'Pago de tarjeta', traspaso: 'Entre tus cuentas', devolucion: 'Devolución', prestamo: 'Cuota de préstamo', desembolso: 'Préstamo o compra de deuda sin número de cuota' };
const cuenta = t => ['gasto', 'ingreso', 'prestamo'].includes(t);
const ERR = { clave: 'Este PDF tiene clave. Escríbela aquí; se usa solo en tu dispositivo y no se guarda.', clave_mal: 'Esa clave no abre el PDF. Revisa el correo de tu banco: suele indicar cuál es.', xls_clave: 'Este Excel tiene clave. Guárdalo sin clave, o sube el PDF.', archivo: 'No se pudo abrir el archivo. Descárgalo otra vez desde tu banco y vuelve a subirlo.', tipo: 'Sube un PDF, Excel o CSV.', lib: 'No cargó el lector de archivos. Revisa tu conexión e intenta otra vez.', vacio: 'El archivo no tiene texto que se pueda leer; parece una foto o un escaneo. Descarga el PDF original desde la web o app de tu banco.', nada: 'No encontré movimientos en este archivo. ¿Es un estado de cuenta?',
  copia: 'Este archivo no es una copia de Hormiguita.', copia_clave: 'La clave no es correcta, o el archivo está dañado.' };
const cierraI = () => { I?.ctl?.abort(); I = null; $('#imp').close(); $('#imp').innerHTML = ''; };
function subir() {
  if (!listo()) return;
  I = { p: 'debito' }; const d = $('#imp');
  d.innerHTML = `<div class="row sb"><h2 id="it">Subir estado de cuenta</h2><button class="txt" data-a="cierraI">Cerrar</button></div>
    ${`<form id="fi" novalidate><label>Archivo<small>PDF, Excel o CSV de tu banco o billetera</small><input class="f" type="file" id="i-a" accept=".pdf,.csv,.txt,.xls,.xlsx"></label>
    <label>¿De qué es?<select class="f" id="i-p"><option value="">Elige una opción</option>${opcI('')}</select><small>Si agregas tu tarjeta en Pagos, Tarjetas, también calculo cuánto te toca pagar.</small></label>
    <label id="i-kl" hidden>Clave del PDF<input class="f" type="password" id="i-k" autocomplete="off"></label>
    <p class="err warn" role="alert" hidden></p><p class="full sm" id="i-e" role="status" style="grid-column:1/-1"></p><div class="row"><button class="btn" type="submit">Leer movimientos</button></div>
    <p class="soft sm" style="grid-column:1/-1">La lectura se hace en este equipo, sin internet: el archivo no se envía ni se guarda. Los movimientos que apruebes quedan solo en este equipo.</p></form>`}`;
  if (!d.open) d.showModal();
}
const opcI = p => Object.entries({ debito: 'Cuenta o tarjeta de débito', yape: 'Yape o Plin', ...Object.fromEntries(lista('t-').map(t => [t.id, 'Crédito: ' + t.n])), credito: lista('t-').length ? 'Otra tarjeta de crédito' : 'Tarjeta de crédito' }).map(([k, v]) => `<option value="${esc(k)}" ${k === p ? 'selected' : ''}>${esc(v)}</option>`).join('');
const fallaI = (yo, c) => {
  if (I !== yo) return; const e = $('#imp .err'); if (!e) return;
  e.textContent = ERR[c] || 'Se cortó la lectura. No se guardó nada; intenta otra vez.'; e.hidden = false;
  if ($('#fi')) { $('#i-e').textContent = ''; $('#fi [type=submit]').disabled = false; if (/^clave/.test(c)) { $('#i-kl').hidden = false; $('#i-k').focus(); } }
};
async function leeArchivo() {
  const yo = I, file = $('#i-a').files[0], k = $('#i-k').value; ERR.falta = 'Elige un archivo.'; if (!file) return fallaI(yo, 'falta');
  ERR.deque = 'Elige de qué es el archivo: así sé qué es gasto y qué es ingreso.'; if (!$('#i-p').value) return fallaI(yo, 'deque');
  $('#fi .err').hidden = true; $('#fi [type=submit]').disabled = true; $('#i-e').textContent = 'Leyendo en tu dispositivo…'; yo.p = $('#i-p').value;
  try {
    const d = yo.doc = await IMP.texto(file, k); if (I !== yo) return;
    if (d.lineas.join('').trim().length < 40) throw { code: 'vacio' };
    if (!esCred(yo) && LECTOR.esCredito(d.filas)) { yo.p = 'credito'; yo.auto = true; }
    interpreta(yo);
  } catch (e) { fallaI(yo, e?.code || 'x'); }
}
function interpreta(yo) {
  const d = yo.doc, x = LECTOR.lee(d.filas, { tarjeta: esCred(yo), hoy: hoy(), umbral: cfg().umbral, tabla: d.tabla });
  const filas = IMP.limpia(x, '', { cats: CATS, hoy: hoy(), corte: x.corte }); filas.forEach(r => r.visto = true); yo.dudas = x.dudas;
  if (!filas.length) throw { code: 'nada' };
  prepara(filas, yo);
}
// Compras de tarjeta que antes se guardaron como ingreso, y pagos de tarjeta guardados como gasto
function malGuardados(filas, G) {
  const libres = G.filter(g => ['debito', 'yape'].includes(g.p) && !g.r), out = [], k = s => IMP.clave(String(s).replace(/ \(cuota .*$/, ''));
  for (const r of filas) {
    const mal = r.t === 'gasto' || r.t === 'prestamo' ? 'i' : r.t === 'pago_tarjeta' ? 'g' : ''; if (!mal) continue;
    const i = libres.findIndex(g => g.k === mal && g.c === r.c && Math.abs(g.m - r.m) < .005 && (g.f === r.f || r.cu) && k(g.n) === k(r.n));
    if (i > -1) out.push(...libres.splice(i, 1));
  }
  return out;
}
function prepara(filas, yo) {
  const mal = yo.mal = esCred(yo) ? malGuardados(filas, movs()) : [], mon = yo.mon = esCred(yo) ? malMoneda(filas) : [], G = movs().filter(x => !mal.includes(x)).map(x => { const c = mon.find(o => o.x === x); return c ? { ...x, c: c.c } : x; });
  IMP.repetidos(filas, G);
  const tj = esTar(yo) && doc(yo.p), enC = tj ? G.filter(x => x.p === yo.p && x.q > 1) : [];
  const usados = new Set();
  filas.forEach(r => {
    r.t0 = r.t; const g = r.t === 'gasto' && (recuerda(r.o) || recuerda(r.n)); if (g) { r.cat = g.cat; r.h = g.h; r.mem = true; }
    if (r.cu && enC.some(x => x.c === r.c && Math.abs(L.cuotaDe(x.m, x.q, x.si === false ? tj.tea : 0) - r.m) < .06)) r.rep = true;
    if (esCred(yo)) deudaTar(r, usados, yo); else if (!r.rep) r.r = enlaza(r, usados);
    if (r.t === 'gasto' && !r.r && !r.nueva && (r.pd = personaDe(r))) { r.cat = 'deudas'; r.h = false; r.mem = true; } r.pd0 = r.pd;
    r.ok = cuenta(r.t) && !r.rep && r.visto; r.cat0 = r.cat; r.h0 = r.h;
  });
  filas.sort((a, b) => a.f < b.f ? 1 : -1); yo.filas = filas; yo.tc = cfg().tc || ''; revisa();
}
// Cuotas que antes se guardaron con la moneda equivocada. Si tú fijaste la moneda del préstamo, esa manda
const nomDeu = s => claveN(s), otraMon = (l, r) => l.tar && l.c !== r.c && l.nt === r.cuN[1] && nomDeu(l.n0 || l.n) === nomDeu(r.n) && Math.abs(l.cu - r.m) <= l.cu * .02;
function malMoneda(filas) {
  const out = [];
  for (const r of filas) if (r.cuN && ['gasto', 'prestamo'].includes(r.t)) {
    const l = lista('l-').find(l => otraMon(l, r)); if (l?.cF) { r.c = l.c; continue; }
    const x = movs().find(g => g.k === 'g' && g.c !== r.c && Math.abs(g.m - r.m) < .005 && nomDeu(g.n) === nomDeu(r.n) && Math.abs(L.days(g.f, r.f)) <= 3 && !out.some(o => o.x === g)); if (x) out.push({ x, c: r.c });
  }
  return out;
}
// Préstamo o compra de deuda dentro de la tarjeta: lo une con el que ya tienes, o propone guardarlo
function deudaTar(r, usados, yo) {
  if (!r.cuN || !['gasto', 'prestamo'].includes(r.t)) { if (!r.rep) r.r = enlaza(r, usados); return; }
  const [n, N] = r.cuN, k = claveN(r.n), dif = l => Math.abs(l.cu - r.m) / l.cu;
  const l = lista('l-').filter(l => l.tar && !usados.has(l.id) && (l.c === r.c || otraMon(l, r)) && l.nt === N && (l.tar === yo.p || l.tar === 'credito' || yo.p === 'credito') && (claveN(l.n0 || l.n) === k ? dif(l) <= .35 : r.t === 'prestamo' && dif(l) <= .05)).sort((a, b) => dif(a) - dif(b))[0];
  if (!l) { r.nueva = true; r.deu = r.t === 'prestamo'; r.auto = r.deu; return; }
  usados.add(l.id); r.monL = l.c !== r.c; r.t = 'prestamo'; r.cat = 'deudas'; r.h = false; r.lo = l.id;
  if (pagosDe('loan', l.id).some(x => x.r.cuo === n)) r.rep = true;
  else if (!r.rep && n > cuotaAct(l)) r.r = { t: 'loan', id: l.id, per: L.per(r.f), cap: Math.max(0, L.r2(saldo(l) - saldoTras(l, n))), cuo: n };
}
const deudaDe = r => ({ n: r.n.replace(/ \(cuota .*$/, ''), n0: r.n.replace(/ \(cuota .*$/, ''), c: r.c, cu: r.m, tea: r.tea || 0, nt: r.cuN[1], tar: I.p, dia: docs[I.p]?.pago || +r.f.slice(8), cr: hoy() });
const casillaDeu = (r, i) => { const [n, N] = r.cuN, q = N - n; return `<label class="ck" style="margin-top:8px"><input type="checkbox" id="i-d${i}" data-i="${i}" data-c="deu" ${r.deu ? 'checked' : ''}><span>${r.auto ? `<b>${esc(r.n.replace(/ \(cuota .*$/, ''))}</b>` : 'Es un préstamo o compra de deuda'}<small>${r.auto ? '' : 'Guardarlo en Pagos: '}Cuota ${n} de ${N}, ${q ? (q === 1 ? 'falta 1' : 'faltan ' + q) : 'es la última'}. ${plata(r.m, r.c)} al mes${r.tea ? `, TEA ${r.tea}%` : ''}</small></span></label>`; };
// El botón para corregir la moneda de una fila leída
const NM = { PEN: 'soles', USD: 'dólares' }, botMon = (r, i) => `<button type="button" class="chip" data-a="monI" data-id="${i}">Está en ${NM[r.c === 'USD' ? 'PEN' : 'USD']}</button>`;
function cambiaMon(i) {
  const r = I.filas[i], y = $('#imp').scrollTop, tc = $('#i-tc'); if (tc) I.tc = tc.value;
  r.c = r.c === 'USD' ? 'PEN' : 'USD'; I.mon = (I.mon || []).filter(o => o.r !== r);
  if (r.cuN && esCred(I) && (r.lo || r.nueva)) {
    const deu = r.deu; r.t = r.t0; Object.assign(r, { r: null, lo: null, nueva: false, deu: false, auto: false, monL: false, rep: false });
    const x = movs().find(g => g.k === 'g' && Math.abs(g.m - r.m) < .005 && nomDeu(g.n) === nomDeu(r.n) && Math.abs(L.days(g.f, r.f)) <= 3);
    if (x) { r.rep = true; if (x.c !== r.c) I.mon.push({ x, c: r.c, r }); }
    deudaTar(r, new Set(I.filas.filter(o => o !== r && o.lo).map(o => o.lo)), I); if (r.nueva) r.deu = deu || r.auto; r.ok = cuenta(r.t) && !r.rep;
  }
  revisa(); $('#imp').scrollTop = y;
}
// Une una cuota o pago fijo del banco con lo que ya tienes en Pagos
function enlaza(r, usados) {
  if (r.t === 'ingreso' || !cuenta(r.t)) return null;
  const pal = IMP.clave(r.o + ' ' + r.n);
  if (r.t === 'prestamo') { const l = lista('l-').find(l => { const d = vencePrestamo(l); return d && !l.tar && !usados.has(l.id) && l.c === r.c && Math.abs(l.cu - r.m) <= l.cu * .03 && r.f >= l.cr && Math.abs(L.days(r.f, d.due)) < 21; });
    if (l) { usados.add(l.id); const s = saldo(l); return { t: 'loan', id: l.id, per: vencePrestamo(l).per, cap: L.r2(Math.min(s, r.m - s * L.tem(l.tea))) }; } }
  if (r.t === 'desembolso') return null;
  const f = lista('f-').find(f => { const d = venceFijo(f), w = IMP.clave(f.n).split(' ').find(w => w.length > 3); return d && w && !usados.has(f.id) && f.c === r.c && Math.abs(f.m - r.m) <= f.m * .1 && pal.includes(w) && r.f >= f.cr && Math.abs(L.days(r.f, d.due)) < 21; });
  if (f) { usados.add(f.id); r.cat = f.cat; return { t: 'fijo', id: f.id, per: venceFijo(f).per }; }
  return null;
}
const filaI = (r, i) => `<li><label class="ck"><input type="checkbox" id="i-c${i}" data-i="${i}" data-c="ok" ${r.ok ? 'checked' : ''}><span><b>${esc(r.n)}</b><small>${fecha(r.f)}${r.t !== 'gasto' ? ', ' + TX[r.t].toLowerCase() : ''}${r.r ? ', paga ' + esc(docs[r.r.id]?.n) : ''}${r.rep ? ', ya lo tienes registrado' : ''}${r.mem ? ', categoría como la última vez' : ''}</small>${r.visto ? '' : '<small class="warn">No encontré este monto en el archivo. Revísalo.</small>'}</span></label><span class="amt ${r.t === 'ingreso' ? 'good' : ''}">${r.t === 'ingreso' ? '+ ' : ''}${plata(r.m, r.c)}</span>${r.t === 'gasto' ? `<div class="full row"><select class="f" style="flex:1 1 150px;width:auto" id="i-s${i}" data-i="${i}" data-c="cat" aria-label="Categoría de ${esc(r.n)}">${Object.entries(CATS).map(([k, v]) => `<option value="${k}" ${!r.pd && k === r.cat ? 'selected' : ''}>${v}</option>`).join('')}${leDebo(r.pd).length ? `<optgroup label="Paga una deuda">${leDebo(r.pd).map(p => `<option value="${p.id}" ${p.id === r.pd ? 'selected' : ''}>Pago a ${esc(p.n)}</option>`).join('')}</optgroup>` : ''}</select><button type="button" class="chip" data-a="hormI" data-id="${i}" aria-pressed="${r.h}">Hormiga</button></div>${r.c === 'USD' ? `<div class="full">${botMon(r, i)}</div>` : ''}${r.nueva && !r.auto ? `<div class="full">${casillaDeu(r, i)}</div>` : ''}` : ''}</li>`;
function revisa() {
  const F = I.filas.map((r, i) => [r, i]), nu = F.filter(([r]) => cuenta(r.t) && !r.rep), no = F.filter(([r]) => !cuenta(r.t) || r.rep), deudas = F.filter(([r]) => r.auto || r.lo), ing = F.filter(([r]) => r.t === 'ingreso').length, usd = F.some(([r]) => r.c === 'USD');
  $('#imp').innerHTML = `<div class="row sb"><h2 id="it">Revisa antes de guardar</h2><button class="txt" data-a="cierraI">Cancelar</button></div>
    <form id="fr" novalidate style="display:block"><label style="margin-bottom:12px">Lo leí como<select class="f" id="i-p2">${opcI(I.p)}</select>${I.auto ? '<small>Este archivo parece de una tarjeta de crédito. Si no lo es, cámbialo aquí.</small>' : ''}</label>
    ${!esCred(I) && ing > 2 && ing > F.length / 2 ? '<p class="warn" style="margin-bottom:12px">Casi todo salió como ingreso. Si es de una tarjeta de crédito, cámbialo arriba.</p>' : ''}
    ${I.mal.length ? `<p class="warn" style="margin-bottom:12px">Al guardar, quitaré ${I.mal.length === 1 ? 'un movimiento que antes se guardó mal' : I.mal.length + ' movimientos que antes se guardaron mal'}: ${I.mal.map(x => `${esc(x.n)} (${x.k === 'i' ? 'como ingreso' : 'como gasto'}, ${plata(x.m, x.c)})`).join('; ')}.</p>` : ''}
    ${deudas.length ? `<div class="panel" style="margin-bottom:12px"><h3>Préstamos en esta tarjeta</h3>${deudas.map(([r, i]) => r.lo ? `<p style="margin-top:8px"><b>${esc(docs[r.lo].n)}</b><br><span class="sm">${r.r ? 'Avanza a la cuota' : 'Ya tenías la cuota'} ${r.cuN[0]} de ${r.cuN[1]}. ${plata(r.m, r.c)}${r.monL ? `. <b>Corregiré la moneda a ${NM[r.c]}</b>` : ''}</span></p>${botMon(r, i)}` : casillaDeu(r, i) + botMon(r, i)).join('')}<p class="soft sm" style="margin-top:8px">Los marcados se guardan en Pagos, Préstamos.</p></div>` : ''}
    ${I.mon?.length ? `<p class="warn" style="margin-bottom:12px">Al guardar, corregiré la moneda de: ${I.mon.map(o => `${esc(o.x.n)} (a ${NM[o.c]})`).join('; ')}.</p>` : ''}
    <p>Compara estos totales con los de tu estado de cuenta: salieron <b>${tot(F, 'g')}</b> y entraron <b>${tot(F, 'i')}</b>.</p>
    ${usd ? `<label style="margin-top:12px">Tipo de cambio<small>Soles por dólar</small><input class="f" id="i-tc" inputmode="decimal" autocomplete="off" value="${esc(I.tc)}"></label>` : ''}
    ${nu.length ? `<ul class="l">${nu.map(x => filaI(...x)).join('')}</ul>` : '<p style="margin-block:14px"><b>No hay movimientos nuevos.</b></p>'}
    ${no.length ? `<details><summary style="min-height:44px;padding-block:10px;font-weight:600;cursor:pointer">No se sumarán: ${no.length}</summary><p class="soft sm">Repetidos, pagos de tarjeta, traspasos entre tus cuentas y devoluciones. Marca uno si sí debe contar.</p><ul class="l">${no.map(x => filaI(...x)).join('')}</ul></details>` : ''}
    ${I.dudas?.length ? `<p class="warn">${I.dudas.length === 1 ? 'Una línea que no pude leer. Si es un gasto, regístralo' : I.dudas.length + ' líneas que no pude leer. Si alguna es un gasto, regístrala'} a mano:</p><ul class="l">${I.dudas.slice(0, 20).map(d => `<li><span class="full sm">${esc(d.slice(0, 140))}</span></li>`).join('')}</ul>` : ''}

    <div class="pie"><p class="sm" id="i-av" role="status" style="margin-bottom:8px" hidden></p><p class="err warn" role="alert" hidden></p><button class="btn" type="submit" id="i-g"></button></div></form>`;
  boton(); $('#imp').scrollTop = 0;
}
const tot = (F, k) => { const s = c => F.filter(([r]) => r.c === c && ((k === 'i') === (r.t === 'ingreso' || r.t === 'devolucion' || (r.t === 'pago_tarjeta' && esCred(I))))).reduce((t, [r]) => t + r.m, 0), a = s('PEN'), b = s('USD'); return plata(L.r2(a)) + (b ? ' y ' + plata(L.r2(b), 'USD') : ''); };
function boton() { const n = I.filas.filter(r => r.ok).length, d = I.filas.some(r => r.deu), c = I.mal?.length, o = I.mon?.length || I.filas.some(r => r.monL), b = $('#i-g'); b.disabled = !n && !d && !c && !o; b.style.opacity = b.disabled ? .5 : 1; b.textContent = !n && !d && !c && o ? 'Corregir la moneda' : !n && d ? 'Guardar préstamos en Pagos' : !n && c ? `Quitar ${c === 1 ? 'el movimiento mal guardado' : `los ${c} mal guardados`}` : n ? `Guardar ${n} ${n === 1 ? 'movimiento' : 'movimientos'}` : 'Marca alguno para guardar'; }
function guardaI() {
  const ok = I.filas.filter(r => r.ok); let tc = null; const deu = I.filas.filter(r => r.deu); const monL = I.filas.filter(r => r.monL), monM = I.mon || []; if (!ok.length && !deu.length && !I.mal?.length && !monL.length && !monM.length) return;
  if (ok.some(r => r.c === 'USD') || monM.some(o => o.c === 'USD')) { tc = L.num($('#i-tc').value); if (!(tc > 0)) { const e = $('#fr .err'); e.textContent = 'Escribe el tipo de cambio para los movimientos en dólares.'; e.hidden = false; $('#i-tc').focus(); return; } }
  const M = {}, reg = {}, ts = Date.now(), nuevos = [];
  const monAntes = monL.map(r => [r.lo, docs[r.lo].c, !!docs[r.lo].cF]); for (const r of monL) guardar(r.lo, { c: r.c });
  for (const o of monM) guardar('m-' + L.per(o.x.f), { items: { [o.x.id]: { c: o.c, tc: o.c === 'USD' ? tc : null } } });
  deu.forEach((r, i) => {
    const id = 'l-' + uid() + i.toString(36), l = deudaDe(r), n = r.cuN[0], cn = r.ok ? n - 1 : n; l.cn = cn; l.s = saldoTras(l, cn);
    r.cat = 'deudas'; r.h = false; if (r.ok) r.r = { t: 'loan', id, per: L.per(r.f), cap: L.r2(l.s - saldoTras(l, n)), cuo: n };
    if (l.s > 0) { guardar(id, l); nuevos.push(id); } else r.r = null;
  });
  ok.forEach((r, i) => {
    (M['m-' + L.per(r.f)] ||= {})[uid() + i.toString(36)] = nuevoMov({ k: r.t === 'ingreso' ? 'i' : 'g', n: r.n, m: r.m, c: r.c, tc: r.c === 'USD' ? tc : null, cat: r.t === 'ingreso' ? null : r.cat, h: r.t === 'gasto' && r.h, f: r.f, p: I.p === 'debito' && /yape|plin/i.test(r.o) ? 'yape' : I.p, r: r.r || (r.pd && r.t === 'gasto' ? { t: 'pers', id: r.pd } : null), ts: ts - i });
    const k = IMP.clave(r.o); if (r.t === 'gasto' && !r.deu && !r.pd && !r.pd0 && k.length > 2 && (r.cat !== r.cat0 || r.h !== r.h0)) reg[k] = { cat: r.cat, h: r.h, t: ts };
  });
  const c = { ...(tc ? { tc } : {}), ...(Object.keys(reg).length ? { reglas: reg } : {}) };
  if (Object.keys(c).length) guardar('cfg', c);
  // Si ya habías anotado ese abono a mano, el movimiento del banco lo reemplaza
  const abs = [];
  for (const r of ok) if (r.t === 'gasto' && !r.r) {
    if (r.pd0 && r.pd0 !== r.pd) recuerdaP(r.pd0, r.o, null);
    if (r.pd && docs[r.pd]) { const p = doc(r.pd), a = abIgual(p, r); if (a) { abs.push([p.id, a, p.ab[a]]); guardar(p.id, { ab: { [a]: null } }); } recuerdaP(r.pd, r.o, r.m); }
  }
  const mal = I.mal || []; for (const x of mal) guardar('m-' + L.per(x.f), { items: { [x.id]: null } });
  for (const id in M) guardar(id, { items: M[id] });
  if (ok.length || mal.length) { V.mes = L.per((ok[0] || mal[0]).f); V.tab = 'gastos'; } else { V.tab = 'pagos'; V.sub = 'prestamos'; }
  cierraI(); pintar(); scrollTo(0, 0);
  toast(!ok.length && !nuevos.length && !mal.length ? 'Listo: corregí la moneda.' : !ok.length && !nuevos.length ? `Listo: quité ${mal.length === 1 ? 'un movimiento mal guardado' : mal.length + ' movimientos mal guardados'}.` : `Listo: ${ok.length} ${ok.length === 1 ? 'movimiento guardado' : 'movimientos guardados'}${nuevos.length ? ` y ${nuevos.length === 1 ? 'un préstamo' : nuevos.length + ' préstamos'} en Pagos` : ''}.`, () => { nuevos.forEach(borrar); for (const [id, c, cF] of monAntes) guardar(id, { c, cF }); for (const o of monM) guardar('m-' + L.per(o.x.f), { items: { [o.x.id]: limpio(o.x) } }); for (const [p, k, a] of abs) guardar(p, { ab: { [k]: a } }); for (const id in M) guardar(id, { items: Object.fromEntries(Object.keys(M[id]).map(k => [k, null])) }); for (const x of mal) ponMov(x.id, limpio(x)); });
}
$('#imp').addEventListener('close', () => { I?.ctl?.abort(); I = null; });
$('#imp').addEventListener('change', e => { if (e.target.id === 'i-p2') { I.p = e.target.value; I.auto = false; try { interpreta(I); } catch { toast('No pude leerlo así. Prueba con otra opción.'); } return; } const t = e.target, r = I?.filas?.[t.dataset.i]; if (!r) return; if (t.dataset.c === 'ok') { r.ok = t.checked; boton(); } else if (t.dataset.c === 'deu') { r.deu = t.checked; boton(); } else if (t.value.startsWith('p-')) { r.pd = t.value; r.cat = 'deudas'; r.h = false; r.toc = true; $(`#imp [data-a=hormI][data-id="${t.dataset.i}"]`)?.setAttribute('aria-pressed', false); const a = $('#i-av'); a.hidden = false; a.textContent = `Se descontará de lo que le debes a ${docs[r.pd].n}.`; }
  else { r.pd = null; r.cat = t.value; r.toc = true; contagia(r); } });
// Lo que cambias en una fila se aplica a las otras del mismo comercio que no hayas tocado
function contagia(r) {
  const k = claveN(r.o); let n = 0;
  I.filas.forEach((o, i) => { if (o === r || o.toc || o.pd || o.t !== 'gasto' || o.cat === r.cat || o.r) return; const j = claveN(o.o); if (j !== k && !mismaMarca(k, j)) return; o.cat = r.cat; n++; const s = $('#i-s' + i); if (s) s.value = r.cat; });
  const a = $('#i-av'); a.hidden = !n; a.textContent = n ? `También cambié ${n === 1 ? 'otro movimiento' : `otros ${n} movimientos`} del mismo comercio.` : '';
}

/* ---------- Acciones ---------- */
const A = {
  tab(id) { V.tab = id; pintar(); scrollTo(0, 0); }, sub(id) { V.sub = id; pintar(); }, mes(n) { V.mes = L.addP(V.mes, +n); pintar(); }, solo() { V.solo = !V.solo; pintar(); }, met(id) { V.met = id; pintar(); },
  nuevo(id) { const [n, cat] = (id || '').split('|'); FORM.mov(null, n ? { n, cat, h: true } : {}); }, ingreso() { FORM.mov(null, { k: 'i', n: 'Sueldo', cat: null }); },
  rapido(id) { if (!listo()) return; const x = movs().find(m => m.id === id); if (!x) return; const i = uid(), f = hoy(); ponMov(i, { ...limpio(x), tc: x.c === 'USD' ? cfg().tc || x.tc : null, q: 1, si: true, r: null, f, ts: Date.now() }); toast(`${x.n}, ${plata(x.m, x.c)}. Una hormiga más.`, () => guardar('m-' + L.per(f), { items: { [i]: null } })); },
  editaMov(id) { const x = movs().find(m => m.id === id); if (x) FORM.mov(x); },
  pagaTar(id) { if (!listo()) return; const t = doc(id), d = t && tarjeta(t).pagar; if (d) { guardar(id, { pag: { [d.per]: true } }); toast(`${t.n}: marcaste ${plata(d.m)} como pagado.`, () => guardar(id, { pag: { [d.per]: false } })); } },
  metaHormiga(m) { FORM.meta(null, { n: 'Ahorro hormiga', m: m * 12, v: L.addD(hoy(), 365) }); },
  sem(k) { if (listo()) guardar('cfg', { reto: { h: { ['s' + k]: !cfg().reto.h?.['s' + k] } } }); },
  monI(i) { cambiaMon(+i); }, actualiza() { buscaVersion(true); }, recarga() { location.reload(); },
  importar() { subir(); }, restaura() { restaura(); }, cierraI() { cierraI(); }, hormI(i) { const r = I.filas[i]; r.h = !r.h; $(`#imp [data-a=hormI][data-id="${i}"]`).setAttribute('aria-pressed', r.h); },
  cierra() { cerrar(); }, borraF() { const f = F.del; cerrar(); f(); }, csv, ics,
  demo() { if (!listo()) return; real = { docs, modo }; modo = 'demo'; docs = ejemplo(); pintar(); scrollTo(0, 0); }, salir() { modo = real.modo; docs = real.docs; if (ultimo) aplicar(ultimo); else pintar(); scrollTo(0, 0); }
};
for (const k of ['loan', 'pagaLoan', 'tar', 'fijo', 'pagaFijo', 'pers', 'abono', 'meta', 'aporte']) A[k] = id => { const o = id ? doc(id) : null; if (!id || o) FORM[k](o); };
for (const k of ['pres', 'reto', 'ajustes', 'copia', 'cero']) A[k] = () => FORM[k]();
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) A[b.dataset.a](b.dataset.id); });
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'fi') leeArchivo(); else if (e.target.id === 'fr') guardaI(); else if (e.target.id === 'fc') restauraYa(); else if (F) enviar(); });
$('#dlg').addEventListener('close', () => { F = null; });
$('#dlg').addEventListener('input', e => {
  if (!F) return; visibles();
  if (e.target.id === 'f-h') F.hTocado = true;
  if (e.target.id === 'f-cat') F.catTocado = true;
  if (e.target.id === 'f-pd') F.pdTocado = true;
  if (F.nom === 'mov' && !F.arg && !F.pdTocado && $('#f-pd') && ['f-n', 'f-m', 'f-f'].includes(e.target.id)) { const v = leer(); $('#f-pd').value = personaDe({ n: v.n, m: L.num(v.m), f: v.f }) || ''; }
  if (F.nom === 'mov' && e.target.id === 'f-n' && !F.catTocado && $('#f-cat')) { F.mem = recuerda(e.target.value); $('#f-cat').value = F.mem?.cat || LECTOR.cat(e.target.value); }
  if (F.nom === 'mov' && !F.hTocado && $('#f-h')) $('#f-h').checked = F.mem && !F.catTocado ? F.mem.h : !!sugiere(leer());
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { V.q = t.value; $('#lista').innerHTML = vistas.listaG(); }
  if (t.id === 'extra') { arrastra = true; $('#exo').textContent = sol(+t.value); $('#plan').innerHTML = vistas.plan(+t.value); }
  if (t.dataset?.cut !== undefined) { arrastra = true; V.cuts[t.dataset.cut] = +t.value; $('#cuts').innerHTML = vistas.cortes(); }
});
document.addEventListener('change', e => {
  if (e.target.type !== 'range') return; arrastra = false;
  if (e.target.id === 'extra' && listo()) guardar('cfg', { extra: +e.target.value });
});
const ro = new ResizeObserver(hormigas); ro.observe(document.body);
let diaVisto = hoy(); document.addEventListener('visibilitychange', () => { if (!document.hidden && hoy() !== diaVisto) { if (V.mes === L.per(diaVisto)) V.mes = L.per(hoy()); diaVisto = hoy(); pintar(); } });

/* ---------- Arranque ---------- */
function conecta() {
  LOCAL.col.onSnapshot(s => {
    if (modo === 'demo') { ultimo = s; return; }
    if (modo === 'carga') { modo = 'db'; aplicar(s); navigator.storage?.persist?.().catch(() => {}); return; }
    if (pend) ultimo = s; else aplicar(s);
  }, () => { modo = 'mem'; pintar(); });
}
pintar(); conecta();
// Versión nueva: se descarga sola y se aplica apenas no haya nada a medio llenar
let hayNueva = false;
function aplicaVersion() { if (hayNueva && !pend && !$('#dlg').open && !$('#imp').open) location.reload(); }
async function buscaVersion(avisa) {
  try {
    const r = await navigator.serviceWorker.getRegistration(); if (!r) throw 0;
    if (avisa) toast('Buscando…'); await r.update();
    if (avisa && !r.installing && !r.waiting && !hayNueva) toast(`Ya tienes la última versión (${VERSION}).`); else if (avisa) toast('Descargando la versión nueva. La app se abrirá de nuevo sola.');
  } catch { if (avisa) toast('No se pudo buscar. Revisa tu conexión e intenta otra vez.'); }
}
if ('serviceWorker' in navigator) {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!habia) return; hayNueva = true; aplicaVersion(); });
  navigator.serviceWorker.register('sw.js').catch(() => {});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) buscaVersion(false); });
  for (const d of ['#dlg', '#imp']) $(d).addEventListener('close', () => setTimeout(aplicaVersion, 7000));
}
}
