// Просмотр CRM и АгроУчёта с телефона. Только чтение: сервер на этом порту ничего менять не умеет.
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
const size = (n) => (n > 1048576 ? nf(n / 1048576, 1) + " МБ" : Math.max(1, Math.round(n / 1024)) + " КБ");
const plural = (n, a, b, c) => `${nf(n)} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;

const I = {
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', leads: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  stock: '<path d="M3 8l9-5 9 5v9l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v9"/>', docs: '<path d="M3 6h6l2 3h10v10H3z"/>',
  more: '<path d="M4 7h16M4 12h16M4 17h16"/>', back: '<path d="M15 5l-7 7 7 7"/>', dl: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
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
const file = (t, id, q = "") => `/api/agro/${FIRM}/file/${t}/${id}${q}`;

// ---------- деньги: АгроУчёт считает в валюте фирмы, CRM — в своей базовой ----------
const code = (c) => ({ "$": "USD", USD: "USD", "смн": "TJS", "сомони": "TJS", TJS: "TJS" })[c] || c;
const sym = (c) => ({ USD: "$", TJS: "смн" })[c] || c;
function money(v, from) {
  if (v === null || v === undefined || v === "") return "—";
  const f = code(from || MONEY?.currency || "$"), rate = num(MONEY?.rate2) || num(ME.currency.usd_rate);
  let x = num(v), c = f;
  if (CUR && CUR !== f && rate > 0) { if (f === "USD" && CUR === "TJS") { x *= rate; c = CUR; } else if (f === "TJS" && CUR === "USD") { x /= rate; c = CUR; } }
  return `${nf(x, Math.abs(x) >= 1000 ? 0 : 2)} ${esc(sym(c))}`;
}
const asIs = (v, c) => (v === null || v === undefined || v === "" ? "" : `${nf(v)} ${esc(c || MONEY?.currency || "")}`); // суммы в документах — как написаны

// ---------- кусочки страниц ----------
const it = ({ href, l = "", t, s, r, rs }) => `<${href ? `a href="${href}"` : "div"} class="it">${l}<div class="m"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ""}</div>${r || rs ? `<div class="r">${r || ""}${rs ? `<div class="s">${rs}</div>` : ""}</div>` : ""}</${href ? "a" : "div"}>`;
const list = (a, empty = "Пока пусто") => `<div class="list">${a.length ? a.join("") : `<div class="empty">${empty}</div>`}</div>`;
const stat = (n, v, href) => `<${href ? `a href="${href}"` : "div"} class="stat"><span>${n}</span><b>${v}</b></${href ? "a" : "div"}>`;
const kv = (rows) => { const x = rows.filter(([, v]) => v !== "" && v !== null && v !== undefined); return x.length ? `<div class="list">${x.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><b>${v}</b></div>`).join("")}</div>` : ""; };
const dot = (c) => `<span class="dot" style="background:${c}"></span>`;
const folder = (c) => `<svg class="fold" viewBox="0 0 34 28" aria-hidden="true"><path fill="${color(c)}" d="M3 3h10l3 4h15a3 3 0 013 3v13a3 3 0 01-3 3H3a3 3 0 01-3-3V6a3 3 0 013-3z"/></svg>`;
const chips = (a, cur) => `<div class="chips">${a.map(([h, n, v]) => `<a href="${h}" aria-pressed="${v === cur}">${n}</a>`).join("")}</div>`;
const hbars = (rows, val, label, fmt) => { const mx = Math.max(...rows.map((r) => Math.abs(val(r))), 1e-9); return rows.length ? `<div class="list">${rows.map((r) => `<div class="hb"><div><span>${label(r)}</span><b>${fmt(r)}</b></div><p><i style="width:${Math.max(1, Math.abs(val(r)) / mx * 100)}%${r.color ? `;background:${color(r.color)}` : ""}"></i></p></div>`).join("")}</div>` : list([]); };
const IMG = /\.(jpe?g|png|webp|gif)$/i;
function fileRow(f, t) {
  const ext = (/\.([^.]{1,5})$/.exec(f.name) || [, "файл"])[1].toUpperCase(), img = IMG.test(f.name), u = file(t, f.id);
  return `<div class="it">${img ? `<img class="ph" loading="lazy" ${src(file(t, f.id, "?thumb=1"))} alt="">` : `<span class="ext">${esc(ext)}</span>`}
    <a class="m" href="${u}" ${img ? "data-img" : `target="_blank" rel="noopener"`}><div class="t">${esc(f.name)}</div><div class="s">${size(f.size)} · ${day(f.created)}</div></a>
    <a class="dl" href="${u}?dl=1" download aria-label="Скачать ${esc(f.name)}">${icon("dl")}</a></div>`;
}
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

const LEAD = { new: ["Новая заявка", "yellow"], in_work: ["Обсуждают / думает", "yellow"], won: ["Продано", "green"], lost: ["Отказ / нет ответа", "red"] };
const cvar = (c) => `var(--${c || "none"})`;
const PLAT = { instagram: "Instagram", tiktok: "TikTok", site: "Сайт", facebook: "Facebook", youtube: "YouTube", telegram: "Telegram", other: "Другое" };
const MOVE = { in: "Приём на склад", sale: "Продажа", writeoff: "Списание", return: "Возврат", adjust: "Пересчёт остатка", hist_sale: "Продажа (из файла)" };
const MON = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const tel = (p) => "+" + String(p).replace(/\D/g, "");
const leadRow = (l) => it({ href: "#client/" + l.contact_id, l: dot(cvar(LEAD[l.status]?.[1])), t: esc(l.contact_name || tel(l.contact_phone)), s: `${esc(l.product_name || "товар не уточнён")}${l.quantity ? " · " + esc(l.quantity) : ""}<br>${LEAD[l.status]?.[0] || esc(l.status)}${l.lost_reason ? ": " + esc(l.lost_reason) : ""}${l.seller_name ? " · " + esc(l.seller_name) : ""}`, rs: when(l.created_at).replace(" ", "<br>") });
const moveRow = (own) => (m) => it({ href: own ? "" : "#product/" + m.product_id, t: own ? MOVE[m.type] || esc(m.type) : esc(m.product), s: [own ? "" : MOVE[m.type] || esc(m.type), day(m.date), m.buyer && "кому: " + esc(m.buyer), m.supplier && "чей: " + esc(m.supplier), esc(m.note)].filter(Boolean).join(" · "), r: `<b class="${m.qty < 0 ? "bad" : ""}">${m.qty > 0 ? "+" : ""}${nf(m.qty)} ${esc(m.unit)}</b>`, rs: /sale/.test(m.type) ? money(-m.qty * m.price_unit) : "" });
const docRow = (d) => it({ href: "#doc/" + d.id, l: folder(d.color), t: esc(d.label), s: [esc(d.partner), esc(d.number ? d.title : ""), day(d.contract_date)].filter(Boolean).join(" · "), r: asIs(d.amount, d.currency), rs: d.files ? plural(d.files, "файл", "файла", "файлов") : "" });

const cloudStamp = () => { const at = CLOUD.at(), old = Date.now() - new Date(at) > 3 * 3600e3; return `<div class="${old ? "note" : "stamp"}">Данные на ${when(at)}${old ? ". С тех пор компьютер в офисе ничего не присылал" : ""}</div>`; };

// ---------- страницы: [название, чья (crm | agro), вкладка, что рисует] ----------
const PAGES = {
  home: ["Обзор", "crm", "home", async () => {
    const [o, leads, d] = await Promise.all([api("crm/overview"), api("crm/leads?limit=5"), FIRM ? agro("dashboard").catch((e) => { if (e instanceof Auth) throw e; return { error: e.message }; }) : { error: ME.agro_error }]);
    const tip = addHome ? `<div class="note">Теперь откройте меню браузера: на iPhone «Поделиться» → «На экран „Домой“», на Android ⋮ → «Добавить на главный экран». В новом значке войдите ещё раз.</div>` : ""; addHome = false;
    return `${tip}${CLOUD ? cloudStamp() : ""}<h2>CRM <small>за 7 дней</small></h2><div class="stats">${stat("Открытые заявки", nf(o.open_leads), "#leads")}${stat("Новые клиенты", nf(o.new_contacts_7d), "#clients")}${stat("Переходы из соцсетей", nf(o.clicks_7d), "#social")}${stat("Продано за 30 дней", nf(o.won_leads_30d), "#leads/won")}</div>
      <h2>АгроУчёт <small>${esc(ME.firms.find((f) => f.id === FIRM)?.name || "")}</small></h2>
      ${d.error ? `<div class="note">${esc(d.error)}</div>` : `<div class="stats">${stat("Продажи за месяц", money(d.revenue), "#sales")}${stat("Прибыль за месяц", money(d.profit), "#sales")}${stat("Товар на складе", money(d.stock_cost), "#stock")}${stat("Товаров в наличии", `${nf(d.in_stock)} из ${nf(d.products)}`, "#stock")}</div>
        ${d.low.length ? `<h2>Заканчивается</h2>${list(d.low.slice(0, 10).map((p) => it({ href: "#product/" + p.id, t: esc(p.name), s: `минимум ${nf(p.min_qty)} ${esc(p.unit)}`, r: `<b class="bad">${nf(p.stock)} ${esc(p.unit)}</b>` })))}` : ""}`}
      <h2>Последние заявки <a href="#leads">Все</a></h2>${list(leads.map(leadRow), "Заявок пока нет")}`;
  }],
  leads: ["Заявки", "crm", "leads", async (st = "") => {
    const a = await api(`crm/leads?limit=500&status=${encodeURIComponent(st)}`);
    return (el) => { el.innerHTML = chips([["#leads", "Все", ""], ["#leads/new", "Новые", "new"], ["#leads/in_work", "Думают", "in_work"], ["#leads/won", "Продано", "won"], ["#leads/lost", "Отказ", "lost"]], st) + "<div></div>"; finder(el.lastElementChild, a, leadRow, { hay: (l) => [l.contact_name, l.contact_phone, l.product_name, l.seller_name, l.note].join(" "), ph: "Клиент, телефон, товар", empty: "Таких заявок нет" }); };
  }],
  clients: ["Клиенты и чаты", "crm", "more", async () => {
    const a = await api("crm/contacts?limit=1000");
    return (el) => finder(el, a, (c) => it({ href: "#client/" + c.id, l: dot(cvar(c.color)), t: esc(c.name || tel(c.phone)), s: esc((c.last_message || "").slice(0, 90)), rs: when(c.last_seen).replace(" ", "<br>") }), { hay: (c) => [c.name, c.phone, c.note, c.last_message].join(" "), ph: "Имя, телефон, сообщение", empty: "Клиентов пока нет" });
  }],
  client: ["Клиент", "crm", "leads", async (id) => {
    const { contact: c, messages, leads, wa_link } = await api("crm/contacts/" + +id);
    return `<div class="head"><div class="t">${esc(c.name || "Без имени")}</div><div class="muted">${tel(c.phone)}${c.source_name ? " · " + esc(c.source_name) : ""}</div></div>
      <div class="acts"><a class="btn" href="tel:${tel(c.phone)}">Позвонить</a>${/^https:/.test(wa_link) ? `<a class="btn ghost" href="${esc(wa_link)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}</div>
      ${c.note ? `<div class="note">${esc(c.note)}</div>` : ""}
      ${leads.length ? `<h2>Заявки</h2>${list(leads.map((l) => it({ l: dot(cvar(LEAD[l.status]?.[1])), t: esc(l.product_name || "Товар не уточнён"), s: [LEAD[l.status]?.[0], esc(l.lost_reason), esc(l.quantity), l.seller_name && "продавец: " + esc(l.seller_name), esc(l.note)].filter(Boolean).join(" · "), r: l.amount ? money(l.amount, ME.currency.base) : "", rs: when(l.created_at).slice(0, 10) })))}` : ""}
      <h2>Переписка</h2>${messages.length ? messages.map((m) => `<div class="msg ${m.direction === "out" ? "out" : ""}">${esc(m.body)}<time>${m.direction === "out" ? (m.author === "ai" ? "ИИ · " : "Мы · ") : ""}${when(m.created_at)}</time></div>`).join("") : list([], "Сообщений нет")}`;
  }],
  demand: ["Спрос", "crm", "more", async (d = "30") => {
    const [a, lost] = await Promise.all([api("crm/demand?days=" + +d), api("crm/lost?days=" + +d)]);
    const asks = (r) => plural(r.requests, "раз", "раза", "раз");
    return `${chips([["#demand/7", "7 дней", "7"], ["#demand/30", "30 дней", "30"], ["#demand/90", "90 дней", "90"]], d)}
      <h2>Чаще всего спрашивают</h2>${hbars(a.top, (r) => r.requests, (r) => `${esc(r.name)}${r.in_stock ? "" : ' <span class="bad small">нет на складе</span>'}`, asks)}
      <h2>Спрашивают, а в каталоге нет</h2>${hbars(a.unmet, (r) => r.requests, (r) => esc(r.name), asks)}
      <h2>Почему не купили</h2>${hbars(lost, (r) => r.count, (r) => esc(r.reason), (r) => nf(r.count))}`;
  }],
  social: ["Соцсети", "crm", "more", async (d = "30") => {
    const a = await api("crm/social?days=" + +d);
    return `${chips([["#social/7", "7 дней", "7"], ["#social/30", "30 дней", "30"], ["#social/90", "90 дней", "90"]], d)}
      ${a.accounts.length ? a.accounts.map((x) => `<h2>${esc(x.name)} <small>${PLAT[x.platform] || esc(x.platform)}</small></h2><div class="stats">${stat("Переходы", nf(x.clicks))}${stat("Написали", nf(x.contacts))}${stat("Заявки", nf(x.leads))}${stat("Продано", nf(x.won))}</div>`).join("") : list([], "Ссылки на соцсети ещё не добавлены в CRM")}
      <h2>Написали напрямую</h2><div class="stats">${stat("Клиенты", nf(a.no_source.contacts))}${stat("Заявки", nf(a.no_source.leads))}</div>`;
  }],
  sellers: ["Продавцы", "crm", "more", async () => list((await api("crm/sellers")).map((s) => it({ l: dot(cvar(s.active ? "green" : "")), t: esc(s.name), s: `<a href="tel:${tel(s.phone)}">${tel(s.phone)}</a>`, r: nf(s.open_leads), rs: "открытых заявок" })), "Продавцы ещё не добавлены")],

  stock: ["Склад", "agro", "stock", async (cat = "") => {
    const all = await agro("products"), cats = new Map(all.map((p) => [String(p.cid), p.cat]));
    const a = cat === "in" ? all.filter((p) => p.stock > 0) : cat ? all.filter((p) => String(p.cid) === cat) : all;
    return (el) => { el.innerHTML = chips([["#stock", "Все", ""], ["#stock/in", "В наличии", "in"], ...[...cats].map(([k, n]) => ["#stock/" + k, esc(n), k])], cat) + "<div></div>";
      finder(el.lastElementChild, a, (p) => it({ href: "#product/" + p.id, l: p.photo ? `<img class="ph" loading="lazy" ${src(file("att", p.photo, "?thumb=1"))} alt="">` : `<span class="ph">${dot(color(p.cat_color))}</span>`, t: esc(p.name), s: [p.brand, p.model, p.size, p.article].filter(Boolean).map(esc).join(" · ") || esc(p.cat), r: `<b class="${p.stock <= 0 ? "bad" : ""}">${nf(p.stock)} ${esc(p.unit)}</b>`, rs: money(p.price) }), { hay: (p) => [p.name, p.brand, p.model, p.size, p.article, p.cat, p.note].join(" "), ph: "Название, модель, размер", empty: "Товаров нет" }); };
  }],
  product: ["Товар", "agro", "stock", async (id) => {
    const p = await agro("products/" + +id);
    return `${p.photos.length ? `<div class="photos">${p.photos.map((f) => `<button data-img href="${file("att", f.id)}"><img ${src(file("att", f.id, "?thumb=1"))} alt="${esc(p.name)}"></button>`).join("")}</div>` : ""}
      <div class="head"><div class="t">${esc(p.name)}</div><div class="muted">${esc(p.cat)}</div></div>
      <div class="stats">${stat("На складе", `${nf(p.stock)} ${esc(p.unit)}`)}${stat("Цена продажи", money(p.price))}${stat("Обошёлся за 1", money(p.cost))}${stat("Прибыль с 1", p.price !== null && p.cost !== null ? money(p.price - p.cost) : "—")}</div>
      <h2>Данные</h2>${kv([["Бренд", esc(p.brand)], ["Модель", esc(p.model)], ["Размер", esc(p.size)], ["Артикул", esc(p.article)], ["Вес", p.weight ? nf(p.weight) + " кг" : ""], ["Объём", p.volume ? nf(p.volume) + " м³" : ""], ["Минимальный остаток", p.min_qty ? `${nf(p.min_qty)} ${esc(p.unit)}` : ""], ["Заметка", esc(p.note)]]) || list([], "Подробности не заполнены")}
      <h2>История склада</h2>${list(p.moves.map(moveRow(true)), "Движений ещё не было")}`;
  }],
  moves: ["История склада", "agro", "more", async () => {
    const a = await agro("moves");
    return (el) => finder(el, a, moveRow(false), { hay: (m) => [m.product, MOVE[m.type], m.buyer, m.supplier, m.note, day(m.date)].join(" "), ph: "Товар, покупатель, дата", empty: "Движений ещё не было" });
  }],
  sales: ["Продажи и прибыль", "agro", "more", async (y = "") => {
    const a = await agro("sales?year=" + encodeURIComponent(y)), sum = (k) => a.months.reduce((s, m) => s + num(m[k]), 0);
    return (el) => {
      let key = "revenue", pick = 0;
      const draw = () => {
        const by = new Map(a.months.map((m) => [m.month, m])), v = (m) => num(by.get(m)?.[key]), mx = Math.max(...MON.map((_, i) => Math.abs(v(i + 1))), 1e-9);
        el.innerHTML = `${chips(a.years.map((x) => ["#sales/" + x, x, x]), a.year)}
          <div class="stats">${stat("Продажи за год", money(sum("revenue")))}${stat("Прибыль за год", money(sum("profit")))}</div>
          <h2>По месяцам</h2><div class="chips">${[["revenue", "Продажи"], ["profit", "Прибыль"]].map(([k, n]) => `<button data-k="${k}" aria-pressed="${k === key}">${n}</button>`).join("")}</div>
          <div class="chart"><output>${pick ? `${MON[pick - 1]}: <b>${money(v(pick))}</b>` : '<span class="muted small">Нажмите на месяц, чтобы увидеть сумму</span>'}</output><div class="cols">${MON.map((n, i) => `<button data-m="${i + 1}" aria-pressed="${!pick || pick === i + 1}" aria-label="${n}: ${money(v(i + 1))}"><i class="${v(i + 1) < 0 ? "neg" : ""}" style="height:${v(i + 1) ? Math.max(3, Math.abs(v(i + 1)) / mx * 120) : 1}px"></i><span>${n.slice(0, 3)}</span></button>`).join("")}</div></div>
          ${[["categories", "По категориям"], ["products", "По товарам"], ["suppliers", "По поставщикам"], ["buyers", "По покупателям"]].map(([k, n]) => `<h2>${n}</h2>${hbars([...a[k]].sort((x, z) => num(z[key]) - num(x[key])).slice(0, 15), (r) => num(r[key]), (r) => esc(r.name), (r) => money(num(r[key])))}`).join("")}`;
        el.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => { key = b.dataset.k; draw(); }));
        el.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { pick = pick === +b.dataset.m ? 0 : +b.dataset.m; draw(); }));
      };
      draw();
    };
  }],
  purchases: ["Закупки", "agro", "more", async () => {
    const a = await agro("purchases");
    return (el) => finder(el, a, (p) => it({ href: "#purchase/" + p.id, l: dot(cvar(p.status === "received" ? "green" : "yellow")), t: esc(p.supplier || p.names || "Закупка № " + p.id), s: `${day(p.date)} · ${p.status === "received" ? "на складе" : "расчёт"}${p.supplier && p.names ? "<br>" + esc(p.names) : ""}`, r: money(p.cost), rs: nf(p.qty) + " шт" }), { hay: (p) => [p.supplier, p.names, p.note, day(p.date)].join(" "), ph: "Поставщик, товар, дата", empty: "Закупок ещё нет" });
  }],
  purchase: ["Закупка", "agro", "more", async (id) => {
    const p = await agro("purchases/" + +id), how = (c) => ({ p: `${nf(c.value)} % от цены завода`, a: `${nf(c.value)} % от цены с расходами выше`, u: `${money(c.value)} за 1 шт`, s: `${money(c.value)} на партию` })[c.mode] || nf(c.value);
    return `<div class="head"><div class="t">${esc(p.supplier || "Закупка № " + p.id)}</div><div class="muted">${day(p.date)} · ${p.status === "received" ? "принято на склад" : "расчёт, ещё не на складе"}</div></div>
      <div class="stats">${stat("Цена завода", money(p.factory))}${stat("Обошлось всего", money(p.cost))}${stat("Продадим на", money(p.sale))}${stat("Прибыль", money(p.sale - p.cost))}</div>
      <h2>Товары</h2>${list(p.items.map((x) => it({ href: x.product_id ? "#product/" + x.product_id : "", t: esc(x.name), s: `${nf(x.qty)} шт · завод ${money(x.factory_price)} · обошёлся ${money(x.cost_unit)}`, r: money(x.sale_unit), rs: "продажа за 1" })))}
      <h2>Расходы</h2>${kv([["Машина", esc(p.transport)], ["Перевозка", p.trip_cost ? money(p.trip_cost * Math.max(p.trips || 1, 1)) : ""], ...(p.costs || []).filter((c) => num(c.value)).map((c) => [c.name, how(c)]), ["Заметка", esc(p.note)]]) || list([], "Расходы не указаны")}`;
  }],
  transports: ["Логистика", "agro", "more", async () => {
    const a = await agro("transports");
    return a.length ? a.map((t) => `<h2>${esc(t.name)}</h2>${kv([["Шофёр", esc(t.driver)], ["Телефон", t.phone ? `<a href="tel:${esc(t.phone.replace(/[^\d+]/g, ""))}">${esc(t.phone)}</a>` : ""], ["Цена рейса", t.trip_cost ? money(t.trip_cost) : ""], ["Берёт", [t.max_weight && nf(t.max_weight) + " кг", t.max_volume && nf(t.max_volume) + " м³"].filter(Boolean).join(", ")], ["Прицеп", [t.trailer_weight && nf(t.trailer_weight) + " кг", t.trailer_volume && nf(t.trailer_volume) + " м³"].filter(Boolean).join(", ")], ["Заметка", esc(t.note)]])}${t.files.length ? `<div style="height:10px"></div>${list(t.files.map((f) => fileRow(f, "att")))}` : ""}`).join("") : list([], "Машин ещё нет");
  }],
  docs: ["Документы", "agro", "docs", async (kind = "", id = "") => {
    const q = kind === "s" ? "section=" + +id : kind === "p" ? "partner=" + +id + (location.hash.split("/")[3] ? "&section=" + +location.hash.split("/")[3] : "") : "";
    const a = await agro("docs?" + q), who = kind === "p" && a.partners.find((p) => p.id === +id), sid = kind === "s" ? +id : +(location.hash.split("/")[3] || 0), sec = a.sections.find((s) => s.id === sid);
    return (el) => {
      if (who || sec) setTitle(sec ? sec.name : who.name);
      const folders = sec ? "" : `<h2>Папки</h2>${list(a.sections.filter((s) => !who || s.docs).map((s) => it({ href: who ? `#docs/p/${who.id}/${s.id}` : "#docs/s/" + s.id, l: folder(s.color), t: esc(s.name), rs: s.docs ? `${plural(s.docs, "запись", "записи", "записей")}${s.files ? `<br>${plural(s.files, "файл", "файла", "файлов")}` : ""}` : "пусто" })), "Документов ещё нет")}`;
      const KIND = { supplier: "поставщик", buyer: "покупатель", other: "другое" };
      el.innerHTML = `${who ? kv([["Страна", esc(who.country)], ["Контакт", esc(who.contact)], ["Заметка", esc(who.note)]]) : ""}<div id="find"></div>${folders}
        ${kind ? "" : `<h2>Фирмы-партнёры</h2>${list(a.partners.map((p) => it({ href: "#docs/p/" + p.id, t: esc(p.name), s: [KIND[p.kind], esc(p.country)].filter(Boolean).join(" · "), rs: plural(p.docs, "запись", "записи", "записей") })))}`}`;
      const box = el.querySelector("#find"); let timer;
      box.innerHTML = `<input class="find" type="search" placeholder="Номер, товар, фирма, имя файла" aria-label="Поиск по документам" enterkeyhint="search" ${who ? 'style="margin-top:12px"' : ""}><div></div>`;
      const out = box.lastElementChild, show = (docs, t) => { out.innerHTML = `<h2>${t}</h2><div></div>`; finder(out.lastElementChild, docs, docRow, { empty: t === "Найдено" ? "Ничего не нашлось" : "Здесь пока пусто" }); };
      const start = () => (sec || who ? show(a.docs, "Записи") : show(a.docs.slice(0, 5), "Последние"));
      start();
      box.firstElementChild.oninput = (e) => { clearTimeout(timer); const w = e.target.value.trim(); timer = setTimeout(async () => { if (!w) return start(); try { const r = await agro(`docs?${q}&q=${encodeURIComponent(w)}`); if (e.target.value.trim() === w) show(r.docs, "Найдено"); } catch (x) { out.innerHTML = `<div class="note">${esc(x.message)}</div>`; } }, 300); };
    };
  }],
  doc: ["Документ", "agro", "docs", async (id) => {
    const d = await agro("docs/" + +id), c = d.section?.config || {}, lab = c.labels || {}, F = d.data.fields || {}, dt = d.data.docs || {}, items = d.data.items || [];
    const val = (f, v) => (!v ? "" : f.type === "date" ? day(v) : f.type === "num" ? nf(v) : f.type === "choice" ? esc((f.options || []).find((o) => o.key === v)?.name || v) : esc(v));
    const T = { goods: [["name"], ["qty", "шт"], ["price", "за 1"]], costs: [["name"], ["number", "№"], ["amount", ""]], stores: [["name"], ["store", "склад"], ["qty", "шт"]], pricing: [["name"], ["cost", "обошёлся"], ["markup", "наценка, %"], ["price", "продажа"]], own: (c.cols || []).map((x) => [x.key, x.label]) }[c.table];
    const M = new Set(["price", "amount", "cost"]), itemRow = (r) => it({ t: esc(r[T[0][0]] || "—"), s: T.slice(1).filter(([k]) => r[k]).map(([k, n]) => `${esc(n)} ${c.table !== "own" && M.has(k) ? asIs(r[k], d.currency) : esc(r[k])}`).join(" · "), r: c.table === "goods" && num(r.qty) * num(r.price) ? asIs(num(r.qty) * num(r.price), d.currency) : "" });
    const subs = (c.subs || []).map((s) => ({ s, files: d.files.filter((f) => f.kind === s.key), f: (s.fields || []).map((f) => [f.label, val(f, (dt[s.key] || {})[f.key])]).filter(([, v]) => v) })).filter((x) => x.files.length || x.f.length);
    const known = new Set((c.subs || []).map((s) => s.key)), own = d.files.filter((f) => !known.has(f.kind));
    return `<div class="head"><div class="t">${esc(d.label)}</div>${d.partner ? `<a href="#docs/p/${d.partner_id}">${esc(d.partner)}</a>` : ""}</div>
      ${kv([[lab.title || "Название", d.number ? esc(d.title) : ""], [lab.party || "Организация", d.supplier !== d.partner ? esc(d.supplier) : ""], ["Дата", day(d.contract_date)], [lab.amount || "Сумма", asIs(d.amount, d.currency)], ...(c.fields || []).map((f) => [f.label, val(f, F[f.key])]), ["Заметка", esc(d.note)]])}
      <h2>Файлы</h2>${list(own.map((f) => fileRow(f, "doc")), subs.some((x) => x.files.length) ? "Файлы лежат в документах ниже" : "Файлов нет")}
      ${subs.map((x) => `<h2>${esc(x.s.name)}</h2>${kv(x.f)}${x.files.length ? list(x.files.map((f) => fileRow(f, "doc"))) : ""}`).join("")}
      ${T && T.length && items.length ? `<h2>${{ goods: "Товары", costs: "Расходы", stores: "По складам", pricing: "Цены", own: "Таблица" }[c.table]}</h2>${list(items.map(itemRow))}` : ""}
      ${d.linked.length ? `<h2>Связанные документы</h2>${list(d.linked.map(docRow))}` : ""}
      ${d.purchase_id ? `<a class="btn ghost full" href="#purchase/${d.purchase_id}">Открыть закупку</a>` : ""}`;
  }],

  more: ["Ещё", "crm", "more", async () => {
    const g = (t, a) => `<h2>${t}</h2>${list(a.map(([h, n]) => it({ href: "#" + h, t: n })))}`;
    return (el) => {
      el.innerHTML = g("CRM", [["clients", "Клиенты и чаты"], ["demand", "Спрос"], ["social", "Соцсети"], ["sellers", "Продавцы"]]) + g("АгроУчёт", [["sales", "Продажи и прибыль"], ["purchases", "Закупки"], ["moves", "История склада"], ["transports", "Логистика"]])
        + `<div class="acts" style="margin-top:22px"><button class="btn ghost" id="theme">${root.dataset.theme === "dark" ? "Светлая тема" : "Тёмная тема"}</button><button class="btn ghost" id="out">Выйти</button></div>${CLOUD ? `<button class="btn ghost full" id="homescr">Поставить на экран «Домой»</button>` : ""}<p class="muted small">Вы вошли как ${esc(ME.user)}. Здесь можно только смотреть, изменения делаются на компьютере.</p>`;
      el.querySelector("#theme").onclick = () => { const t = root.dataset.theme === "dark" ? "light" : "dark"; setTheme(t); LS.set("theme", t); go(); };
      if (CLOUD) el.querySelector("#homescr").onclick = () => { addHome = true; CLOUD.home(); };
      el.querySelector("#out").onclick = async () => { if (CLOUD) await CLOUD.forget(); else await fetch("/logout", { method: "POST" }).catch(() => {}); ME = null; login(); };
    };
  }],
};

// ---------- каркас ----------
const TABS = [["home", "Обзор"], ["leads", "Заявки"], ["stock", "Склад"], ["docs", "Документы"], ["more", "Ещё"]];
const setTitle = (t) => { const h = top_.querySelector("h1"); if (h) h.textContent = t; document.title = t + " — " + (BRAND.short || ""); };
const mark = () => `<span class="mark">${BRAND.logo ? `<img src="${esc(BRAND.logo)}" alt="">` : esc((BRAND.short || "A").trim()[0].toUpperCase())}</span>`;

function frame(name, args) {
  const [title, side, tab] = PAGES[name], firm = ME.firms.find((f) => f.id === FIRM), root_ = TABS.some(([k]) => k === name) && !(name === "docs" && args[0]);
  root.style.setProperty("--firm", color(firm?.color || "#c8102e"));
  root.style.setProperty("--acc", side === "agro" ? "var(--firm)" : "var(--crm)");
  const other = CUR === "USD" ? "TJS" : "USD";
  top_.innerHTML = `<div class="bar1">${root_ ? mark() : `<button class="back" aria-label="Назад">${icon("back")}</button>`}<h1></h1><button class="cur" aria-label="Показать суммы в другой валюте: ${sym(other)}">${sym(CUR)}</button></div>
    ${(side === "agro" || name === "home") && ME.firms.length > 1 ? `<div class="firms">${ME.firms.map((f) => `<button data-f="${f.id}" aria-pressed="${f.id === FIRM}">${esc(f.name)}</button>`).join("")}</div>` : ""}`;
  setTitle(title);
  const b = top_.querySelector(".back"); if (b) b.onclick = () => (history.length > 1 ? history.back() : (location.hash = tab));
  top_.querySelector(".cur").onclick = () => { CUR = other; LS.set("cur", CUR); go(true); };
  top_.querySelectorAll("[data-f]").forEach((x) => (x.onclick = () => {
    FIRM = +x.dataset.f; LS.set("firm", FIRM); MONEY = null;
    const to = { product: "stock", stock: "stock", purchase: "purchases", doc: "docs", docs: "docs", sales: "sales" }[name]; // у другой фирмы свои номера записей
    if (to && location.hash !== "#" + to) location.hash = to; else go();
  }));
  tabs.innerHTML = TABS.map(([k, n]) => `<a href="#${k}" ${k === tab ? 'aria-current="page"' : ""}>${icon(k)}${n}</a>`).join("");
  top_.hidden = tabs.hidden = false;
}

async function go(keep) {
  const my = ++seq, [n, ...args] = location.hash.slice(1).split("/"), name = Object.hasOwn(PAGES, n) ? n : "home", y = scrollY;
  try {
    if (!ME) {
      ME = await api("me");
      if (!ME.firms.some((f) => f.id === FIRM)) FIRM = ME.firms[0]?.id || 0;
      if (!CUR) CUR = ME.currency.display;
    }
    if (my !== seq) return;
    frame(name, args);
    if (keep !== true) view.innerHTML = '<div class="empty">Загружаю…</div>';
    if (FIRM && !MONEY) { const f = FIRM, d = await agro("dashboard").catch((e) => { if (e instanceof Auth) throw e; return null; }); if (f === FIRM) MONEY = d && d.money; }
    const res = await PAGES[name][3](...args.map(decodeURIComponent));
    if (my !== seq) return;
    const el = document.createElement("div");
    if (typeof res === "function") res(el); else el.innerHTML = res;
    view.replaceChildren(el);
    scrollTo(0, keep === true ? y : 0);
    loadedAt = Date.now();
  } catch (e) {
    if (my !== seq) return;
    if (e instanceof Auth) { ME = null; return login(); }
    view.innerHTML = `<div class="note">${esc(e.message)}</div><button class="btn">Повторить</button>`;
    view.querySelector("button").onclick = () => go();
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

// Фото открываем поверх страницы: в приложении с экрана «Домой» у нового окна нет кнопки «Назад».
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-img]"); if (!a) return;
  e.preventDefault();
  const o = document.createElement("button"); o.className = "big"; o.setAttribute("aria-label", "Закрыть фото");
  o.innerHTML = `<img ${src(a.getAttribute("href"))} alt="">`; o.onclick = () => o.remove(); document.body.append(o); o.focus();
});
addEventListener("hashchange", () => { document.querySelector(".big")?.remove(); go(); });
document.addEventListener("visibilitychange", () => { if (CLOUD) { if (!document.hidden) sync(); return; } if (!document.hidden && ME && Date.now() - loadedAt > 60000 && !view.contains(document.activeElement)) go(true); });

const brand = (b) => { if (!b) return; BRAND = b; if (b.own) root.style.setProperty("--crm", color(b.color)); };
// Сначала показываем то, что уже есть в телефоне, потом тихо проверяем новое.
async function sync() {
  try { if (await CLOUD.refresh()) { ME = MONEY = null; brand(CLOUD.brand()); if (!view.contains(document.activeElement) || document.activeElement.tagName !== "INPUT") go(true); } }
  catch (e) { if (e.auth) { ME = null; login(e.message); } else if (e.dead) view.insertAdjacentHTML("afterbegin", `<div class="note">${esc(e.message)}</div>`); }
}
if (CLOUD) {
  CLOUD.ready.catch(() => {}).then(() => { brand(CLOUD.brand()); return go(); }).then(sync);
  setInterval(() => { if (!document.hidden) sync(); }, 300000);
} else fetch("/api/brand").then((r) => r.json()).then(brand).catch(() => {}).finally(() => go());
