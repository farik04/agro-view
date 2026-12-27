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
  const forget = async () => { B = KEY = SEND = null; await kv("readwrite", (s) => s.clear()); await caches.delete("files").catch(() => {}); };

  // ---------- ссылка ----------
  let LINK = null, B = null, KEY = null, SEND = null, NAME = ""; // SEND — свой ключ отправки у каждого человека
  const parse = (s) => { const m = /#k=([\w-]+)/.exec(s || ""); if (!m) return null; try { const [repo, token, inbox, send] = dec.decode(b64(m[1])).split("|"); return repo && token ? { raw: m[1], repo, token, inbox, send } : null; } catch { return null; } };
  async function useLink(l) {
    const old = localStorage.getItem("link");
    if (old && old !== l.raw) { const o = parse("#k=" + old); if (!o || o.repo !== l.repo) await forget(); }
    localStorage.setItem("link", l.raw); LINK = l;
  }
  const ready = (async () => {
    const l = parse(location.hash) || parse("#k=" + localStorage.getItem("link"));
    if (l) await useLink(l);
    KEY = (await get("key")) || null; SEND = (await get("send")) || null; NAME = (await get("name")) || "";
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
  const unzip = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const unpack = async (b, key = KEY) => JSON.parse(dec.decode(await unzip(await open(key, "data", b))));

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
      B = await unpack(data, key); KEY = key; NAME = name;
      SEND = await S.importKey("raw", await S.sign("HMAC", mk, enc.encode("agro-send")), "AES-GCM", false, ["encrypt"]); await put("send", SEND);
      await put("key", key); await put("name", name); await put("data", data);
      fill();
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
    if (B && B.at === n.at) { fill(); return false; }
    B = n; await put("data", data);
    const live = new Set(Object.values(n.files)), c = await caches.open("files"); // удалённое в офисе убираем и из телефона
    for (const k of await c.keys()) if (!live.has(new URL(k.url).searchParams.get("n"))) await c.delete(k);
    fill();
    return true;
  }

  // ---------- те же запросы, что у офисного компьютера ----------
  async function api(path) {
    await ready;
    if (!B) throw authErr();
    const A = B.api, firm = /^agro\/\d+\//.exec(path);
    if (firm && A[firm[0] + "error"]) throw new Error(A[firm[0] + "error"]);
    if (path === "me") return { ...A.me, user: NAME };
    const lead = /^crm\/leads\?limit=(\d+)&status=(\w*)$/.exec(path), chat = /^crm\/contacts\/(\d+)$/.exec(path);
    if (lead) return A["crm/leads"].filter((l) => !lead[2] || l.status === lead[2]).slice(0, +lead[1]);
    if (chat) { const c = JSON.parse(dec.decode(await part("crm/chats/" + Math.floor(chat[1] / 50))))[chat[1]]; if (!c) throw new Error("Этого клиента ещё нет в копии."); return c; } // 50 — chatBlock в cloud.go
    if (path.startsWith("crm/contacts?")) return A["crm/contacts"];
    return path in A ? A[path] : JSON.parse(dec.decode(await part(path)));
  }

  // История по годам и фото лежат отдельными частями. Имя части меняется вместе с содержимым, поэтому сохранённое в телефоне не устаревает.
  async function part(path) {
    const n = B.files[path];
    if (!n) throw new Error("Этого ещё нет в копии. Попробуйте чуть позже.");
    const store = await caches.open("files"), k = "./file?n=" + encodeURIComponent(n), hit = await store.match(k);
    let b = hit && new Uint8Array(await hit.arrayBuffer());
    if (!b) {
      try { b = await fetchRaw(n, { cache: "no-store" }); } catch (e) { throw e.missing ? new Error("Эта часть ещё загружается с компьютера. Попробуйте через несколько минут.") : e; }
      await store.put(k, new Response(b)).catch(() => {});
    }
    try { return await unzip(await open(KEY, n, b)); } catch { await store.delete(k); throw new Error("Данные пришли повреждёнными. Попробуйте ещё раз."); }
  }
  // Заранее складываем всё в телефон, чтобы история и графики открывались без интернета.
  let filling = false;
  async function fill() {
    if (filling) return; filling = true;
    try { for (const p of Object.keys(B?.files || {}).sort().reverse()) await part(p); } catch {} finally { filling = false; }
  }
  // ---------- отправка ----------
  // Письмо кладём в отдельный закрытый репозиторий своей веткой: она появляется последним шагом, поэтому половину файла CRM не увидит (см. cloud/inbox.go).
  async function post(path, body) {
    let r;
    try { r = await fetch(`https://api.github.com/repos/${LINK.inbox}/git/${path}`, { method: "POST", headers: { Authorization: "Bearer " + LINK.send, Accept: "application/vnd.github+json", "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
    catch { throw new Error("Связь оборвалась, файл не отправлен. Попробуйте ещё раз."); }
    if (!r.ok) throw new Error(r.status === 401 || r.status === 404 ? "Отправка по этой ссылке больше не действует. Попросите новую." : r.status === 403 || r.status === 429 ? "Слишком много отправок подряд. Попробуйте через несколько минут." : "Не получилось отправить. Попробуйте ещё раз.");
    return (await r.json()).sha;
  }
  const to64 = (b) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.slice(f.result.indexOf(",") + 1)); f.onerror = () => no(new Error("Файл не читается")); f.readAsDataURL(new Blob([b])); });
  async function seal(name, b) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return to64(new Blob([iv, await S.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(name) }, SEND, b)]));
  }
  const canSend = () => !!(LINK?.inbox && LINK.send);
  async function send(uid, meta, file, step) {
    await ready;
    if (!SEND) throw authErr("Войдите ещё раз, чтобы отправлять файлы.");
    const size = 1 << 20, n = file ? Math.ceil(file.size / size) : 0, tree = [];
    const put1 = async (path, b) => tree.push({ path, mode: "100644", type: "blob", sha: await post("blobs", { content: await seal(uid + "|" + path, b), encoding: "base64" }) });
    for (let i = 0; i < n; i++) { step(i / n); await put1(String(i), await file.slice(i * size, (i + 1) * size).arrayBuffer()); }
    await put1("m", enc.encode(JSON.stringify({ ...meta, parts: n })));
    await post("refs", { ref: "refs/heads/in-" + uid, sha: await post("commits", { message: "in", tree: await post("trees", { tree }), parents: [] }) });
    await put("sent", [{ uid, at: meta.at, kind: meta.kind, title: meta.name || meta.handle }, ...((await get("sent")) || [])].slice(0, 50));
  }

  // ---------- фото ----------
  const urls = new Map(); // адрес → blob:
  const imgURL = async (u) => { if (!urls.has(u)) { const p = ready.then(() => part(u.replace(/^\/api\//, ""))).then((b) => URL.createObjectURL(new Blob([b]))); urls.set(u, p); p.catch(() => urls.delete(u)); } return urls.get(u); };
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; io.unobserve(e.target); imgURL(e.target.dataset.src).then((u) => { e.target.src = u; }).catch((x) => { e.target.alt = x.message; }); }), { rootMargin: "300px" });
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType !== 1) return; if (n.matches("img[data-src]")) io.observe(n); n.querySelectorAll("img[data-src]").forEach((i) => io.observe(i)); }))).observe(document.documentElement, { childList: true, subtree: true });

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

  return {
    api, login, refresh, forget, ready, canSend, send,
    sent: async () => (await get("sent")) || [],
    brand: () => B?.brand, hasLink: () => !!LINK, at: () => B?.at,
    setLink: async (s) => { const l = parse(s); if (!l) throw new Error("Это не похоже на ссылку для просмотра. Скопируйте её целиком."); await useLink(l); },
    home: () => { location.hash = "k=" + LINK.raw; },
  };
})();
