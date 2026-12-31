// Lee movimientos con reglas fijas, sin IA y sin red.
// Entrada: filas de palabras con posición [{s, x, x2}]. Sirve para PDF (x real) y tablas (x = columna).
const LECTOR = (() => {
  const sin = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const MES = { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, set: 9, sep: 9, oct: 10, nov: 11, dic: 12, dec: 12 };
  const M = '(ene|jan|feb|mar|abr|apr|may|jun|jul|ago|aug|set|sep|oct|nov|dic|dec)[a-z]*\\.?';
  const RF = new RegExp(`^(?:(\\d{4})-(\\d{1,2})-(\\d{1,2})|(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4}|\\d{2})|(\\d{1,2})\\s?[-/ ]?\\s?${M}(?:\\s?[-/ ]\\s?(\\d{4}|\\d{2}))?|(\\d{1,2})[/-](\\d{1,2}))(?:[ T]+\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\s?[ap]\\.?\\s?m\\.?)?)?(?=\\s|$)`);
  function fecha(t) {
    const m = RF.exec(sin(t)); if (!m) return null;
    const y4 = y => y ? (y.length === 2 ? 2000 + +y : +y) : null;
    const [y, mo, d] = m[1] ? [+m[1], +m[2], +m[3]] : m[4] ? [y4(m[6]), +m[5], +m[4]] : m[7] ? [y4(m[9]), MES[m[8]], +m[7]] : [null, +m[11], +m[10]];
    return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? { y, mo, d, n: m[0].length } : null;
  }
  const RM = /^([-+(])?(s\/\.?|us\$|\$)?([-+])?(\d{1,3}(?:,\d{3})+\.\d{2}|\d{1,3}(?:\.\d{3})+,\d{2}|\d+[.,]\d{2}|\.\d{2})(\)|-|\+)?$/i;
  function monto(s, suelto) {
    let m = RM.exec(s); if (!m && suelto) { const k = /^([-+(])?\s*(s\/\.?|us\$|\$)?\s*([-+])?\s*(\d[\d.,]*)\s*(\)|-)?$/i.exec(s); if (k) m = k; }
    if (!m) return null; const v = L.num(m[4]); if (!isFinite(v)) return null;
    return { v, neg: m[1] === '-' || m[1] === '(' || m[3] === '-' || m[5] === '-', usd: /\$/.test(m[2] || '') };
  }
  const COL = [['sale', /^(cargos?|debe|debitos?|retiros?|salidas?|egresos?)$/], ['entra', /^(abonos?|haber|creditos?|depositos?|ingresos?|entradas?)$/], ['saldo', /^saldo$/], ['pen', /^(soles|s\/\.?|mn|m\.n\.)$/], ['usd', /^(dolares|us\$|usd|\$|me|m\.e\.)$/], ['monto', /^(importe|monto|valor)$/], ['mon', /^moneda$/], ['fecha', /^fechas?$/], ['desc', /^(descripcion|concepto|detalle|movimientos?|establecimiento|comercio|consumos?|operacion)$/], ['tipo', /^tipo$/]];
  const DIN = ['sale', 'entra', 'saldo', 'pen', 'usd', 'monto'];
  function cabecera(f) {
    // «Tarjeta de crédito» en un título no es la columna «Crédito»
    const tit = i => /^creditos?\W*$/.test(sin(f[i].s)) && /\b(tarjetas?|lineas?)( de)?$/.test(sin(f.slice(Math.max(0, i - 2), i).map(w => w.s).join(' ')));
    const c = []; for (const [i, w] of f.entries()) if (!tit(i)) for (const p of sin(w.s).split(/[\s/|()*:]+(?=\S)|[*:)]+$/).concat(/^s\/\.?$/i.test(w.s) ? ['s/'] : [])) for (const [k, r] of COL) if (p && r.test(p) && !c.some(o => o.k === k && o.x === w.x)) c.push({ k, x: w.x, x2: w.x2 });
    return c;
  }
  const NO = /\b(saldo (anterior|inicial|final|al|contable|disponible|deudor)|sub ?total|total (de|del|cargos|abonos|facturado|a pagar|general|soles|dolares|mes)|totales|pago (minimo|total|del mes)|linea de credito|ultimo dia de pago|fecha (de )?(corte|cierre|pago|vencimiento))\b/;
  const CATS = [['delivery', /rappi|pedidos ?ya|didi ?food|uber ?eats/], ['suscripciones', /netflix|spotify|disney|hbo|\bmax\b|prime video|amazon prime|youtube|google (one|storage)|apple\.?com|itunes|icloud|chatgpt|openai|claude|anthropic|canva|microsoft|paramount|crunchyroll|smart ?fit|bodytech|gimnasio|gym/], ['transporte', /\buber\b|\bdidi\b|cabify|indrive|yango|taxi|metropolitano|linea 1|repsol|primax|petroperu|\bpecsa\b|grifo|peaje|rutas de lima|estacionamiento|\bparking\b|los portales|latam|\bsky\b|jetsmart/], ['antojos', /starbucks|juan valdez|cafe|coffee|dunkin|tambo|oxxo|listo\b|repshop|pastel|panader|helad|snack|bodega|bubble|krispy|cinnabon|jugueria/], ['comida', /plaza vea|\btottus\b|\bwong\b|metro\b|vivanda|makro|mass\b|mercado|minimarket|market|restaur|polleria|chifa|cevich|sangucheria|kfc|mcdonald|burger|bembos|popeyes|pizza|papa john|norky|pardos|china wok|menu/], ['salud', /farmacia|inkafarma|mifarma|botica|clinica|dental|medic|laborator|optic|hospital/], ['ocio', /cineplanet|cinemark|cinepolis|teleticket|joinnus|steam|playstation|nintendo|xbox|\bbar\b|discoteca|hotel|airbnb|booking/], ['educacion', /universidad|colegio|instituto|academia|coursera|udemy|platzi|idiomas|libreria|crisol/], ['casa', /luz del sur|enel|pluz|sedapal|calidda|movistar|claro|entel|bitel|\bwin\b|alquiler|mantenimiento|sodimac|promart|maestro|\bcassinelli\b/], ['compras', /falabella|ripley|oechsle|paris|zara|h ?& ?m|mercado ?libre|mercadopago|amazon|aliexpress|shein|temu|hiraoka|coolbox|platanitos|adidas|nike|miniso|estilos/]];
  const cat = t => (CATS.find(([, r]) => r.test(t)) || ['otros'])[0];
  const titulo = s => s.toLowerCase().replace(/(^|[\s(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  function nombre(o) {
    let n = o.replace(/(?<!\d)9\d{2}[ -]?\d{3}[ -]?\d{3}(?!\d)/g, ' ').replace(/\b[\dXx*]{6,}\b/g, ' ').replace(/^\s*\d{3,}\s+/, ' ').replace(/\s+consumo\s*$/i, '').replace(/^(compra(?! (de )?deuda)( en| pos)?|consumo( en)?|cargo( por)?|pos|visa|mc)\b[\s:*-]+/i, '').replace(/[*_|]+/g, ' ').replace(/\s+/g, ' ').trim();
    return titulo(n || o).slice(0, 60) || 'Movimiento';
  }

  // Un estado de tarjeta de crédito trae varios de estos datos; uno de débito, casi nunca
  function esCredito(filas) {
    const S = filas.map(f => sin(f.map(w => w.s).join(' '))).join('\n');
    const n = [/pago minimo/, /linea de credito/, /(ultimo dia|fecha limite|fecha maxima) de pago/, /pago total|total a pagar|deuda total/, /disposicion(es)? de efectivo/, /estado de cuenta\D{0,30}tarjetas? de credito/, /credito (disponible|utilizado)/].filter(r => r.test(S)).length;
    return n >= (/cuenta (de )?(ahorros?|corriente|sueldo)|saldo contable/.test(S) ? 3 : 2);
  }

  // Préstamos y compras de deuda que se cobran dentro de la tarjeta
  const DEUDA = /compra (de )?deuda|traslado (de )?(deuda|saldo)|consolidacion|prestamo|credito (en )?efectivo|extra ?cash|credi ?cash|efectivo (preferente|en cuotas)|refinanc|reprogramac|fraccionam/, DEUDA_CU = /disposicion|avance|efectivo|cash/;
  function cuotaEn(resto) {
    const vale = m => m && +m[1] > 0 && +m[1] <= +m[2] && +m[2] > 1 ? { n: +m[1], t: +m[2] } : null;
    for (const w of resto) { const c = vale(/^(?:cuotas?|cuo|cta|c)?[.:]?(\d{1,2})\/(\d{1,2})$/i.exec(w.s)); if (c) return { ...c, ws: [w] }; }
    for (let i = 0; i + 2 < resto.length; i++) { const g = resto.slice(i, i + 3), c = /^(de|\/)$/i.test(g[1].s) && /^\d{1,2}$/.test(g[0].s) && /^\d{1,2}$/.test(g[2].s) && vale([0, g[0].s, g[2].s]); if (c) return { ...c, ws: g }; }
    for (const w of resto) { const x = /\b(?:cuotas?|cuo|cta)\.?\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/i.exec(w.s) || /\s(\d{1,2})\/(\d{1,2})$/.exec(w.s), c = vale(x); if (c) return { ...c, ws: [], txt: x[0] }; }
    return null;
  }
  // En una fila con cuotas puede venir el monto original, capital, interés y total: devuelve lo que se cobra este mes
  function montoCuota(can, N) {
    const v = can.map(m => m.v);
    if (can.length === 2) { const hi = v[0] >= v[1] ? 0 : 1; return can[v[hi] / v[1 - hi] > Math.min(2, N * .7) ? 1 - hi : hi]; }
    for (let i = 2; i < can.length; i++) if (Math.abs(v[i - 2] + v[i - 1] - v[i]) < .02) return can[i];
    return can[can.length - 1];
  }

  function lee(filas, { tarjeta, hoy, umbral, tabla }) {
    // Año: fechas completas del documento; la mayor que no sea futura marca el fin del periodo
    let ref = null, corte = null;
    for (const f of filas) { const t = f.map(w => w.s).join(' '), S = sin(t); let m; const g = /(?<!\d)(\d{1,2})[/.-](\d{1,2}|[a-z]{3})[/.-](\d{4}|\d{2})(?!\d)|(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g;
      while (m = g.exec(S)) { const d = fecha(m[0]); if (!d || !d.y) continue; const s = d.y + '-' + String(d.mo).padStart(2, '0') + '-' + String(d.d).padStart(2, '0'); if (s <= hoy && d.y > 2000 && L.days(s, hoy) < 3700) { if (!ref || s > ref) ref = s; if (/corte|cierre|\bal\b/.test(S) && (!corte || s > corte)) corte = s; } } }
    const fin = corte || ref || hoy;
    const isoDe = d => { const p = (y) => y + '-' + String(d.mo).padStart(2, '0') + '-' + String(d.d).padStart(2, '0'); if (d.y) return p(d.y); const y = +fin.slice(0, 4); return p(y) > L.addD(fin, 10) || p(y) > hoy ? p(y - 1) : p(y); };
    const haySoles = filas.some(f => f.some(w => /^(soles|s\/\.?)/.test(sin(w.s)))); let monI = -99;
    let cols = [], colTea = [], colCuo = [], uc = -9, mon = 'PEN', prev = null; const movs = [], dudas = []; let signo = false;
    filas.forEach((f, i) => {
      const t = f.map(w => w.s).join(' ').trim(), S = sin(t); if (!t) return;
      // Fecha: al inicio en PDF, en cualquier celda en tablas
      let F = null, ini = 0; const usadas = new Set();
      if (tabla) { const conAnio = tarjeta && f.some(w => fecha(w.s)?.y); for (const w of f) { const d = fecha(w.s); if (tarjeta && d && !d.y && /^\d{1,2}\/\d{1,2}$/.test(w.s) && (conAnio || colCuo.includes(w.x))) continue; if (d && d.n >= w.s.trim().length - 1) { usadas.add(w); const s = isoDe(d); if (!F || s < F) F = s; } } }
      else for (let k = 0; k < 2 && ini < f.length; k++) {
        const r = f.slice(ini).map(w => w.s).join(' '), d = fecha(r); if (!d) break;
        const s = isoDe(d); if (!F || s < F) F = s; let n = 0; while (n < d.n && ini < f.length) { n += f[ini].s.length + 1; usadas.add(f[ini]); ini++; }
      }
      const resto = f.filter(w => !usadas.has(w)), ms = [];
      for (const w of resto) { const c = tabla && cols.find(c => c.x === w.x && DIN.includes(c.k)), m = monto(w.s, !!c); if (m) ms.push({ ...m, w }); }
      if (!F) {
        if (!ms.length && tabla && f.length > 2 && f.some(w => /^fecha/.test(sin(w.s)))) colCuo = f.filter(w => /^(n\W*\s*)?(de )?cuotas?\b/.test(sin(w.s)) && !/monto|importe|valor/.test(sin(w.s))).map(w => w.x);
        if (!ms.length && f.filter(w => /^(fecha|descripcion|detalle|concepto|cuotas?|capital|interes(es)?|total|monto|importe|tea|tasa)\W*$/.test(sin(w.s))).length >= 3) colTea = f.filter(w => /^(tea|tasa)\b/.test(sin(w.s)));
        // La tabla de cuotas tiene sus propias columnas: ya no valen «Soles» y «Dólares» de la tabla anterior
        if (!ms.length && tarjeta && f.filter(w => /^(cuotas?|capital|interes(es)?|tea|tasa|original|total)\W*$/.test(sin(w.s))).length >= 2 && !cabecera(f).some(c => ['pen', 'usd'].includes(c.k))) {
          cols = cols.filter(c => !['pen', 'usd'].includes(c.k)); if (haySoles && i - monI > 6) mon = 'PEN';
        }
        if (!ms.length) { const c = cabecera(f), din = c.filter(x => DIN.includes(x.k)); if (c.length >= 2 && din.length || (i - uc <= 3 && din.length)) { const lejos = i - uc > 3; cols = lejos ? c : [...cols, ...c]; uc = i; } }
        const x = !cols.length || i !== uc ? /moneda\W+(soles|dolares|usd|pen|s\/|us\$)|\b(?:en|cuotas|movimientos|cuenta\D{0,20})\s+(soles|dolares)\b/.exec(S) : null; if (x) { mon = /dol|us/.test(x[1] || x[2]) ? 'USD' : 'PEN'; monI = i; }
        if (/saldo (anterior|inicial)/.test(S) && ms.length) prev = ms[ms.length - 1].v * (ms[ms.length - 1].neg ? -1 : 1);
        return;
      }
      if (!ms.length) { if (/\d[.,]\d{2}(?!\d)/.test(t)) dudas.push(t); return; }
      if (NO.test(S)) { if (/saldo (anterior|inicial)/.test(S)) prev = ms[ms.length - 1].v; return; }
      const de = m => { let b = null, d = 1e9; for (const c of cols) if (DIN.includes(c.k)) { const x = tabla ? (c.x === m.w.x ? 0 : 1e8) : Math.min(Math.abs(c.x2 - m.w.x2), Math.abs(c.x - m.w.x), Math.abs((c.x + c.x2) / 2 - (m.w.x + m.w.x2) / 2)); if (x < d) { d = x; b = c.k; } } return d < (tabla ? 1 : 70) ? b : null; };
      ms.forEach(m => m.k = de(m));
      let tea = null, wTea = null; const pc = tarjeta && /(\d{1,3}(?:[.,]\d{1,2})?) ?%/.exec(t); if (pc) tea = L.num(pc[1]);
      if (tarjeta) {
        const lej = (c, w) => tabla ? (c.x === w.x ? 0 : 1e8) : Math.min(Math.abs(c.x2 - w.x2), Math.abs(c.x - w.x));
        const w = resto.find(w => /^\d{1,3}([.,]\d{1,2})?%?$/.test(w.s) && colTea.some(c => lej(c, w) < 15));
        if (w) { tea ??= L.num(w.s); wTea = w; } ms.splice(0, ms.length, ...ms.filter(m => m.w !== w && f[f.indexOf(m.w) + 1]?.s !== '%')); if (!ms.length) return;
      }
      let sal = ms.find(m => m.k === 'saldo'), can = ms.filter(m => m !== sal && m.v > 0);
      const cu = tarjeta && cuotaEn(resto);
      if (!can.length) return;
      if (!tarjeta && !sal && !tabla && can.length > 1 && !can.some(m => ['sale', 'entra'].includes(m.k))) { sal = can.pop(); }
      const m = cu && can.length > 1 ? montoCuota(can, cu.t) : can.find(m => ['sale', 'entra', 'pen', 'usd', 'monto'].includes(m.k)) || can[tarjeta ? can.length - 1 : 0];
      const desc = resto.filter(w => !ms.some(x => x.w === w) && w !== wTea && !(cu && cu.ws.includes(w)) && !/^\d{0,3}([.,]\d{1,2})?%$/.test(w.s) && !/^(s\/\.?|us\$|\$|-|\+|\d{1,2}\/\d{1,2})$/i.test(w.s) && !/^\d{1,2}:\d{2}/.test(w.s)).map(w => w.s).join(' ').replace(cu && cu.txt || '\0', ' ').replace(cu ? /\bcuotas?\s*$/i : '\0', '').replace(/\s+/g, ' ').trim(), D = sin(desc);
      let ent = m.k === 'entra' ? true : m.k === 'sale' ? false : null;
      const porSigno = ent === null; if (m.neg) { signo = true; if (porSigno) ent = tarjeta; }
      const sv = sal ? sal.v * (sal.neg ? -1 : 1) : null, dif = sv !== null && prev !== null ? L.r2(sv - prev) : null;
      if (!tarjeta && dif !== null && Math.abs(Math.abs(dif) - m.v) < .006) ent = dif > 0; // el saldo confirma si entró o salió
      if (sv !== null) prev = sv;
      const monC = tabla && f.find(w => cols.some(c => c.k === 'mon' && c.x === w.x)), ant = sin(f[f.indexOf(m.w) - 1]?.s || ''), pone = /^s\/\.?/i.test(m.w.s) || /^s\/\.?$/.test(ant) ? 'PEN' : m.usd || /^(us\$|\$|usd)$/.test(ant) ? 'USD' : null;
      if (cu && can.length > 1 && ['pen', 'usd'].includes(m.k) && !tabla) m.k = null; // capital, interés y total son de una sola moneda
      const usd = pone ? pone === 'USD' : m.k === 'usd' || (monC && /us|dol|\$/i.test(monC.s)) || (m.k !== 'pen' && !monC && (/\b(us\$|usd)/i.test(t) || mon === 'USD'));
      movs.push({ f: F, o: desc || 'Movimiento', D, neg: m.neg, porSigno, m: m.v, c: usd ? 'USD' : 'PEN', ent, cu: cu ? cu.n + '/' + cu.t : null, tea: tea > 0 && tea <= 300 ? tea : null });
    });
    // En tarjetas, unos bancos ponen el pago en negativo y otros las compras: decide lo que más se repite
    const esPago = D => /\bpagos?\b|gracias|\babono\b/.test(D) && !/mercado ?pago|pago ?(facil|efectivo)|servicio|recurrente/.test(D);
    if (tarjeta && signo) {
      const s = movs.filter(r => r.porSigno), neg = s.filter(r => r.neg), pos = s.filter(r => !r.neg);
      const alReves = neg.length > pos.length && !neg.some(r => esPago(r.D));
      for (const r of s) r.ent = /devoluc|extorno|reversa|anulaci/.test(r.D) ? true : alReves ? !r.neg : r.neg;
    }
    for (const r of movs) {
      const D = r.D; let e = r.ent;
      if (e === null) e = /\b(te pago|recibi|abono|haber|sueldo|remuner|planilla|deposito|intereses? ganad|transf\w* (de|recib))|devoluc|extorno/.test(D) ? true : tarjeta ? esPago(D) : signo;
      r.t = /devoluc|extorno|reversa|anulaci/.test(D) && e ? 'devolucion'
        : tarjeta ? (e ? 'pago_tarjeta' : r.cu && (DEUDA.test(D) || DEUDA_CU.test(D)) ? 'prestamo' : DEUDA.test(D) ? 'desembolso' : 'gasto')
          : /(cuentas? propias?|entre (mis|sus|tus) cuentas|traspaso)/.test(D) ? 'traspaso'
            : e ? 'ingreso'
              : /(pago|abono|pag)\b.*\b(tarj\w*|tc|t\.c\.?|visa|mastercard|amex|credito visa)\b/.test(D) ? 'pago_tarjeta'
                : /prestamo|cuota.*(credito|prest)|credito (personal|efectivo|hipotec|vehic)/.test(D) ? 'prestamo' : 'gasto';
      r.cat = r.t === 'gasto' ? cat(D) : null; r.n = nombre(r.o);
      r.h = r.t === 'gasto' && (['antojos', 'delivery'].includes(r.cat) && r.c === 'PEN' && r.m <= umbral * 5 || r.cat === 'transporte' && /uber|didi|cabify|indrive|yango|taxi/.test(D) || ['ocio', 'compras', 'comida'].includes(r.cat) && r.c === 'PEN' && r.m <= umbral);
      delete r.D; delete r.ent; delete r.neg; delete r.porSigno;
    }
    return { corte, movs, dudas };
  }
  return { lee, esCredito, fecha, monto, cat: s => cat(sin(s)) };
})();
if (typeof module !== 'undefined') module.exports = LECTOR;
