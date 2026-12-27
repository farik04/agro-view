// Просмотр с телефона: склад, графики с прибылью и история из АгроУчёта, заявки и клиенты из CRM. Прислать можно файл и аккаунт соцсети.
"use strict";
const root = document.documentElement, $ = (q) => document.querySelector(q), view = $("#view"), top_ = $("#top"), tabs = $("#tabs");
const LS = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const setTheme = (t) => { root.dataset.theme = t; };
setTheme(LS.get("theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const color = (c) => (/^#[0-9a-f]{6}$/i.test(c || "") ? c : "#8E8E93");
const num = (v) => parseFloat(String(v ?? "").replace(/\s/g, "").replace(",", ".")) || 0;
const nf = (v, d = 2) => num(v).toLocaleString("ru-RU", { maximumFractionDigits: d });
const P2 = (n) => String(n).padStart(2, "0");
const day = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ""); return m ? `${m[3]}.${m[2]}.${m[1]}` : esc(s || ""); };
const when = (s) => { const d = new Date(s); return isNaN(d) || d.getFullYear() < 2000 ? "" : `${P2(d.getDate())}.${P2(d.getMonth() + 1)}.${d.getFullYear()} ${P2(d.getHours())}:${P2(d.getMinutes())}`; };
const plural = (n, a, b, c) => `${nf(n)} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;

const I = {
  stock: '<path d="M3 8l9-5 9 5v9l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v9"/>', charts: '<path d="M5 20v-7M12 20V5M19 20v-10M3 20h18"/>',
  send: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v5h16v-5"/>',
  crm: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  history: '<path d="M4 12a8 8 0 108-8 8 8 0 00-6.5 3.3M4 4v4h4"/><path d="M12 8v4.5l3 2"/>', more: '<path d="M4 7h16M4 12h16M4 17h16"/>', back: '<path d="M15 5l-7 7 7 7"/>',
};
const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;

// ---------- данные ----------
// CLOUD есть только на странице phone-page/: там данные берутся из зашифрованной копии, а не с этого компьютера.
const CLOUD = window.CLOUD || null, src = (u) => (CLOUD ? "data-src" : "src") + `="${esc(u)}"`;
let addHome = false, ME = null, BRAND = {}, MONEY = null, FIRM = +LS.get("firm") || 0, CUR = LS.get("cur") || "", seq = 0, loadedAt = 0;
class Auth extends Error {}
async function api(path) {
  if (CLOUD) try { return await CLOUD.api(path); } catch (e) { throw e.auth ? new Auth() : e; }
  let r;
  try { r = await fetch("/api/" + path); } catch { throw new Error("Нет связи с офисным компьютером. Проверьте интернет и что компьютер с CRM включён."); }
  if (r.status === 401) throw new Auth();
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Не получилось загрузить. Попробуйте ещё раз.");
  return j;
}
const agro = (p) => { if (!FIRM) throw new Error(ME.agro_error || "В АгроУчёте нет фирм"); return api(`agro/${FIRM}/${p}`); };
const photo = (id) => `<img class="ph" loading="lazy" ${src(`/api/agro/${FIRM}/photo/${id}`)} alt="">`;

// Итоги по дням и названия держим готовыми, историю подгружаем по годам.
let D = null; const OPS = new Map();
async function base() {
  if (D && D.firm === FIRM) return D;
  const firm = FIRM, [d, products] = await Promise.all([agro("days"), agro("products")]);
  D = { firm, ...d, products, prod: new Map(products.map((p) => [p.id, p])), who: new Map(d.partners.map((p) => [p.id, p.name])), years: [...new Set(d.days.map((r) => r[0].slice(0, 4)))] };
  MONEY = d.money; // валюта и курс у каждой фирмы свои
  return D;
}
// день, товар, 0 продажа / 1 закупка, штук, цена, себестоимость (у закупки — цена завода), поставщик, покупатель, заметка
const O = { day: 0, pid: 1, kind: 2, qty: 3, price: 4, cost: 5, sup: 6, buyer: 7, note: 8 };
function ops(year) {
  const k = FIRM + "/" + year;
  if (!OPS.has(k)) { const p = agro("ops/" + year); OPS.set(k, p); p.catch(() => OPS.delete(k)); }
  return OPS.get(k);
}
const forget = () => { ME = MONEY = D = null; OPS.clear(); };

// ---------- деньги: АгроУчёт считает в валюте фирмы, CRM — в своей базовой ----------
const code = (c) => ({ "$": "USD", USD: "USD", "смн": "TJS", "сомони": "TJS", TJS: "TJS" })[c] || c;
const sym = (c) => ({ USD: "$", TJS: "смн" })[c] || c;
function conv(v, from) {
  const f = code(from || MONEY?.currency || "$"), rate = num(MONEY?.rate2) || num(ME.usd_rate);
  if (CUR && CUR !== f && rate > 0) { if (f === "USD" && CUR === "TJS") return [num(v) * rate, CUR]; if (f === "TJS" && CUR === "USD") return [num(v) / rate, CUR]; }
  return [num(v), f];
}
function money(v, from) {
  if (v === null || v === undefined || v === "") return "—";
  const [x, c] = conv(v, from);
  return `${nf(x, Math.abs(x) >= 1000 ? 0 : 2)} ${esc(sym(c))}`;
}
const short = (v) => { const a = Math.abs(v); return a >= 1e6 ? nf(v / 1e6, 1) + " млн" : a >= 1e4 ? nf(v / 1e3, 0) + " тыс" : a >= 1e3 ? nf(v / 1e3, 1) + " тыс" : nf(v, 0); };

// ---------- кусочки страниц ----------
const it = ({ href, l = "", t, s, r, rs }) => `<${href ? `a href="${href}"` : "div"} class="it">${l}<div class="m"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ""}</div>${r || rs ? `<div class="r">${r || ""}${rs ? `<div class="s">${rs}</div>` : ""}</div>` : ""}</${href ? "a" : "div"}>`;
const list = (a, empty = "Пока пусто") => `<div class="list">${a.length ? a.join("") : `<div class="empty">${empty}</div>`}</div>`;
const stat = (n, v, href) => `<${href ? `a href="${href}"` : "div"} class="stat"><span>${n}</span><b>${v}</b></${href ? "a" : "div"}>`;
const kv = (rows) => { const x = rows.filter(([, v]) => v !== "" && v !== null && v !== undefined); return x.length ? `<div class="list">${x.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><b>${v}</b></div>`).join("")}</div>` : ""; };
const dot = (c) => `<span class="dot" style="background:${c}"></span>`;
const chips = (a, cur) => `<div class="chips">${a.map(([h, n, v]) => `<a href="${h}" aria-pressed="${v === cur}">${n}</a>`).join("")}</div>`;
const hbars = (rows, val, label, fmt) => { const mx = Math.max(...rows.map((r) => Math.abs(val(r))), 1e-9); return rows.length ? `<div class="list">${rows.map((r) => `<div class="hb"><div><span>${label(r)}</span><b>${fmt(r)}</b></div><p><i style="width:${Math.max(1, Math.abs(val(r)) / mx * 100)}%${r.color ? `;background:${color(r.color)}` : ""}"></i></p></div>`).join("")}</div>` : list([]); };
const seg = (id, a, cur) => `<div class="seg" data-seg="${id}">${a.map(([v, n]) => `<button data-v="${v}" aria-pressed="${v === cur}">${n}</button>`).join("")}</div>`;
const onSeg = (el, id, f) => el.querySelectorAll(`[data-seg="${id}"] button`).forEach((b) => (b.onclick = () => f(b.dataset.v)));
// Длинный список показываем частями, поиск — по уже загруженному.
function finder(el, all, row, { hay, ph = "Поиск", empty, step = 60 } = {}) {
  let q = "", n = step;
  el.innerHTML = `${hay ? `<input class="find" type="search" placeholder="${ph}" aria-label="${ph}" enterkeyhint="search">` : ""}<div></div>`;
  const box = el.lastElementChild;
  const draw = () => {
    const w = q.toLowerCase().split(/\s+/).filter(Boolean), a = w.length ? all.filter((x) => { const h = hay(x).toLowerCase(); return w.every((t) => h.includes(t)); }) : all;
    box.innerHTML = list(a.slice(0, n).map(row), w.length ? "Ничего не нашлось" : empty) + (a.length > n ? `<button class="btn ghost full">Показать ещё (${a.length - n})</button>` : "");
    const b = box.querySelector("button"); if (b) b.onclick = () => { n += step * 2; draw(); };
  };
  if (hay) el.firstElementChild.oninput = (e) => { q = e.target.value; n = step; draw(); };
  draw();
}

// ---------- даты ----------
const MON = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const MOF = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const iso = (d) => `${d.getFullYear()}-${P2(d.getMonth() + 1)}-${P2(d.getDate())}`;
const dOf = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10) || 1, 12);
const dAdd = (s, n) => { const d = dOf(s); d.setDate(d.getDate() + n); return iso(d); };
const dayFull = (s) => `${+s.slice(8, 10)} ${MOF[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}`;
const weekday = (s) => dOf(s).toLocaleDateString("ru-RU", { weekday: "long" });
const today = () => iso(new Date());

// Отрезок на экране и чем его делить — как в АгроУчёте: до 2 месяцев — дни, до 3 лет — месяцы, дальше — годы.
const AN = { kind: "sale", view: "months", metric: "prof", year: today().slice(0, 4), month: today().slice(0, 7), from: dAdd(today(), -29), to: today(), pick: null };
try { const x = JSON.parse(LS.get("an") || "{}"); for (const k of ["kind", "view", "metric"]) if (x[k]) AN[k] = x[k]; } catch {}
const saveAN = () => LS.set("an", JSON.stringify({ kind: AN.kind, view: AN.view, metric: AN.metric }));
function period(d) {
  if (AN.view === "years") { const y = d.years, t = today().slice(0, 4); return { from: (y[0] || t) + "-01-01", to: (y.at(-1) > t ? y.at(-1) : t) + "-12-31", group: "year", title: "За всё время" }; }
  if (AN.view === "months") return { from: AN.year + "-01-01", to: AN.year + "-12-31", group: "month", title: `За ${AN.year} год` };
  if (AN.view === "days") { const y = +AN.month.slice(0, 4), m = +AN.month.slice(5, 7); return { from: AN.month + "-01", to: iso(new Date(y, m, 0, 12)), group: "day", title: `${MON[m - 1]} ${y}` }; }
  const n = Math.round((dOf(AN.to) - dOf(AN.from)) / 864e5) + 1;
  return { from: AN.from, to: AN.to, group: n <= 62 ? "day" : n <= 1100 ? "month" : "year", title: AN.from === AN.to ? dayFull(AN.from) : `${day(AN.from)} – ${day(AN.to)}` };
}
function columns(d, p) {
  const out = [], at = new Map(), n = { day: 10, month: 7, year: 4 }[p.group], add = (k, from, to, label, full) => { const c = { from: from < p.from ? p.from : from, to: to > p.to ? p.to : to, label, full, v: [0, 0, 0, 0, 0, 0, 0, 0] }; at.set(k, c); out.push(c); };
  if (p.group === "day") for (let k = p.from; k <= p.to; k = dAdd(k, 1)) add(k, k, k, String(+k.slice(8)), `${dayFull(k)}, ${weekday(k)}`);
  else for (let y = +p.from.slice(0, 4); y <= +p.to.slice(0, 4); y++) {
    if (p.group === "year") add(String(y), y + "-01-01", y + "-12-31", String(y), y + " год");
    else for (let m = 1; m <= 12; m++) { const k = `${y}-${P2(m)}`; if (k >= p.from.slice(0, 7) && k <= p.to.slice(0, 7)) add(k, k + "-01", k + "-31", MON[m - 1].slice(0, 3), `${MON[m - 1]} ${y}`); }
  }
  for (const r of d.days) if (r[0] >= p.from && r[0] <= p.to) { const c = at.get(r[0].slice(0, n)); if (c) for (let i = 0; i < 8; i++) c.v[i] += r[i + 1]; }
  return out;
}
// Все операции отрезка: годы подгружаются по мере надобности.
async function opsIn(d, from, to) {
  const ys = d.years.filter((y) => y >= from.slice(0, 4) && y <= to.slice(0, 4)).reverse();
  return (await Promise.all(ys.map(ops))).flat().filter((r) => r[0] >= from && r[0] <= to);
}
const KINDS = [["all", "Всё"], ["sale", "Продажи"], ["buy", "Закупки"]];
const isKind = (r) => AN.kind === "all" || (AN.kind === "buy") === !!r[O.kind];
const pname = (d, id) => { const p = d.prod.get(id); return p ? p.name + (p.size && !p.name.includes(p.size) ? " · " + p.size : "") : "Товар удалён"; };
const unit = (d, id) => d.prod.get(id)?.unit || "шт";

function opRow(d, r) {
  const buy = r[O.kind], sum = r[O.qty] * r[O.price], pr = r[O.qty] * (r[O.price] - r[O.cost]), who = d.who.get(buy ? r[O.sup] : r[O.buyer]);
  return it({ href: d.prod.has(r[O.pid]) ? "#product/" + r[O.pid] : "", l: dot(buy ? "var(--buy)" : "var(--sale)"), t: esc(pname(d, r[O.pid])),
    s: [`${buy ? "закупка" : "продажа"}: ${nf(r[O.qty])} ${esc(unit(d, r[O.pid]))} по ${money(r[O.price])}`, who && (buy ? "у кого: " : "кому: ") + esc(who), esc(r[O.note])].filter(Boolean).join("<br>"),
    r: `<b class="${buy ? "buy" : ""}">${buy ? "−" : ""}${money(sum)}</b>`, rs: buy ? "" : `<span class="${pr < 0 ? "bad" : ""}">${pr < 0 ? "убыток" : "прибыль"} ${money(Math.abs(pr))}</span>` });
}
// История: дни сверху вниз от новых к старым, у каждого дня итог.
function drawHistory(el, d, { from = "0000", to = "9999", pid = 0, q = "" } = {}) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), years = d.years.filter((y) => y >= from.slice(0, 4) && y <= to.slice(0, 4)).reverse();
  const hit = (r) => isKind(r) && (!pid || r[O.pid] === pid) && r[0] >= from && r[0] <= to && (!words.length || (() => { const h = [pname(d, r[O.pid]), d.who.get(r[O.sup]), d.who.get(r[O.buyer]), r[O.note], day(r[0])].join(" ").toLowerCase(); return words.every((w) => h.includes(w)); })());
  let buf = [], month = ""; const my = (el._run = {});
  el.innerHTML = '<div></div><div class="empty wait">Загружаю…</div>';
  const [box, foot] = el.children;
  async function more() {
    foot.className = "empty wait"; foot.textContent = "Загружаю…";
    try { while (buf.length < 60 && years.length) { const y = years[0], a = await ops(y); if (el._run !== my) return; years.shift(); buf = buf.concat(a.filter(hit)); } }
    catch (e) { if (el._run !== my) return; if (e instanceof Auth) { forget(); return login(); } foot.className = ""; foot.innerHTML = `<div class="note">${esc(e.message)}</div><button class="btn ghost full">Повторить</button>`; foot.querySelector("button").onclick = more; return; }
    let n = Math.min(buf.length, 60); while (n < buf.length && buf[n][0] === buf[n - 1][0]) n++; // день не разрываем
    const now = buf.slice(0, n), html = []; buf = buf.slice(n);
    for (let i = 0; i < now.length;) {
      const k = now[i][0], a = []; while (i < now.length && now[i][0] === k) a.push(now[i++]);
      if (k.slice(0, 7) !== month) { month = k.slice(0, 7); html.push(`<h2 class="mon">${MON[+month.slice(5) - 1]} ${month.slice(0, 4)}</h2>`); }
      const sum = (buy) => a.filter((r) => !!r[O.kind] === buy).reduce((s, r) => s + r[O.qty] * r[O.price], 0), s = sum(false), b = sum(true);
      html.push(`<div class="day"><span>${+k.slice(8)} ${MOF[+k.slice(5, 7) - 1]}, ${weekday(k)}</span><span>${a.some((r) => !r[O.kind]) ? `<b>${money(s)}</b>` : ""}${a.some((r) => r[O.kind]) ? ` <b class="buy">−${money(b)}</b>` : ""}</span></div>${list(a.map((r) => opRow(d, r)))}`);
    }
    box.insertAdjacentHTML("beforeend", html.join(""));
    foot.className = box.children.length ? "" : "empty";
    foot.innerHTML = buf.length || years.length ? '<button class="btn ghost full">Показать более старые</button>' : box.children.length ? "" : q ? "Ничего не нашлось" : `${{ sale: "Продаж", buy: "Закупок", all: "Продаж и закупок" }[AN.kind]} за это время нет`;
    const btn = foot.querySelector("button"); if (btn) btn.onclick = more;
  }
  return more();
}
const rangeInputs = (from, to) => `<div class="range"><label>С<input type="date" name="from" value="${from}"></label><label>По<input type="date" name="to" value="${to}"></label></div>`;
const onRange = (el, f) => el.querySelectorAll(".range input").forEach((i) => (i.onchange = () => { let [a, b] = [...el.querySelectorAll(".range input")].map((x) => x.value); if (!a || !b || a < "1990") return; if (a > b) [a, b] = [b, a]; f(a, b); }));

// ---------- CRM ----------
const LEAD = { new: ["Новая заявка", "yellow"], in_work: ["Обсуждают / думает", "yellow"], won: ["Продано", "green"], lost: ["Отказ / нет ответа", "red"] };
const cvar = (c) => `var(--${c || "none"})`;
const PLAT = { instagram: "Instagram", tiktok: "TikTok", site: "Сайт", facebook: "Facebook", youtube: "YouTube", telegram: "Telegram", other: "Другое" };
const tel = (p) => "+" + String(p).replace(/\D/g, "");
const leadRow = (l) => it({ href: "#client/" + l.contact_id, l: dot(cvar(LEAD[l.status]?.[1])), t: esc(l.contact_name || tel(l.contact_phone)), s: `${esc(l.product_name || "товар не уточнён")}${l.quantity ? " · " + esc(l.quantity) : ""}<br>${LEAD[l.status]?.[0] || esc(l.status)}${l.lost_reason ? ": " + esc(l.lost_reason) : ""}${l.seller_name ? " · " + esc(l.seller_name) : ""}`, rs: when(l.created_at).replace(" ", "<br>") });

// ---------- страницы: [название, вкладка, что рисует] ----------
const PAGES = {
  stock: ["Склад", "stock", async (st = "") => {
    const d = await base(), a = d.products, low = (p) => p.min_qty > 0 && p.stock < p.min_qty;
    const F = { "": () => true, in: (p) => p.stock > 0, out: (p) => p.stock <= 0, low }, n = (k) => a.filter(F[k]).length, on = a.filter(F.in), sum = (k) => on.reduce((s, p) => s + p.stock * num(p[k]), 0);
    if (!F[st]) st = "";
    const cats = [...new Map(a.map((p) => [p.cid, p.cat]))];
    return (el) => {
      el.innerHTML = `${CLOUD ? cloudStamp() : ""}<div class="stats">${stat("Есть на складе", `${nf(on.length)} из ${nf(a.length)}`)}${stat("Товар обошёлся", money(sum("cost")))}${stat("Продадим на", money(sum("price")))}${stat("Будет прибыль", money(sum("price") - sum("cost")))}</div>
        <div style="height:14px"></div>${chips([["#stock", `Все ${a.length}`, ""], ["#stock/in", `Есть ${n("in")}`, "in"], ["#stock/out", `Нет ${n("out")}`, "out"], ...(n("low") ? [["#stock/low", `Заканчивается ${n("low")}`, "low"]] : [])], st)}
        ${cats.length > 1 ? `<select class="find" aria-label="Категория"><option value="">Все категории</option>${cats.map(([id, c]) => `<option value="${id}">${esc(c)}</option>`).join("")}</select>` : ""}<div></div>`;
      const box = el.lastElementChild, sel = el.querySelector("select"), draw = () => finder(box, a.filter((p) => F[st](p) && (!sel?.value || String(p.cid) === sel.value)),
        (p) => it({ href: "#product/" + p.id, l: p.photo ? photo(p.photo) : `<span class="ph">${dot(color(p.cat_color))}</span>`, t: esc(p.name), s: [p.brand, p.model, p.size, p.article].filter(Boolean).map(esc).join(" · ") || esc(p.cat), r: `<b class="${p.stock <= 0 || low(p) ? "bad" : ""}">${p.stock > 0 ? `${nf(p.stock)} ${esc(p.unit)}` : p.stock < 0 ? `${nf(p.stock)} ${esc(p.unit)}` : "нет"}</b>`, rs: money(p.price) }),
        { hay: (p) => [p.name, p.brand, p.model, p.size, p.article, p.cat, p.note].join(" "), ph: "Название, модель, размер", empty: "Таких товаров нет" });
      if (sel) sel.onchange = draw;
      draw();
    };
  }],
  product: ["Товар", "stock", async (id) => {
    const d = await base(), p = d.prod.get(+id);
    if (!p) throw new Error("Такого товара больше нет");
    return (el) => {
      el.innerHTML = `<div class="head row">${p.photo ? photo(p.photo).replace('class="ph"', 'class="ph big-ph"') : ""}<div><div class="t">${esc(p.name)}</div><div class="muted">${esc(p.cat)}</div></div></div>
        <div class="stats">${stat("На складе", `${nf(p.stock)} ${esc(p.unit)}`)}${stat("Цена продажи", money(p.price))}${stat("Обошёлся за 1", money(p.cost))}${stat("Прибыль с 1", p.price !== null && p.cost !== null ? money(p.price - p.cost) : "—")}</div>
        <h2>Данные</h2>${kv([["Бренд", esc(p.brand)], ["Модель", esc(p.model)], ["Размер", esc(p.size)], ["Артикул", esc(p.article)], ["Вес", p.weight ? nf(p.weight) + " кг" : ""], ["Объём", p.volume ? nf(p.volume) + " м³" : ""], ["Минимальный остаток", p.min_qty ? `${nf(p.min_qty)} ${esc(p.unit)}` : ""], ["Заметка", esc(p.note)]]) || list([], "Подробности не заполнены")}
        <h2>История товара</h2>${seg("kind", KINDS, AN.kind)}<div></div>`;
      const box = el.lastElementChild, draw = () => drawHistory(box, d, { pid: p.id });
      onSeg(el, "kind", (v) => { AN.kind = v; saveAN(); el.querySelectorAll("[data-seg] button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v)); draw(); });
      return draw();
    };
  }],

  charts: ["Графики и прибыль", "charts", async () => {
    const d = await base();
    return (el) => {
      let run = 0;
      const draw = (scroll) => {
        const p = period(d), cols = columns(d, p), all = AN.kind === "all", buy = AN.kind === "buy", m = all && AN.metric === "prof" ? "rev" : AN.metric;
        const I = { rev: 0, prof: 1, qty: 2 }[m], cash = m !== "qty", V = (x) => (cash ? conv(x)[0] : x), val = (c, b) => V(c.v[I + (b ? 4 : 0)]), T = cols.reduce((s, c) => s.map((x, i) => x + c.v[i]), [0, 0, 0, 0, 0, 0, 0, 0]);
        const mx = Math.max(...cols.map((c) => (all ? Math.max(Math.abs(val(c)), Math.abs(val(c, true))) : Math.abs(val(c, buy)))), 1e-9), any = T.some((x) => x), u = cash ? sym(conv(0)[1]) : "шт";
        const pick = cols.find((c) => c.from === AN.pick) || null, W = { all: "", sale: { rev: "Выручка", prof: "Прибыль", qty: "Продано" }[m], buy: { rev: "Обошлось", prof: "Цена завода", qty: "Куплено" }[m] }[AN.kind];
        const bar = (v, cls) => `<i class="${v < 0 ? "neg" : cls}" style="height:${v ? Math.max(1.5, Math.abs(v) / mx * 100) : 0}%"></i>`, step = cols.length > 16 ? Math.ceil(cols.length / 10) : 1;
        const has = (c) => c.v[3] || c.v[7], said = (c) => (all ? `продажи ${nf(val(c), 0)}, закупки ${nf(val(c, true), 0)} ${u}` : `${nf(val(c, buy), 0)} ${u}`);
        el.innerHTML = `${seg("kind", KINDS, AN.kind)}${seg("view", [["days", "Дни"], ["months", "Месяцы"], ["years", "Годы"], ["range", "Промежуток"]], AN.view)}
          ${AN.view === "months" ? `<div class="chips" id="ys">${[...new Set([...d.years, today().slice(0, 4)])].sort().reverse().map((y) => `<button data-y="${y}" aria-pressed="${y === AN.year}">${y}</button>`).join("")}</div>` : ""}
          ${AN.view === "days" ? `<div class="step"><button class="btn ghost" data-step="-1" aria-label="Прошлый месяц">‹</button><input type="month" value="${AN.month}" aria-label="Месяц"><button class="btn ghost" data-step="1" aria-label="Следующий месяц">›</button></div>` : ""}
          ${AN.view === "range" ? rangeInputs(AN.from, AN.to) + `<div class="chips">${[["7", "7 дней"], ["30", "30 дней"], ["90", "90 дней"], ["y", "С начала года"], ["all", "Всё время"]].map(([k, n]) => `<button data-quick="${k}">${n}</button>`).join("")}</div>` : ""}
          <h2>${p.title}</h2><div class="stats">${all ? stat("Продажи", money(T[0])) + stat("Закупки", money(T[4])) + stat("Прибыль с продаж", money(T[1])) + stat("Продано / куплено", `${nf(T[2])} / ${nf(T[6])} шт`)
            : buy ? stat("Закупки обошлись", money(T[4])) + stat("Из них цена завода", money(T[5])) + stat("Дорога, таможня и прочее", money(T[4] - T[5])) + stat("Куплено", nf(T[6]) + " шт")
            : stat("Выручка", money(T[0])) + stat("Прибыль", money(T[1])) + stat("Наценка в среднем", T[0] > 0 && T[0] - T[1] > 0 ? nf(T[1] / (T[0] - T[1]) * 100, 1) + " %" : "—") + stat("Продано", nf(T[2]) + " шт")}</div>
          <div style="height:14px"></div>${seg("metric", all ? [["rev", "Сумма"], ["qty", "Штуки"]] : buy ? [["rev", "Обошлось"], ["prof", "Цена завода"], ["qty", "Штуки"]] : [["prof", "Прибыль"], ["rev", "Выручка"], ["qty", "Штуки"]], m)}
          <div class="chart"><output>${pick ? `${esc(pick.full)}: <b>${said(pick)}</b>` : `<span class="muted small">${any ? "Нажмите на столбик, чтобы увидеть подробности" : "За это время ничего нет"}</span>`}</output>
            ${any ? `<div class="muted small top">${short(mx)} ${esc(u)}</div><div class="bars" style="--n:${cols.length}">${cols.map((c, i) => `<button data-c="${i}" ${has(c) ? "" : "disabled"} aria-pressed="${!pick || pick === c}" aria-label="${esc(c.full)}: ${said(c)}"><span class="pair">${all ? bar(val(c), "sale") + bar(val(c, true), "buy") : bar(val(c, buy), buy ? "buy" : "")}</span><em>${i % step === 0 || pick === c ? c.label : ""}</em></button>`).join("")}</div>` : ""}
            ${all && any ? `<div class="legend small">${dot("var(--sale)")} Продажи ${dot("var(--buy)")} Закупки</div>` : ""}${cols.some((c) => !buy && !all && val(c) < 0) ? '<div class="small bad">Красный столбик: продали в убыток</div>' : ""}</div>
          <div id="det"></div>`;
        const set = (k, v) => { AN[k] = v; if (k !== "metric") AN.pick = null; saveAN(); draw(k === "view" || k === "year" || k === "month"); };
        for (const k of ["kind", "view", "metric"]) onSeg(el, k, (v) => set(k, v));
        el.querySelectorAll("[data-y]").forEach((b) => (b.onclick = () => set("year", b.dataset.y)));
        el.querySelectorAll("[data-step]").forEach((b) => (b.onclick = () => set("month", iso(new Date(+AN.month.slice(0, 4), +AN.month.slice(5) - 1 + +b.dataset.step, 1, 12)).slice(0, 7))));
        const mi = el.querySelector('input[type="month"]'); if (mi) mi.onchange = () => { if (/^\d{4}-\d\d$/.test(mi.value)) set("month", mi.value); };
        const range = (a, b) => { AN.from = a; AN.to = b; AN.pick = null; draw(true); };
        onRange(el, range);
        el.querySelectorAll("[data-quick]").forEach((b) => (b.onclick = () => { const k = b.dataset.quick, t = today(); range(k === "all" ? (d.days[0]?.[0] || t) : k === "y" ? t.slice(0, 4) + "-01-01" : dAdd(t, 1 - k), k === "all" && d.days.at(-1)?.[0] > t ? d.days.at(-1)[0] : t); }));
        el.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => { const c = cols[+b.dataset.c]; AN.pick = AN.pick === c.from ? null : c.from; const x = el.querySelector(".bars").scrollLeft; draw(); el.querySelector(".bars").scrollLeft = x; }));
        const bars = el.querySelector(".bars"); if (bars && scroll !== undefined) requestAnimationFrame(() => { const l = [...bars.querySelectorAll("button:not([disabled])")].pop(); if (l) bars.scrollLeft = l.offsetLeft - bars.clientWidth + 60; });
        // подробности: выбранный столбик, а если отрезок не длиннее года — и без выбора
        const det = el.querySelector("#det"), sel = pick || (p.group !== "year" && any ? p : null), my = ++run;
        if (sel) details(det, d, sel, p.group, !!pick, m, () => my === run).catch((e) => { if (my !== run) return; if (e instanceof Auth) { forget(); return login(); } det.innerHTML = `<h2>Подробно</h2><div class="note">${esc(e.message)}</div>`; });
      };
      async function details(det, d, c, group, picked, m, live) {
        det.innerHTML = '<div class="empty wait">Загружаю…</div>';
        const a = (await opsIn(d, c.from, c.to)).filter(isKind); if (!live()) return;
        const buy = AN.kind === "buy", all = AN.kind === "all", V = (r) => (m === "qty" ? r[O.qty] : m === "prof" ? r[O.qty] * (buy ? r[O.cost] : r[O.price] - r[O.cost]) : r[O.qty] * r[O.price]), show = (v) => (m === "qty" ? nf(v) + " шт" : money(v));
        const by = (rows, key, name) => { const g = new Map(); for (const r of rows) { const k = r[key], x = g.get(k) || { name: name(k), v: 0 }; x.v += V(r); g.set(k, x); } return [...g.values()].sort((x, y) => y.v - x.v); };
        const top = (t, rows, key, name) => { const g = by(rows, key, name); return g.length ? `<h2>${t}</h2><div>${hbars(g.slice(0, 10), (r) => r.v, (r) => esc(r.name), (r) => show(r.v))}${g.length > 10 ? `<p class="muted small">И ещё ${g.length - 10}</p>` : ""}</div>` : ""; };
        const who = (id) => d.who.get(id) || "Не указан", s = a.filter((r) => !r[O.kind]), b = a.filter((r) => r[O.kind]);
        const down = !picked ? "" : group === "year" ? "По месяцам этого года" : group === "month" ? "По дням этого месяца" : "";
        det.innerHTML = `${picked ? `<div class="acts">${down ? `<button class="btn" data-down>${down}</button>` : ""}<button class="btn ghost" data-hist>Все операции</button></div>` : ""}
          ${all ? top("Продали: товары", s, O.pid, (k) => pname(d, k)) + top("Закупили: товары", b, O.pid, (k) => pname(d, k)) : top(buy ? "Что закупили" : "Какие товары", a, O.pid, (k) => pname(d, k))}
          ${s.length ? top("Кому продали", s, O.buyer, who) : ""}${b.length ? top("У кого закупили", b, O.sup, who) : ""}`;
        const x = det.querySelector("[data-down]"); if (x) x.onclick = () => { if (group === "year") { AN.view = "months"; AN.year = c.from.slice(0, 4); } else { AN.view = "days"; AN.month = c.from.slice(0, 7); } AN.pick = null; draw(true); scrollTo(0, 0); };
        const h = det.querySelector("[data-hist]"); if (h) h.onclick = () => { location.hash = `history/${c.from}/${c.to}`; };
      }
      draw(true);
    };
  }],

  history: ["История", "history", async (from = "", to = "") => {
    const d = await base(), ok = /^\d{4}-\d\d-\d\d$/, on = ok.test(from) && ok.test(to), t = today(), m0 = t.slice(0, 7) + "-01", y0 = t.slice(0, 4) + "-01-01";
    const cur = !on ? "" : from === m0 && to === t ? "m" : from === y0 && to === t ? "y" : "r";
    return (el) => {
      el.innerHTML = `${seg("kind", KINDS, AN.kind)}${chips([["#history", "Всё время", ""], [`#history/${m0}/${t}`, "Этот месяц", "m"], [`#history/${y0}/${t}`, "Этот год", "y"], [`#history/${dAdd(t, -29)}/${t}`, "Промежуток", "r"]], cur)}
        ${cur === "r" ? rangeInputs(from, to) : ""}<input class="find" type="search" placeholder="Товар, покупатель, поставщик" aria-label="Поиск по истории" enterkeyhint="search"><div></div>`;
      const box = el.lastElementChild, q = el.querySelector(".find"); let timer;
      const draw = () => drawHistory(box, d, { ...(on ? { from, to } : {}), q: q.value.trim() });
      q.oninput = () => { clearTimeout(timer); timer = setTimeout(draw, 300); };
      onRange(el, (a, b) => { location.hash = `history/${a}/${b}`; });
      onSeg(el, "kind", (v) => { AN.kind = v; saveAN(); el.querySelectorAll("[data-seg] button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v)); draw(); });
      return draw();
    };
  }],

  crm: ["CRM", "crm", async () => {
    const [o, leads] = await Promise.all([api("crm/overview"), api("crm/leads?limit=5&status=")]);
    return `${CLOUD ? cloudStamp() : ""}<div class="stats">${stat("Открытые заявки", nf(o.open_leads), "#leads")}${stat("Новые клиенты за 7 дней", nf(o.new_contacts_7d), "#clients")}${stat("Переходы из соцсетей за 7 дней", nf(o.clicks_7d), "#social")}${stat("Продано за 30 дней", nf(o.won_leads_30d), "#leads/won")}</div>
      <h2>Разделы</h2>${list([["leads", "Заявки"], ["clients", "Клиенты и чаты"], ["demand", "Спрос"], ["social", "Соцсети"], ["sellers", "Продавцы"]].map(([h, n]) => it({ href: "#" + h, t: n })))}
      <h2>Последние заявки <a href="#leads">Все</a></h2>${list(leads.map(leadRow), "Заявок пока нет")}`;
  }],
  leads: ["Заявки", "crm", async (st = "") => {
    const a = await api("crm/leads?limit=500&status=" + encodeURIComponent(st));
    return (el) => { el.innerHTML = chips([["#leads", "Все", ""], ["#leads/new", "Новые", "new"], ["#leads/in_work", "Думают", "in_work"], ["#leads/won", "Продано", "won"], ["#leads/lost", "Отказ", "lost"]], st) + "<div></div>"; finder(el.lastElementChild, a, leadRow, { hay: (l) => [l.contact_name, l.contact_phone, l.product_name, l.seller_name, l.note].join(" "), ph: "Клиент, телефон, товар", empty: "Таких заявок нет" }); };
  }],
  clients: ["Клиенты и чаты", "crm", async () => {
    const a = await api("crm/contacts?limit=1000");
    return (el) => finder(el, a, (c) => it({ href: "#client/" + c.id, l: dot(cvar(c.color)), t: esc(c.name || tel(c.phone)), s: esc((c.last_message || "").slice(0, 90)), rs: when(c.last_seen).replace(" ", "<br>") }), { hay: (c) => [c.name, c.phone, c.note, c.last_message].join(" "), ph: "Имя, телефон, сообщение", empty: "Клиентов пока нет" });
  }],
  client: ["Клиент", "crm", async (id) => {
    const { contact: c, messages, leads, wa_link } = await api("crm/contacts/" + +id);
    return `<div class="head"><div class="t">${esc(c.name || "Без имени")}</div><div class="muted">${tel(c.phone)}${c.source_name ? " · " + esc(c.source_name) : ""}</div></div>
      <div class="acts"><a class="btn" href="tel:${tel(c.phone)}">Позвонить</a>${/^https:/.test(wa_link) ? `<a class="btn ghost" href="${esc(wa_link)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}</div>
      ${c.note ? `<div class="note">${esc(c.note)}</div>` : ""}
      ${leads.length ? `<h2>Заявки</h2>${list(leads.map((l) => it({ l: dot(cvar(LEAD[l.status]?.[1])), t: esc(l.product_name || "Товар не уточнён"), s: [LEAD[l.status]?.[0], esc(l.lost_reason), esc(l.quantity), l.seller_name && "продавец: " + esc(l.seller_name), esc(l.note)].filter(Boolean).join(" · "), r: l.amount ? money(l.amount, ME.base) : "", rs: when(l.created_at).slice(0, 10) })))}` : ""}
      <h2>Переписка</h2>${messages.length ? messages.map((m) => `<div class="msg ${m.direction === "out" ? "out" : ""}">${esc(m.body)}<time>${m.direction === "out" ? (m.author === "ai" ? "ИИ · " : "Мы · ") : ""}${when(m.created_at)}</time></div>`).join("") : list([], "Сообщений нет")}`;
  }],
  demand: ["Спрос", "crm", async (d = "30") => {
    const [a, lost] = await Promise.all([api("crm/demand?days=" + +d), api("crm/lost?days=" + +d)]);
    const asks = (r) => plural(r.requests, "раз", "раза", "раз");
    return `${chips([["#demand/7", "7 дней", "7"], ["#demand/30", "30 дней", "30"], ["#demand/90", "90 дней", "90"]], d)}
      <h2>Чаще всего спрашивают</h2>${hbars(a.top, (r) => r.requests, (r) => `${esc(r.name)}${r.in_stock ? "" : ' <span class="bad small">нет на складе</span>'}`, asks)}
      <h2>Спрашивают, а в каталоге нет</h2>${hbars(a.unmet, (r) => r.requests, (r) => esc(r.name), asks)}
      <h2>Почему не купили</h2>${hbars(lost, (r) => r.count, (r) => esc(r.reason), (r) => nf(r.count))}`;
  }],
  social: ["Соцсети", "crm", async (d = "30") => {
    const a = await api("crm/social?days=" + +d);
    return `${chips([["#social/7", "7 дней", "7"], ["#social/30", "30 дней", "30"], ["#social/90", "90 дней", "90"]], d)}
      ${a.accounts.length ? a.accounts.map((x) => `<h2>${esc(x.name)} <small>${PLAT[x.platform] || esc(x.platform)}</small></h2><div class="stats">${stat("Переходы", nf(x.clicks))}${stat("Написали", nf(x.contacts))}${stat("Заявки", nf(x.leads))}${stat("Продано", nf(x.won))}</div>`).join("") : list([], "Ссылки на соцсети ещё не добавлены в CRM")}
      <h2>Написали напрямую</h2><div class="stats">${stat("Клиенты", nf(a.no_source.contacts))}${stat("Заявки", nf(a.no_source.leads))}</div>`;
  }],
  sellers: ["Продавцы", "crm", async () => list((await api("crm/sellers")).map((s) => it({ l: dot(cvar(s.active ? "green" : "")), t: esc(s.name), s: `<a href="tel:${tel(s.phone)}">${tel(s.phone)}</a>`, r: nf(s.open_leads), rs: "открытых заявок" })), "Продавцы ещё не добавлены")],

  send: ["Отправить", "send", async () => (el) => {
    if (CLOUD && !CLOUD.canSend()) { el.innerHTML = '<div class="note">Отправка с телефона ещё не включена. Её включают на компьютере: CRM → «Настройки» → «Телефон». После этого понадобится новая ссылка.</div>'; return; }
    el.innerHTML = `${seg("what", [["file", "Файл в АгроУчёт"], ["account", "Соцсеть в CRM"]], WHAT)}<form class="panel send" novalidate></form><h2>Что отправлено</h2><div id="sent"></div>`;
    const f = el.querySelector("form"), box = el.querySelector("#sent");
    onSeg(el, "what", (v) => { if (f.dataset.busy) return; WHAT = v; go(true); });
    f.innerHTML = WHAT === "file" ? `${ME.firms.length > 1 ? `<label>Фирма<select name="firm">${ME.firms.map((x) => `<option value="${x.id}" ${x.id === FIRM ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>` : ""}
        <label>Файлы или фото<input type="file" name="files" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.rtf,.odt,.txt,image/*"></label>
        <label>Комментарий, если нужен<input name="note" maxlength="500" autocomplete="off"></label><div class="note" hidden></div><button class="btn">Отправить</button>
        <p class="muted small">Отсканировать на iPhone: «Файлы» → ⋯ → «Отсканировать документы», сохраните и выберите файл здесь. АгроУчёт сам прочтёт его и положит в нужную папку.</p>`
      : `<label>Соцсеть<select name="platform">${Object.entries(PLAT).map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></label>
        <label>Название<input name="name" maxlength="80" placeholder="Например: Instagram, запчасти" autocomplete="off"></label><label>Ник или адрес<input name="handle" maxlength="200" placeholder="@название" autocapitalize="off" autocomplete="off"></label>
        <div class="note" hidden></div><button class="btn">Добавить</button><p class="muted small">Аккаунт появится в CRM в разделе «Соцсети → WhatsApp», там же будет ссылка для профиля. Отвечать клиентам будет человек, не ИИ.</p>`;
    const msg = f.querySelector(".note"), b = f.querySelector("button"), label = b.textContent, say = (t) => { msg.textContent = t; msg.hidden = !t; };
    f.onsubmit = async (e) => {
      e.preventDefault(); say("");
      const x = f.elements, files = WHAT === "file" ? [...x.files.files] : [null];
      if (!files.length) return say("Выберите файл");
      if (WHAT === "account" && !x.name.value.trim() && !x.handle.value.trim()) return say("Впишите название или ник");
      f.dataset.busy = b.disabled = true; let n = 0;
      try {
        for (const one of files) {
          const at = new Date().toISOString(), pre = files.length > 1 ? `Файл ${n + 1} из ${files.length}: ` : "";
          b.textContent = pre + "отправляю…";
          if (one) { const file = await toFile(one, n); await sendOne({ kind: "file", at, firm: x.firm ? +x.firm.value : FIRM, name: file.name, note: x.note.value.trim() }, file, (p) => { b.textContent = `${pre}${Math.round(p * 100)} %`; }); }
          else await sendOne({ kind: "account", at, platform: x.platform.value, name: x.name.value.trim(), handle: x.handle.value.trim() }, null, () => {});
          n++;
        }
        f.reset(); b.textContent = "Отправлено ✓"; setTimeout(() => { b.textContent = label; }, 2500);
      } catch (err) {
        if (err.auth || err instanceof Auth) { if (CLOUD) await CLOUD.forget(); forget(); return login(err.message); }
        say((n ? `Отправлено ${n} из ${files.length}. ` : "") + err.message); b.textContent = label;
        if (n && x.files) { const left = new DataTransfer(); files.slice(n).forEach((z) => left.items.add(z)); x.files.files = left.files; } // повтор отправит только оставшиеся
      }
      delete f.dataset.busy; b.disabled = false; SENT();
    };
    const mine = (SENT = async () => { if (!box.isConnected) return; const a = await sentList(); if (box.isConnected) box.innerHTML = list(a.map((d) => it({ l: dot(d.c), t: esc(d.title), s: [d.text, [d.who, when(d.at)].filter(Boolean).map(esc).join(" · ")].filter(Boolean).join("<br>") })), "Пока ничего"); });
    const first = mine();
    const timer = setInterval(() => { if (!box.isConnected) return clearInterval(timer); if (!document.hidden) CLOUD ? sync() : mine(); }, 60000);
    return first;
  }],

  more: ["Ещё", "more", async () => (el) => {
    const tip = addHome ? `<div class="note">Теперь откройте меню браузера: на iPhone «Поделиться» → «На экран „Домой“», на Android ⋮ → «Добавить на главный экран». В новом значке войдите ещё раз.</div>` : ""; addHome = false;
    el.innerHTML = `${tip}${CLOUD ? cloudStamp() : ""}<div class="acts"><button class="btn ghost" id="theme">${root.dataset.theme === "dark" ? "Светлая тема" : "Тёмная тема"}</button><button class="btn ghost" id="out">Выйти</button></div>${CLOUD ? `<button class="btn ghost full" id="homescr">Поставить на экран «Домой»</button>` : ""}
      <p class="muted small">Вы вошли как ${esc(ME.user)}. Отсюда можно смотреть и отправлять новое. Изменить или удалить данные можно только на компьютере.</p>`;
    el.querySelector("#theme").onclick = () => { const t = root.dataset.theme === "dark" ? "light" : "dark"; setTheme(t); LS.set("theme", t); go(); };
    if (CLOUD) el.querySelector("#homescr").onclick = () => { addHome = true; CLOUD.home(); };
    el.querySelector("#out").onclick = async () => { if (CLOUD) await CLOUD.forget(); else await fetch("/logout", { method: "POST" }).catch(() => {}); forget(); login(); };
  }],
};
const cloudStamp = () => { const at = CLOUD.at(), old = Date.now() - new Date(at) > 3 * 3600e3; return `<div class="${old ? "note" : "stamp"}">Данные на ${when(at)}${old ? ". С тех пор компьютер в офисе ничего не присылал" : ""}</div>`; };

// ---------- отправка ----------
let WHAT = "file", SENT = null;
// Что стало с отправленным: из этого телефона, из CRM и из АгроУчёта. Последнее слово за АгроУчётом.
async function sentList() {
  const m = new Map(), get = (p) => api(p).catch(() => []), add = (d, c, text) => m.set(d.uid, { ...m.get(d.uid), uid: d.uid, at: d.sent || d.at || m.get(d.uid)?.at, who: d.who || "", title: d.title || d.name, c, text });
  const [mine, crm, ...firms] = await Promise.all([CLOUD ? CLOUD.sent() : [], get("crm/device"), ...ME.firms.map((f) => get(`agro/${f.id}/device`))]);
  for (const d of mine) add(d, "var(--none)", "В пути: компьютер в офисе ещё не забрал");
  for (const d of crm) add(d, cvar(d.ok ? (d.kind === "file" ? "yellow" : "green") : "red"), d.ok && d.kind === "file" ? "На компьютере, ждёт АгроУчёт" : (d.ok ? "" : "Не выполнено: ") + esc(d.detail));
  for (const d of firms.flat()) add(d, cvar({ done: "green", check: "yellow", wait: "yellow" }[d.state] || ""), { done: "Положен: " + esc(d.place), check: "Программа не уверена, ждёт проверки на компьютере", wait: "АгроУчёт читает файл", gone: "Удалён на компьютере" }[d.state]);
  return [...m.values()].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 100);
}
const EXT = /\.(pdf|docx?|odt|rtf|jpe?g|png|xlsx?|txt)$/i;
async function toFile(f, i) {
  let name = f.name || "Файл";
  if (f.type.startsWith("image/") && !/\.(jpe?g|png)$/i.test(name) || /\.hei[cf]$/i.test(name)) { // HEIC с iPhone: АгроУчёт понимает только JPG и PNG
    try {
      const img = await createImageBitmap(f), k = Math.min(1, 2600 / Math.max(img.width, img.height)), cv = document.createElement("canvas");
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      f = await new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no()), "image/jpeg", 0.9)); name = name.replace(/\.[^.]*$/, "") + ".jpg";
    } catch { throw new Error(`«${name}» не открывается. Сохраните фото как JPG или отсканируйте в PDF.`); }
  }
  if (/^image\.(jpe?g|png)$/i.test(name)) name = `Фото ${when(new Date()).replace(":", "-")}${i ? " " + (i + 1) : ""}${name.slice(5)}`; // снято камерой: у всех одно имя
  if (!EXT.test(name)) throw new Error(`«${name}» не подходит. Можно PDF, Word, Excel и фото.`);
  if (!f.size) throw new Error(`«${name}» пустой`);
  if (f.size > 25 * 1048576) throw new Error(`«${name}» больше 25 МБ`);
  return new File([f], name, { type: f.type });
}
async function sendOne(meta, file, step) {
  const uid = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
  if (CLOUD) return CLOUD.send(uid, meta, file, step);
  let r;
  try { r = await fetch("/api/send", { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-Uid": uid, "X-Meta": btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(meta)))) }, body: file || "" }); }
  catch { throw new Error("Нет связи с офисным компьютером, не отправлено."); }
  if (r.status === 401) throw new Auth("Войдите ещё раз");
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Не получилось отправить");
}

// ---------- каркас ----------
const TABS = [["stock", "Склад"], ["charts", "Графики"], ["history", "История"], ["crm", "CRM"], ["send", "Отправить"]];
const setTitle = (t) => { const h = top_.querySelector("h1"); if (h) h.textContent = t; document.title = t + " — " + (BRAND.short || ""); };
const mark = () => `<span class="mark">${BRAND.logo ? `<img src="${esc(BRAND.logo)}" alt="">` : esc((BRAND.short || "A").trim()[0].toUpperCase())}</span>`;

function frame(name) {
  const [title, tab] = PAGES[name], firm = ME.firms.find((f) => f.id === FIRM), root_ = TABS.some(([k]) => k === name);
  root.style.setProperty("--firm", color(firm?.color || "#c8102e")); root.style.setProperty("--acc", tab === "crm" ? "var(--crm)" : "var(--firm)");
  const other = CUR === "USD" ? "TJS" : "USD";
  top_.innerHTML = `<div class="bar1">${root_ ? mark() : `<button class="back" aria-label="Назад">${icon("back")}</button>`}<h1></h1>${name === "more" ? "" : `<a class="cur gear" href="#more" aria-label="Ещё: тема и выход">${icon("more")}</a>`}<button class="cur" aria-label="Показать суммы в другой валюте: ${sym(other)}">${sym(CUR)}</button></div>`;
  setTitle(title);
  const b = top_.querySelector(".back"); if (b) b.onclick = () => (history.length > 1 ? history.back() : (location.hash = TABS.some(([k]) => k === tab) ? tab : "stock"));
  top_.querySelector("button.cur").onclick = () => { CUR = other; LS.set("cur", CUR); go(true); };
  if (!tabs.children.length) tabs.innerHTML = TABS.map(([k, n]) => `<a href="#${k}">${icon(k)}${n}</a>`).join("");
  TABS.forEach(([k], i) => (k === tab ? tabs.children[i].setAttribute("aria-current", "page") : tabs.children[i].removeAttribute("aria-current")));
  top_.hidden = tabs.hidden = false;
}

// Кнопки фирм стоят на самой странице, а не в шапке: так шапка везде одной высоты и ничего не прыгает.
function firmBar(name) {
  const tab = PAGES[name][1];
  if (tab === "crm" || tab === "send" || name === "more" || !ME || ME.firms.length < 2) return [];
  const el = document.createElement("div"); el.className = "firms";
  el.innerHTML = ME.firms.map((f) => `<button data-f="${f.id}" aria-pressed="${f.id === FIRM}">${esc(f.name)}</button>`).join("");
  el.querySelectorAll("button").forEach((x) => (x.onclick = () => { FIRM = +x.dataset.f; LS.set("firm", FIRM); MONEY = null; AN.pick = null; if (name === "product") location.hash = "stock"; else go(); })); // у другой фирмы свои товары
  return [el];
}

// Старая страница плавно переходит в новую; где браузер так не умеет, новая просто встаёт на место целиком.
async function swap(fill) {
  if (!document.startViewTransition || document.hidden) return fill();
  const t = document.startViewTransition(fill); t.ready.catch(() => {}); t.finished.catch(() => {});
  return t.updateCallbackDone;
}

// Прежняя страница остаётся на экране, пока новая не готова: шапка, вкладка и содержимое меняются вместе, без мигания.
async function go(keep) {
  const my = ++seq, [n, ...args] = location.hash.slice(1).split("/"), name = addHome ? "more" : Object.hasOwn(PAGES, n) ? n : "stock", y = scrollY;
  const slow = setTimeout(() => { if (my !== seq || keep === true) return; if (ME) frame(name); const w = document.createElement("div"); w.className = "empty"; w.textContent = "Загружаю…"; view.replaceChildren(...firmBar(name), w); scrollTo(0, 0); }, 250);
  try {
    if (!ME) {
      ME = await api("me");
      if (!ME.firms.some((f) => f.id === FIRM)) FIRM = ME.firms[0]?.id || 0;
      if (!CUR) CUR = ME.currency;
    }
    if (my !== seq) return;
    const res = await PAGES[name][2](...args.map(decodeURIComponent));
    if (my !== seq) return;
    clearTimeout(slow);
    await swap(async () => {
      if (my !== seq) return;
      frame(name);
      const el = document.createElement("div"); let rest;
      view.replaceChildren(...firmBar(name), el); // сначала на страницу: графику нужна его ширина
      if (typeof res === "function") rest = res(el); else el.innerHTML = res;
      scrollTo(0, keep === true ? y : 0);
      if (rest) await Promise.race([rest, new Promise((r) => setTimeout(r, 200))]); // список догружается: показываем вместе с ним
    });
    loadedAt = Date.now();
  } catch (e) {
    if (my !== seq) return;
    clearTimeout(slow);
    if (e instanceof Auth) { forget(); return login(); }
    if (ME) frame(name);
    view.innerHTML = `<div class="note">${esc(e.message)}</div><button class="btn">Повторить</button>`;
    view.querySelector("button").onclick = () => go();
    view.prepend(...firmBar(name));
  }
}

function login(msg = "") {
  seq++;
  if (CLOUD && !CLOUD.hasLink()) return askLink();
  top_.hidden = tabs.hidden = true; root.style.setProperty("--acc", "var(--crm)"); document.title = "Вход";
  view.innerHTML = `<form class="login">${mark()}<h1>${esc(BRAND.short || "")} — вход</h1><div class="note" ${msg ? "" : "hidden"}>${esc(msg)}</div>
    <label>Имя<input name="name" autocomplete="username" required></label><label>Пароль<input name="password" type="password" autocomplete="current-password" required></label><button class="btn">Войти</button></form>`;
  const f = view.querySelector("form"), err = f.querySelector(".note"), b = f.querySelector("button");
  f.onsubmit = async (e) => {
    e.preventDefault(); b.disabled = true; b.textContent = "Вхожу…"; err.hidden = true;
    try {
      if (CLOUD) { await CLOUD.login(f.elements.name.value, f.elements.password.value); brand(CLOUD.brand()); return go(); }
      const r = await fetch("/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.elements.name.value, password: f.elements.password.value }) });
      if (r.ok) return go();
      err.textContent = (await r.json()).error;
    } catch (x) { err.textContent = CLOUD ? x.message : "Нет связи с офисным компьютером"; }
    err.hidden = false; b.disabled = false; b.textContent = "Войти";
  };
}

function askLink() {
  top_.hidden = tabs.hidden = true; document.title = "Просмотр";
  view.innerHTML = `<form class="login">${mark()}<h1>Вставьте ссылку</h1><div class="note" hidden></div><label>Ссылка, которую вам прислали<input name="link" autocomplete="off" required></label><button class="btn">Дальше</button></form>`;
  const f = view.querySelector("form"), err = f.querySelector(".note");
  f.onsubmit = async (e) => { e.preventDefault(); try { await CLOUD.setLink(f.elements.link.value); go(); } catch (x) { err.textContent = x.message; err.hidden = false; } };
}

addEventListener("hashchange", () => go());
document.addEventListener("visibilitychange", () => { if (document.hidden) return; if (CLOUD) return sync(); if (ME && Date.now() - loadedAt > 60000 && !view.contains(document.activeElement)) { forget(); go(true); } });

const brand = (b) => { if (!b) return; BRAND = b; if (b.own) root.style.setProperty("--crm", color(b.color)); };
// Сначала показываем то, что уже есть в телефоне, потом тихо проверяем новое.
async function sync() {
  try { if (await CLOUD.refresh()) { forget(); brand(CLOUD.brand()); if (location.hash === "#send" && SENT) { ME = await api("me"); return SENT(); } if (!view.contains(document.activeElement) || document.activeElement.tagName !== "INPUT") go(true); } }
  catch (e) { if (e.auth) { forget(); login(e.message); } else if (e.dead) view.insertAdjacentHTML("afterbegin", `<div class="note">${esc(e.message)}</div>`); }
}
if (CLOUD) {
  CLOUD.ready.catch(() => {}).then(() => { brand(CLOUD.brand()); return go(); }).then(sync);
  setInterval(() => { if (!document.hidden) sync(); }, 300000);
} else fetch("/api/brand").then((r) => r.json()).then(brand).catch(() => {}).finally(() => go());
