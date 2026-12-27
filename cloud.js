// Источник данных для телефона, когда офисный компьютер выключен: зашифрованная копия из закрытого репозитория GitHub.
// Расшифровка идёт здесь, в телефоне. Последняя копия хранится в нём же (тоже зашифрованной) и видна без интернета.
"use strict";
window.CLOUD = (() => {
  const enc = new TextEncoder(), dec = new TextDecoder(), S = crypto.subtle;
  const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const unhex = (s) => Uint8Array.from(s.match(/../g) || [], (x) => parseInt(x, 16));
  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const authErr = (m = "") => Object.assign(new Error(m), { auth: true });

  // ---------- память телефона ----------
  const db = new Promise((ok, no) => { const r = indexedDB.open("agro-view", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const kv = async (mode, f) => { const d = await db; return new Promise((ok, no) => { const t = d.transaction("kv", mode), r = f(t.objectStore("kv")); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
  const get = (k) => kv("readonly", (s) => s.get(k)), put = (k, v) => kv("readwrite", (s) => s.put(v, k));
  const forget = async () => { B = KEY = null; await kv("readwrite", (s) => s.clear()); await caches.delete("files").catch(() => {}); };

  // ---------- ссылка ----------
  let LINK = null, B = null, KEY = null, NAME = "", checked = false;
  const parse = (s) => { const m = /#k=([\w-]+)/.exec(s || ""); if (!m) return null; try { const [repo, token] = dec.decode(b64(m[1])).split("|"); return repo && token ? { raw: m[1], repo, token } : null; } catch { return null; } };
  async function useLink(l) {
    const old = localStorage.getItem("link");
    if (old && old !== l.raw) { const o = parse("#k=" + old); if (!o || o.repo !== l.repo) await forget(); }
    localStorage.setItem("link", l.raw); LINK = l;
  }
  const ready = (async () => {
    const l = parse(location.hash) || parse("#k=" + localStorage.getItem("link"));
    if (l) await useLink(l);
    KEY = (await get("key")) || null; NAME = (await get("name")) || "";
    const d = KEY && (await get("data"));
    if (d) try { B = await unpack(d); } catch { await forget(); }
  })();

  // ---------- GitHub и шифр ----------
  async function fetchRaw(path, opt = {}) {
    let r;
    try { r = await fetch(`https://api.github.com/repos/${LINK.repo}/contents/${path}?ref=main`, { headers: { Authorization: "Bearer " + LINK.token, Accept: "application/vnd.github.raw+json" }, cache: "no-cache", ...opt }); }
    catch { throw new Error("Нет интернета. Проверьте связь и попробуйте ещё раз."); }
    if (r.status === 401) throw Object.assign(new Error("Ссылка больше не действует. Попросите новую."), { dead: true });
    if (r.status === 404) throw Object.assign(new Error("Этого ещё нет в копии. Попробуйте чуть позже."), { missing: true });
    if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? "Слишком много запросов. Попробуйте через несколько минут." : "Не получилось загрузить. Попробуйте ещё раз.");
    const t = await r.text(); // в хранилище лежит текст base64 (см. cloud/github.go, Upload)
    return Uint8Array.fromBase64 ? Uint8Array.fromBase64(t) : b64(t);
  }
  const open = async (key, name, b) => new Uint8Array(await S.decrypt({ name: "AES-GCM", iv: b.slice(0, 12), additionalData: enc.encode(name) }, key, b.slice(12)));
  async function unpack(b, key = KEY) {
    const z = new Blob([await open(key, "data", b)]).stream().pipeThrough(new DecompressionStream("gzip"));
    return JSON.parse(await new Response(z).text());
  }

  async function login(name, password) {
    await ready;
    if (!LINK) throw new Error("Сначала вставьте ссылку");
    name = name.trim().split(/\s+/).join(" ");
    const head = JSON.parse(dec.decode(await fetchRaw("head")));
    for (const u of head.users) {
      if (hex(await S.digest("SHA-256", enc.encode(u.salt + "|" + name.toLowerCase()))) !== u.id) continue;
      const pw = await S.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
      const h = await S.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(u.salt), iterations: +u.iter }, pw, 256);
      const mk = await S.importKey("raw", h, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const kek = await S.importKey("raw", await S.sign("HMAC", mk, enc.encode("agro-cloud")), "AES-GCM", false, ["decrypt"]);
      let raw; try { raw = await open(kek, "key", b64(u.key)); } catch { break; }
      const key = await S.importKey("raw", raw, "AES-GCM", false, ["decrypt"]), data = await fetchRaw("data");
      B = await unpack(data, key); KEY = key; NAME = name; checked = true;
      await put("key", key); await put("name", name); await put("data", data);
      navigator.storage?.persist?.().catch(() => {});
      return;
    }
    throw new Error("Неверное имя или пароль");
  }

  // true — пришли новые данные, экран надо перерисовать
  async function refresh() {
    await ready;
    if (!KEY) return false;
    const data = await fetchRaw("data"); let n;
    try { n = await unpack(data); } catch { await forget(); throw authErr("Пароль изменили или вход закрыли. Войдите ещё раз."); }
    checked = true;
    if (B && B.at === n.at) return false;
    B = n; await put("data", data);
    const live = new Set(Object.values(n.files).map((f) => f.n)), c = await caches.open("files"); // удалённое в офисе убираем и из телефона
    for (const k of await c.keys()) if (!live.has(new URL(k.url).searchParams.get("n").replace(/-\d+$/, ""))) await c.delete(k);
    return true;
  }

  // ---------- те же запросы, что у офисного компьютера ----------
  async function api(path) {
    await ready;
    if (!B) throw authErr();
    const [p, qs] = path.split("?"), q = new URLSearchParams(qs), A = B.api, bad = /^agro\/\d+\//.exec(p);
    if (bad && A[bad[0] + "error"]) throw new Error(A[bad[0] + "error"]);
    if (p === "me") return { ...A.me, user: NAME };
    if (p === "crm/leads") { const s = q.get("status"); return A["crm/leads?limit=2000"].filter((l) => !s || l.status === s).slice(0, +q.get("limit") || 300); }
    if (/^agro\/\d+\/docs$/.test(p)) return docs(A[p], +q.get("section") || 0, +q.get("partner") || 0, q.get("q") || "");
    if (!(path in A)) throw new Error("Этого ещё нет в копии. Попробуйте чуть позже.");
    return A[path];
  }
  function docs(a, section, partner, text) { // то же, что View.Docs в agrouchet/view.go
    const mine = a.docs.filter((d) => !partner || d.partner_id === partner);
    const words = text.toLowerCase().split(/\s+/).map((w) => w.replace(/^[№#.,:;"'«»()]+|[№#.,:;"'«»()]+$/g, "")).filter(Boolean);
    return {
      partners: a.partners,
      sections: a.sections.map((s) => { const x = mine.filter((d) => d.section_id === s.id); return { ...s, docs: x.length, files: x.reduce((n, d) => n + d.files, 0) }; }),
      docs: mine.filter((d) => (!section || d.section_id === section) && words.every((w) => d.hay.includes(w))),
    };
  }

  // ---------- файлы ----------
  const TYPES = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", txt: "text/plain" };
  async function bytes(url) {
    await ready;
    const p = url.replace(/^\/api\//, ""), f = B?.files[p] || B?.files[p.split("?")[0]];
    if (!f) throw new Error("Этого файла ещё нет в копии. Попробуйте чуть позже.");
    if (f.big) throw new Error("Файл больше 50 МБ. Его можно открыть только на компьютере.");
    const store = await caches.open("files"), out = []; let next = 0;
    const one = async (i) => {
      const n = f.n + "-" + i, k = "./file?n=" + encodeURIComponent(n), hit = await store.match(k);
      let b = hit && new Uint8Array(await hit.arrayBuffer());
      if (!b) {
        try { b = await fetchRaw(n, { cache: "no-store" }); } catch (e) { throw e.missing ? new Error("Файл ещё загружается с компьютера. Попробуйте через несколько минут.") : e; }
        await store.put(k, new Response(b)).catch(() => {});
      }
      try { out[i] = await open(KEY, n, b); } catch { await store.delete(k); throw new Error("Файл пришёл повреждённым. Закройте и откройте его ещё раз."); }
    };
    await Promise.all(Array.from({ length: Math.min(4, f.p) }, async () => { while (next < f.p) await one(next++); }));
    return new Uint8Array(await new Blob(out).arrayBuffer());
  }
  const urls = new Map(); // фото на экране: адрес → blob:
  const imgURL = async (u) => { if (!urls.has(u)) { const p = bytes(u).then((b) => URL.createObjectURL(new Blob([b]))); urls.set(u, p); p.catch(() => urls.delete(u)); } return urls.get(u); };
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; io.unobserve(e.target); imgURL(e.target.dataset.src).then((u) => { e.target.src = u; }).catch((x) => { e.target.alt = x.message; }); }), { rootMargin: "300px" });
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType !== 1) return; if (n.matches("img[data-src]")) io.observe(n); n.querySelectorAll("img[data-src]").forEach((i) => io.observe(i)); }))).observe(document.documentElement, { childList: true, subtree: true });

  const script = (src) => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("Для первого просмотра PDF нужен интернет")); document.head.append(s); });
  async function pdf(b, box) {
    if (!window.pdfjsLib) { await script("pdfjs/pdf.min.js"); pdfjsLib.GlobalWorkerOptions.workerSrc = "pdfjs/pdf.worker.min.js"; }
    const task = pdfjsLib.getDocument({ data: b, isEvalSupported: false }), doc = await task.promise;
    box.replaceChildren();
    const w = Math.min(box.clientWidth - 20, 900), dpr = Math.min(devicePixelRatio || 1, 2) * 1.5;
    const draw = new IntersectionObserver((es) => es.forEach(async (e) => { // далёкие страницы не держим: у iPhone мало памяти
      const el = e.target;
      if (!e.isIntersecting) { el.replaceChildren(); return; }
      if (el.firstChild) return;
      const c = document.createElement("canvas"); el.append(c);
      const p = await doc.getPage(+el.dataset.n), v1 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: w / v1.width * dpr });
      el.style.height = w * v1.height / v1.width + "px"; c.width = v.width; c.height = v.height;
      await p.render({ canvasContext: c.getContext("2d"), viewport: v }).promise;
    }), { root: box, rootMargin: "600px" });
    const v = (await doc.getPage(1)).getViewport({ scale: 1 });
    for (let i = 1; i <= doc.numPages; i++) { const d = document.createElement("div"); d.className = "pg"; d.dataset.n = i; d.style.cssText = `width:${w}px;height:${w * v.height / v.width}px`; box.append(d); draw.observe(d); }
    return () => { draw.disconnect(); task.destroy(); };
  }

  let shut = null;
  async function show(url, name) {
    shut?.();
    const el = document.createElement("div"), ext = (/\.([^.]{1,5})$/.exec(name) || [, ""])[1].toLowerCase(); let free = null, obj = "", gone = false;
    el.className = "sheet"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", name);
    el.innerHTML = '<header><b></b><button class="btn ghost" data-save hidden>Сохранить</button><button class="btn ghost" data-close>Закрыть</button></header><div class="body"><div class="empty">Загружаю…</div></div>';
    el.querySelector("b").textContent = name;
    const box = el.querySelector(".body"), save = el.querySelector("[data-save]"), note = (t) => { const d = document.createElement("div"); d.className = "empty"; d.textContent = t; box.replaceChildren(d); };
    shut = () => { gone = true; free?.(); if (obj) URL.revokeObjectURL(obj); el.remove(); shut = null; };
    el.querySelector("[data-close]").onclick = () => shut?.();
    document.body.append(el);
    try {
      const b = await bytes(url); if (gone) return;
      const file = new File([b], name, { type: TYPES[ext] || "application/octet-stream" });
      save.hidden = false;
      save.onclick = async () => {
        if (navigator.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; } }
        obj ||= URL.createObjectURL(new Blob([file], { type: "application/octet-stream" }));
        const a = document.createElement("a"); a.href = obj; a.download = name; a.click();
      };
      if (ext === "pdf") { const f = await pdf(b.slice(), box); if (gone) f(); else free = f; }
      else if (ext === "txt") { const p = document.createElement("pre"); p.textContent = dec.decode(b); box.replaceChildren(p); }
      else note("Нажмите «Сохранить», чтобы открыть файл в другой программе или отправить его.");
    } catch (e) { if (!gone) note(e.name === "PasswordException" ? "PDF закрыт паролем. Сохраните его и откройте в другой программе." : e.name === "InvalidPDFException" ? "Этот PDF не читается: возможно, файл повреждён." : e.message); }
  }
  addEventListener("click", (e) => {
    const a = e.target.closest?.('a[href^="/api/"]'); if (!a || a.matches("[data-img]")) return;
    e.preventDefault(); e.stopPropagation();
    show(a.getAttribute("href").split("?")[0], a.closest(".it")?.querySelector(".m .t")?.textContent || "файл");
  }, true);
  addEventListener("hashchange", () => shut?.());
  addEventListener("keydown", (e) => { if (e.key === "Escape") shut?.(); });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

  return {
    api, login, refresh, forget, ready,
    brand: () => B?.brand, hasLink: () => !!LINK, at: () => B?.at, checked: () => checked,
    setLink: async (s) => { const l = parse(s); if (!l) throw new Error("Это не похоже на ссылку для просмотра. Скопируйте её целиком."); await useLink(l); },
    home: () => { location.hash = "k=" + LINK.raw; },
  };
})();
