// Cálculos puros: fechas, cuotas, plan de deudas y cortes de tarjeta. Sin DOM.
const L = (() => {
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const toD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addD = (s, n) => { const d = toD(s); d.setDate(d.getDate() + n); return iso(d); };
  const days = (a, b) => Math.round((toD(b) - toD(a)) / 864e5);
  const per = s => s.slice(0, 7);
  const addP = (p, n) => { const [y, m] = p.split('-').map(Number); const t = y * 12 + m - 1 + n; return Math.floor(t / 12) + '-' + pad(t % 12 + 1); };
  const diffP = (a, b) => { const [y, m] = a.split('-').map(Number), [Y, M] = b.split('-').map(Number); return (Y - y) * 12 + M - m; };
  const dim = p => { const [y, m] = p.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  // Día de pago dentro de un mes; el 31 pasa al último día en meses cortos
  const dueOf = (p, day) => p + '-' + pad(Math.min(day, dim(p)));
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;

  // Acepta 12.50, 12,50, 1,250.50 y 1.250,50
  function num(v) {
    let s = String(v ?? '').replace(/[^\d.,-]/g, '');
    const c = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (c > -1 && p > -1) s = c > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (c > -1) s = /^-?\d+,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
    return s === '' ? NaN : Number(s);
  }

  // Tasa efectiva anual (%) a tasa mensual
  const tem = tea => Math.pow(1 + (tea || 0) / 100, 1 / 12) - 1;

  // Primer vencimiento sin pagar desde que se registró
  function nextDue(day, created, paid, month) {
    let p = per(created);
    for (let i = 0; i < 600; i++, p = addP(p, 1)) {
      if (month && +p.slice(5) !== month) continue;
      const due = dueOf(p, day);
      if (due >= created && !paid(p)) return { per: p, due };
    }
    return null;
  }

  // Tarjetas: mes de corte al que entra una compra, pago de ese corte y monto por corte
  const closeFor = (card, f) => { const p = per(f); return f <= dueOf(p, card.corte) ? p : addP(p, 1); };
  const payOf = (card, p) => dueOf(card.pago > card.corte ? p : addP(p, 1), card.pago);
  function cuotaDe(m, q, tea) {
    if (!(q > 1)) return m;
    const i = tem(tea);
    return i ? m * i / (1 - Math.pow(1 + i, -q)) : m / q;
  }
  // compras: [{m (en soles), f, q, tea}]
  function statement(card, compras, p) {
    let t = 0;
    for (const c of compras) {
      const k = diffP(closeFor(card, c.f), p);
      if (k >= 0 && k < (c.q || 1)) t += cuotaDe(c.m, c.q, c.tea);
    }
    return r2(t);
  }

  // deudas: [{id, s saldo, c cuota, tea}] en una sola moneda
  // roll: la cuota de una deuda terminada pasa a la siguiente
  function plan(deudas, { mode = 'avalancha', extra = 0, roll = true } = {}) {
    const ds = deudas.map(d => ({ ...d, i: tem(d.tea), fin: null, int: 0 }));
    const order = [...ds].sort((a, b) => mode === 'avalancha' ? b.i - a.i || a.s - b.s : a.s - b.s || b.i - a.i);
    const total = ds.reduce((t, d) => t + d.c, 0) + extra;
    let n = 0, interes = 0;
    while (ds.some(d => d.s > .005) && n < 600) {
      n++;
      let pool = total;
      for (const d of ds) if (d.s > .005) {
        const x = d.s * d.i; d.int += x; interes += x; d.s += x;
        const pago = Math.min(d.c, d.s); d.s -= pago; pool -= pago;
      }
      if (roll) for (const d of order) if (d.s > .005 && pool > 0) { const pago = Math.min(pool, d.s); d.s -= pago; pool -= pago; }
      for (const d of ds) if (d.s <= .005 && d.fin === null) d.fin = n;
    }
    const ok = ds.every(d => d.fin !== null);
    return { ok, meses: ok ? n : null, interes: ok ? r2(interes) : null, orden: order.map(d => ({ id: d.id, fin: d.fin, int: r2(d.int) })) };
  }

  // Reto de 52 semanas
  const reto = (base, k, inv) => base * (inv ? 53 - k : k);
  return { iso, toD, addD, days, per, addP, diffP, dim, dueOf, r2, num, tem, nextDue, closeFor, payOf, cuotaDe, statement, plan, reto };
})();
if (typeof module !== 'undefined') module.exports = L;
