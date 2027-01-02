// ClearExplorer UI: plain JavaScript, no build step. Every value from Azure is rendered as text, never as HTML.
"use strict";

const TOKEN_KEY = "clear-explorer-token";
const PAGE_BATCH = 10000;
const state = { subscription: null, section: "storage", tabs: [], active: null, readOnly: false, cache: new Map(), favorites: new Map(), waiting: new Map(), token: null };

// ---------- small helpers ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "text") el.textContent = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const $ = (id) => document.getElementById(id);
const fmtDate = (v) => (v ? new Date(v).toLocaleString() : "");
const fmtSize = (n) => (n === null || n === undefined ? "" : n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const fmtNum = (n) => (n === null || n === undefined ? "–" : Number(n).toLocaleString());
const debounce = (fn, ms = 150) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

function readToken() {
  const match = location.hash.match(/t=([0-9a-f]+)/);
  if (match) {
    sessionStorage.setItem(TOKEN_KEY, match[1]);
    history.replaceState(null, "", location.pathname);
  }
  return sessionStorage.getItem(TOKEN_KEY);
}
const token = readToken();

async function api(path, options = {}) {
  const started = performance.now();
  const response = await fetch(path, {
    ...options,
    headers: { "X-ClearExplorer-Token": token ?? "", ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers ?? {}) },
  });
  // Ids stay out of the status bar, so screenshots can be shared as they are.
  const shown = path.split("?")[0].replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "…");
  $("status").textContent = `${options.method ?? "GET"} ${shown} · ${response.status} · ${Math.round(performance.now() - started)} ms`;
  if (!response.ok) {
    let title = `HTTP ${response.status}`, code = null;
    try { const problem = await response.json(); title = problem.detail ?? problem.title ?? title; code = problem.code ?? null; } catch { /* not JSON */ }
    throw Object.assign(new Error(title), { status: response.status, code });
  }
  const type = response.headers.get("content-type") ?? "";
  return type.includes("json") ? response.json() : response;
}

function toast(message, isError = false) {
  const t = $("toast");
  t.textContent = message;
  t.className = `toast show${isError ? " error" : ""}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.className = "toast"), isError ? 7000 : 3500);
}

// A request cancelled because the user moved on is not an error worth a toast.
async function attempt(work) {
  try { return await work(); } catch (e) { if (e.name !== "AbortError") toast(e.message, true); return undefined; }
}

// A load inside a view: a missing role shows the access panel in place, anything else a toast.
async function guarded(target, access, work) {
  const split = target.closest(".split");
  try {
    const result = await work();
    split?.classList.remove("denied");
    const tab = tabOf(target);
    if (tab && state.waiting.has(tab.key)) { state.waiting.delete(tab.key); toast("Access granted"); }
    return result;
  } catch (e) {
    if (e.name === "AbortError") return undefined;
    if (e.status === 403 && access) { split?.classList.add("denied"); target.replaceChildren(noAccess(access, e, tabOf(target))); }
    else toast(e.message, true);
    return undefined;
  }
}

// One request at a time per view: starting a new one cancels the one still running.
function latest() {
  let controller = null;
  return {
    next() { controller?.abort(); controller = new AbortController(); return controller.signal; },
    stop() { controller?.abort(); controller = null; },
  };
}

function jsonHtml(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  const pre = h("pre");
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    pre.append(text.slice(last, m.index));
    const cls = m[1] ? (m[2] ? "j-key" : "j-str") : m[3] ? "j-lit" : "j-num";
    pre.append(h("span", { class: cls, text: m[1] ?? m[0] }));
    if (m[2]) pre.append(m[2]);
    last = m.index + m[0].length;
  }
  pre.append(text.slice(last));
  return pre;
}

function kvTable(obj) {
  const rows = Object.entries(obj).filter(([, v]) => v !== null && v !== undefined && v !== "");
  if (!rows.length) return h("p", { class: "hint", text: "None." });
  return h("table", { class: "kv" }, rows.map(([k, v]) => h("tr", {}, h("td", { text: k }), h("td", { class: "mono", text: String(v) }))));
}

function confirmAction({ title, text, expected, action }) {
  const dialog = $("confirm");
  $("confirm-title").textContent = title;
  $("confirm-text").textContent = text;
  $("confirm-expected").textContent = expected;
  $("confirm-ok").textContent = action;
  const input = $("confirm-input");
  input.value = "";
  $("confirm-ok").disabled = true;
  input.oninput = () => ($("confirm-ok").disabled = input.value !== expected);
  dialog.showModal();
  input.focus();
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(dialog.returnValue === "ok" && input.value === expected ? input.value : null);
  });
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- favourites ----------
// A favourite carries names and resource ids only; "open" is what it takes to open it again.
const SECTION_OF = { storage: "storage", cosmos: "storage", table: "storage", container: "storage", queue: "storage", namespace: "servicebus", sb: "servicebus", site: "websites" };

function starButton(fav) {
  const button = h("button", { class: "star", "data-star": fav.key, title: "Star", "aria-label": "Star", onclick: (e) => { e.stopPropagation(); toggleFavorite(fav); } });
  paintStar(button, state.favorites.has(fav.key));
  return button;
}

function paintStar(button, on) {
  button.textContent = on ? "★" : "☆";
  button.classList.toggle("on", on);
  button.title = on ? "Remove from favourites" : "Add to favourites";
}

async function toggleFavorite(fav) {
  const on = state.favorites.has(fav.key);
  const prefs = await attempt(() => on
    ? api(`/api/preferences/favorites?key=${encodeURIComponent(fav.key)}`, { method: "DELETE" })
    : api("/api/preferences/favorites", { method: "PUT", body: JSON.stringify({ key: fav.key, title: fav.title, kind: fav.kind, subscriptionId: state.subscription, open: JSON.stringify(fav.open) }) }));
  if (!prefs) return;
  setFavorites(prefs.favorites);
  document.querySelectorAll(`[data-star="${CSS.escape(fav.key)}"]`).forEach((b) => paintStar(b, state.favorites.has(fav.key)));
  renderStarred();
}

function setFavorites(list) {
  state.favorites = new Map(list.map((f) => [f.key, { ...f, open: JSON.parse(f.open ?? "{}") }]));
}

// Favourites of the current section, pinned above the subscription's resources.
function renderStarred() {
  const box = $("starred");
  const favs = [...state.favorites.values()].filter((f) => SECTION_OF[f.kind] === state.section);
  box.hidden = favs.length === 0;
  if (!favs.length) { box.replaceChildren(); return; }
  box.replaceChildren(h("div", { class: "node group static" }, h("span", { class: "caret", text: "★" }), h("span", { class: "label", text: `Starred · ${favs.length}` })),
    ...favs.map((f) => { const el = favoriteNode(f); el.dataset.filter = f.title.toLowerCase(); return el; }));
  applyFilter();
}

function favoriteNode(f) {
  const o = f.open;
  switch (f.kind) {
    case "storage": return storageNode(o);
    case "cosmos": return cosmosNode(o);
    case "namespace": return namespaceNode(o);
    case "site": return siteNode(o);
    case "table": return leaf(tableFav(o.source, o.account, o.table, o.accountId), () => openTableTab(o.source, o.account, o.table, o.accountId), o.account);
    case "container": return leaf(containerFav(o.account, o.container, o.accountId), () => openBlobTab(o.account, o.container, o.accountId), o.account);
    case "queue": return leaf(queueFav(o.account, o.queue, o.accountId), () => openQueueTab(o.account, o.queue, o.accountId), o.account);
    case "sb": return leaf(sbFav(o.ns, o.entity), () => openServiceBusTab(o.ns, o.entity), o.ns.name);
    default: return h("div");
  }
}

const tableFav = (source, account, table, accountId) => ({ key: `table:${source}:${account}/${table}`, title: table, kind: "table", open: { source, account, table, accountId } });
const containerFav = (account, container, accountId) => ({ key: `container:${account}/${container}`, title: container, kind: "container", open: { account, container, accountId } });
const queueFav = (account, queue, accountId) => ({ key: `queue:${account}/${queue}`, title: queue, kind: "queue", open: { account, queue, accountId } });
const sbFav = (ns, entity) => ({
  key: `sb:${ns.id}/${entity.path}`, title: entity.path, kind: "sb",
  open: { ns: { id: ns.id, name: ns.name }, entity: { name: entity.name, kind: entity.kind, path: entity.path, requiresSession: entity.requiresSession } },
});
const resourceFav = (kind, r) => ({ key: `${kind}:${r.id}`, title: r.name, kind, open: { id: r.id, name: r.name, resourceGroup: r.resourceGroup, kind: r.kind } });

// ---------- sidebar ----------
// After ↻ every list is fetched past the server cache once, then cached again.
const refreshed = { all: false, done: new Set() };
function fresh(url, key) {
  if (!refreshed.all || refreshed.done.has(key)) return url;
  refreshed.done.add(key);
  return `${url}${url.includes("?") ? "&" : "?"}refresh=true`;
}

async function cached(key, load) {
  if (!state.cache.has(key)) state.cache.set(key, load());
  try { return await state.cache.get(key); } catch (e) { state.cache.delete(key); throw e; }
}

function treeNode({ label, meta, caret, cls, onclick, title, fav }) {
  return h("div", { class: `node ${cls ?? ""}`, role: "treeitem", title: title ?? label, onclick,
    tabindex: onclick || caret ? 0 : null, "aria-expanded": caret ? "false" : null,
    onkeydown: e => {
      if (e.target !== e.currentTarget || !["Enter", " "].includes(e.key)) return;
      e.preventDefault();
      e.currentTarget.click();
    } },
    h("span", { class: "caret", text: caret ?? "" }), h("span", { class: "label", text: label }),
    meta ? h("span", { class: "meta" }, meta) : null, fav ? starButton(fav) : null);
}

function leaf(fav, open, context) {
  return treeNode({ label: fav.title, title: context ? `${context} · ${fav.title}` : fav.title, fav, onclick: open });
}

function expandable(node, loadChildren, access) {
  const wrap = h("div", { class: "branch" }, node);
  let children = null;
  node.addEventListener("click", async () => {
    node.setAttribute("aria-expanded", String(!children));
    if (children) { children.remove(); children = null; node.querySelector(".caret").textContent = "▸"; return; }
    node.querySelector(".caret").textContent = "▾";
    children = h("div", { class: "children" }, h("div", { class: "loading", text: "Loading…" }));
    wrap.append(children);
    let content, failure;
    try { content = await loadChildren(); } catch (e) { failure = e; }
    if (!children) return;
    if (failure) children.replaceChildren(failureLine(failure, access));
    else children.replaceChildren(...content);
    for (const el of children.children) if (!el.dataset.filter) el.dataset.filter = (el.querySelector(".label")?.textContent ?? "").toLowerCase();
    applyFilter();
  });
  return wrap;
}

function failureLine(error, access) {
  if (error.status === 403 && access) {
    return h("div", { class: "loading denied" }, h("span", { text: "No access. " }),
      h("button", { class: "link-btn", text: "Why?", onclick: (e) => { e.stopPropagation(); openAccessTab(access, error); } }));
  }
  toast(error.message, true);
  return h("div", { class: "loading", text: "Could not load." });
}

// Lists per section; the storage section shows storage accounts and Cosmos DB for Table accounts together.
function sectionLists(section, sub, refresh) {
  const get = (kind) => cached(`${kind}:${sub}`, () => api(`/api/subscriptions/${sub}/${kind}${refresh ? "?refresh=true" : ""}`));
  if (section === "storage") return Promise.all([get("storage"), get("cosmos").catch(() => [])]).then(([s, c]) => [...s.map((r) => ({ ...r, type: "storage" })), ...c.map((r) => ({ ...r, type: "cosmos" }))]);
  return get(section).then((items) => items.map((r) => ({ ...r, type: section })));
}

async function renderTree(refresh = false) {
  const tree = $("tree");
  renderStarred();
  tree.replaceChildren(h("div", { class: "loading", text: "Loading…" }));
  if (state.section === "devops") { renderDevOps(tree); return; }
  if (!state.subscription) return;
  const sub = state.subscription, section = state.section;
  const items = await attempt(() => sectionLists(section, sub, refresh));
  if (sub !== state.subscription || section !== state.section) return;
  if (!items) { tree.replaceChildren(h("div", { class: "loading", text: "Could not list resources." })); return; }
  if (!items.length) { tree.replaceChildren(h("div", { class: "loading", text: "Nothing here in this subscription." })); return; }
  const builders = { storage: storageNode, cosmos: cosmosNode, servicebus: namespaceNode, websites: siteNode };
  const nodes = items.map((r) => { const el = builders[r.type](r); el.dataset.filter = r.name.toLowerCase(); return el; });
  tree.replaceChildren(h("div", { class: "loading", text: `${items.length} resources` }), ...nodes);
  applyFilter();
}

function refreshTree() {
  for (const key of [...state.cache.keys()]) state.cache.delete(key);
  refreshed.all = true;
  refreshed.done.clear();
  renderTree(true);
}

// The filter reaches into expanded nodes: a parent stays visible when one of its loaded children matches.
function applyFilter() {
  const q = $("tree-filter").value.trim().toLowerCase();
  const walk = (container, parentMatched) => {
    let any = false;
    for (const el of container.children) {
      if (el.dataset.filter === undefined) continue;
      const self = !q || parentMatched || el.dataset.filter.includes(q);
      const kids = el.querySelector(":scope > .children");
      const childMatch = kids ? walk(kids, self) : false;
      el.hidden = !(self || childMatch);
      any ||= !el.hidden;
    }
    return any;
  };
  walk($("tree"), false);
  walk($("starred"), false);
}

function tablesBranch(source, accountName, accountId) {
  const base = source === "cosmos" ? "cosmos" : "storage";
  return async () => {
    const key = `tables:${source}:${accountName}`;
    const list = await cached(key, () => api(fresh(`/api/${base}/${accountName}/tables${source === "cosmos" ? `?accountId=${encodeURIComponent(accountId)}` : ""}`, key)));
    if (!list.length) return [h("div", { class: "loading", text: "None." })];
    return [h("div", { class: "loading", text: `${list.length} tables` }), ...list.map((name) => leaf(tableFav(source, accountName, name, accountId), () => openTableTab(source, accountName, name, accountId)))];
  };
}

function storageNode(account) {
  const access = (focus) => ({ resourceId: account.id, name: account.name, focus });
  const group = (label, path, open, focus) => expandable(treeNode({ label, caret: "▸", cls: "group" }), async () => {
    const key = `${path}:${account.name}`;
    const list = await cached(key, () => api(fresh(`/api/storage/${account.name}/${path}`, key)));
    if (!list.length) return [h("div", { class: "loading", text: "None." })];
    return list.map((item) => open(item));
  }, access(focus));
  const tables = expandable(treeNode({ label: "Tables", caret: "▸", cls: "group" }), tablesBranch("storage", account.name, account.id), access("tables"));
  return expandable(treeNode({ label: account.name, caret: "▸", meta: h("span", { class: "kind", text: account.resourceGroup }), fav: resourceFav("storage", account) }), async () => [
    tables,
    group("Containers", "containers", (name) => leaf(containerFav(account.name, name, account.id), () => openBlobTab(account.name, name, account.id)), "blobs"),
    group("Queues", "queues", (q) => treeNode({
      label: q.name, meta: h("span", { class: "count", text: fmtNum(q.approximateCount) }), fav: queueFav(account.name, q.name, account.id),
      onclick: () => openQueueTab(account.name, q.name, account.id),
    }), "queues"),
    accessNode(access()),
  ]);
}

function cosmosNode(account) {
  return expandable(treeNode({ label: account.name, caret: "▸", meta: h("span", { class: "kind cosmos", text: "cosmos" }), fav: resourceFav("cosmos", account) }),
    async () => [...await tablesBranch("cosmos", account.name, account.id)(), accessNode({ resourceId: account.id, name: account.name })],
    { resourceId: account.id, name: account.name, focus: "tables" });
}

function countsMeta(counts) {
  if (!counts) return null;
  return [h("span", { class: "count", title: "Active", text: fmtNum(counts.active) }),
    counts.deadLetter ? h("span", { class: "count dlq", title: "Dead-letter", text: fmtNum(counts.deadLetter) }) : null];
}

const entitiesOf = (ns, refresh = false) => {
  if (refresh) state.cache.delete(`sb:${ns.id}`);
  const key = `sb:${ns.id}`;
  return cached(key, () => api(refresh ? `/api/servicebus/entities?namespaceId=${encodeURIComponent(ns.id)}&refresh=true` : fresh(`/api/servicebus/entities?namespaceId=${encodeURIComponent(ns.id)}`, key)));
};

function namespaceNode(ns) {
  const access = { resourceId: ns.id, name: ns.name, focus: "entities" };
  return expandable(treeNode({ label: ns.name, caret: "▸", meta: h("span", { class: "kind", text: ns.kind ?? "" }), fav: resourceFav("namespace", ns) }), async () => {
    const entities = await entitiesOf(ns);
    if (!entities.length) return [h("div", { class: "loading", text: "No queues or topics." }), accessNode(access)];
    const entityNode = (e, meta) => treeNode({ label: e.name, meta, fav: sbFav(ns, e), onclick: () => openServiceBusTab(ns, e) });
    return entities.map((e) => e.kind === "queue"
      ? entityNode(e, [h("span", { class: "kind", text: "queue" }), countsMeta(e.counts)])
      : expandable(treeNode({ label: e.name, caret: "▸", meta: h("span", { class: "kind", text: "topic" }) }), async () =>
          e.children.length ? e.children.map((s) => entityNode(s, countsMeta(s.counts))) : [h("div", { class: "loading", text: "No subscriptions." })])).concat(accessNode(access));
  }, access);
}

function siteNode(site) {
  const kind = (site.kind ?? "").includes("functionapp") ? "function" : "web app";
  return treeNode({ label: site.name, meta: h("span", { class: "kind", text: kind }), fav: resourceFav("site", site), onclick: () => openTab(`web:${site.id}`, site.name, () => settingsView(site)) });
}

// ---------- tabs ----------
const openTableTab = (source, account, table, accountId) => openTab(`table:${source}:${account}/${table}`, table, () => tableView(source, account, table, accountId));
const openBlobTab = (account, container, accountId) => openTab(`blob:${account}/${container}`, container, () => blobView(account, container, accountId));
const openQueueTab = (account, queue, accountId) => openTab(`queue:${account}/${queue}`, queue, () => queueView(account, queue, accountId));
const openAccessTab = (access, error) => openTab(`access:${access.resourceId}`, `Access · ${access.name}`, () => accessView(access, error));
const openServiceBusTab = (ns, entity) => openTab(`sb:${ns.name}/${entity.path}`, entity.path, () => serviceBusView(ns, entity));

function openTab(key, title, build) {
  let tab = state.tabs.find((t) => t.key === key);
  if (!tab) {
    const view = build();
    tab = { key, title, build, el: view.root, dispose: view.dispose ?? (() => {}) };
    state.tabs.push(tab);
  }
  activate(tab);
}

function activate(tab) {
  if (state.active && state.active !== tab) state.active.el.dispatchEvent(new Event("deactivate"));
  state.active = tab;
  $("view").replaceChildren(tab ? tab.el : h("div", { class: "empty" }, h("h1", { text: "Pick a resource" }), h("p", { class: "accent", text: "Entra ID. RBAC only. No keys." })));
  renderTabs();
}

function renderTabs() {
  const restore = $("tabs").contains(document.activeElement);
  $("tabs").replaceChildren(...state.tabs.map((t) => h("div", { class: `tab${t === state.active ? " active" : ""}`, title: t.title, onclick: () => activate(t) },
    h("button", { class: "title", role: "tab", text: t.title, "aria-selected": String(t === state.active), "aria-controls": "view" }),
    h("button", { class: "close", "aria-label": "Close " + t.title, text: "×", onclick: (e) => { e.stopPropagation(); closeTab(t); } }))));
  if (restore) $("tabs").querySelector(".active .title")?.focus();
}

// Builds the view again: after new roles or a new token, every request of the view runs again.
function reloadTab(tab) {
  if (!state.tabs.includes(tab)) return;
  tab.dispose();
  const view = tab.build();
  tab.el = view.root;
  tab.dispose = view.dispose ?? (() => {});
  if (state.active === tab) $("view").replaceChildren(tab.el);
}

const tabOf = (el) => state.tabs.find((t) => t.el.contains(el));

function closeTab(tab) {
  const i = state.tabs.indexOf(tab);
  tab.dispose();
  state.tabs.splice(i, 1);
  if (state.active === tab) activate(state.tabs[Math.max(0, i - 1)] ?? null);
  else renderTabs();
}

// ---------- virtual grid ----------
// Renders only the rows in view, so 100 000 loaded rows scroll as smoothly as 100.
function virtualGrid(scroller, { onSelect, rowClass } = {}) {
  let columns = [], rows = [], selected = -1, rowHeight = 30, frame = 0;
  const colgroup = h("colgroup");
  const headRow = h("tr");
  const body = h("tbody");
  const table = h("table", { class: "grid virtual" }, colgroup, h("thead", {}, headRow), body);
  scroller.tabIndex = 0;
  scroller.replaceChildren(table);

  const spacer = (height) => h("tr", { class: "spacer", "aria-hidden": "true" }, h("td", { colspan: Math.max(columns.length, 1), style: `height:${height}px` }));

  function widths() {
    const sample = rows.slice(0, 300);
    return columns.map((c) => {
      if (c.width) return c.width;
      const longest = sample.reduce((max, r) => { const v = c.value(r); return Math.max(max, v instanceof Node ? 4 : String(v ?? "").length); }, String(c.head instanceof Node ? "" : c.head).length);
      return Math.min(380, Math.max(70, longest * 7.4 + 24));
    });
  }

  function paint() {
    frame = 0;
    const top = scroller.scrollTop, view = scroller.clientHeight || 600;
    const start = Math.max(0, Math.floor(top / rowHeight) - 15);
    const end = Math.min(rows.length, start + Math.ceil(view / rowHeight) + 30);
    const visible = [];
    for (let i = start; i < end; i++) {
      const row = rows[i];
      const tr = h("tr", { class: `row ${i === selected ? "selected" : ""} ${rowClass ? rowClass(row) : ""}` }, columns.map((c) => {
        const value = c.value(row);
        return value instanceof Node ? h("td", { class: c.cls }, value) : h("td", { class: c.cls, title: value ?? "", text: value ?? "" });
      }));
      tr.addEventListener("click", (e) => { if (!e.target.closest("input, button")) select(i); });
      visible.push(tr);
    }
    body.replaceChildren(spacer(start * rowHeight), ...visible, spacer((rows.length - end) * rowHeight));
    const measured = visible[0]?.getBoundingClientRect().height;
    if (measured && Math.abs(measured - rowHeight) > 0.5) { rowHeight = measured; schedule(); }
  }

  const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };

  function sizeColumns() {
    const list = widths();
    colgroup.replaceChildren(...list.map((w) => h("col", { style: `width:${w}px` })));
    table.style.width = `${list.reduce((sum, w) => sum + w, 0)}px`;
  }

  function select(i) {
    if (i < 0 || i >= rows.length) return;
    selected = i;
    const top = i * rowHeight, bottom = top + rowHeight, headH = table.tHead.offsetHeight;
    if (top < scroller.scrollTop) scroller.scrollTop = top;
    else if (bottom + headH > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = bottom + headH - scroller.clientHeight;
    paint();
    onSelect?.(rows[i]);
  }

  // Scroll events already come once per frame; painting at once keeps rows in step with the scrollbar.
  scroller.addEventListener("scroll", () => { cancelAnimationFrame(frame); paint(); }, { passive: true });
  scroller.addEventListener("keydown", (e) => {
    if (e.target !== scroller) return;
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 20, PageUp: -20 }[e.key];
    if (step) { e.preventDefault(); select(Math.min(rows.length - 1, Math.max(0, (selected < 0 ? -1 : selected) + step))); }
  });
  new ResizeObserver(schedule).observe(scroller);

  return {
    setColumns(next) {
      columns = next;
      headRow.replaceChildren(...columns.map((c) => (c.head instanceof Node ? h("th", {}, c.head) : h("th", { text: c.head, title: c.head }))));
      sizeColumns();
      schedule();
    },
    setRows(next, { keepScroll = false } = {}) {
      if (table.parentNode !== scroller) scroller.replaceChildren(table);
      rows = next;
      selected = -1;
      if (!keepScroll) scroller.scrollTop = 0;
      if (!keepScroll || colgroup.children.length !== columns.length) sizeColumns();
      paint();
    },
    repaint: schedule,
  };
}

function shell(title, crumbs, fav, access) {
  const head = h("div", { class: "pane-head" }, fav ? starButton(fav) : null, h("h2", { text: title }), crumbs ? h("span", { class: "crumbs", text: crumbs }) : null,
    access?.resourceId ? h("span", { class: "spacer" }) : null,
    access?.resourceId ? h("button", { class: "ghost small", text: "Deployed by", title: "Which pipeline runs changed this resource", onclick: () => openTab(`deploy:${access.resourceId}`, `Deployed · ${access.name}`, () => deploymentsView(access)) }) : null,
    access?.resourceId ? h("button", { class: "ghost small", text: "My access", title: "Your roles on this resource and what they allow", onclick: () => openAccessTab(access) }) : null);
  const toolbar = h("div", { class: "toolbar" });
  const grid = h("div", { class: "grid-wrap" });
  const detail = h("div", { class: "detail" }, h("p", { class: "hint", text: "Select a row to see the details." }));
  const footer = h("div", { class: "footer-line" });
  const root = h("div", { class: "pane" }, head, toolbar, h("div", { class: "split" }, grid, detail), footer);
  return { root, head, toolbar, grid, detail, footer };
}

// ---------- table view ----------
function tableView(source, account, table, accountId) {
  const access = accountId ? { resourceId: accountId, name: account, focus: "tables" } : null;
  const v = shell(table, `${account} · ${source === "cosmos" ? "Cosmos DB table" : "table"}`, tableFav(source, account, table, accountId), access);
  const base = `/api/${source === "cosmos" ? "cosmos" : "storage"}/${account}/tables/${encodeURIComponent(table)}/entities`;
  const request = latest();
  let rows = [], shown = [], columns = [], types = {}, continuation = null, loading = false;
  const haystack = new WeakMap();

  const pk = h("input", { placeholder: "PartitionKey equals" });
  const rk = h("input", { placeholder: "RowKey starts with" });
  const from = h("input", { type: "datetime-local", title: "Timestamp from" });
  const to = h("input", { type: "datetime-local", title: "Timestamp to" });
  const select = h("input", { placeholder: "Columns (all)", title: "Only these columns, comma separated: smaller and faster pages" });
  const top = h("select", { title: "Rows per page" }, [100, 500, 1000].map((n) => h("option", { value: n, selected: n === 1000, text: `${n} / page` })));
  const raw = h("textarea", { placeholder: "OData filter, e.g. PartitionKey eq 'orders' and Status eq 'Failed'", spellcheck: "false" });
  const rawWrap = h("div", { style: "width:100%", hidden: true }, raw);
  const search = h("input", { type: "search", placeholder: "Search loaded rows", class: "wide" });
  const filterLine = h("div", { class: "filter-line" });
  const more = h("button", { class: "ghost", text: "Next page", onclick: () => load(true, 1) });
  const bulk = h("button", { class: "ghost", text: `Load ${fmtNum(PAGE_BATCH)}`, title: "Keep loading pages until this many more rows are in", onclick: () => load(true, Infinity) });
  const stop = h("button", { class: "danger", text: "Stop", hidden: true, onclick: () => { request.stop(); finish(); } });

  const grid = virtualGrid(v.grid, {
    onSelect: (r) => v.detail.replaceChildren(h("h3", { text: "Entity" }), jsonHtml(r), h("h3", { text: "Types" }), kvTable(Object.fromEntries(Object.keys(r).map((k) => [k, types[k] ?? ""])))),
  });

  const iso = (input) => (input.value ? new Date(input.value).toISOString() : "");
  function query() {
    const q = new URLSearchParams({ top: top.value });
    if (!rawWrap.hidden && raw.value.trim()) q.set("filter", raw.value.trim());
    else {
      if (pk.value) q.set("partitionKey", pk.value);
      if (rk.value) q.set("rowKeyPrefix", rk.value);
      if (iso(from)) q.set("from", iso(from));
      if (iso(to)) q.set("to", iso(to));
    }
    if (select.value.trim()) q.set("select", select.value.trim());
    return q;
  }

  // Pages arrive one by one and the grid grows as they come; a new query or Stop cancels the rest.
  async function load(append, pages) {
    const signal = request.next();
    const q = query();
    if (!append) { rows = []; columns = []; types = {}; continuation = null; v.grid.scrollTop = 0; }
    const goal = rows.length + (pages === Infinity ? PAGE_BATCH : 0);
    loading = true;
    footer();
    let first = true;
    do {
      if (continuation) q.set("continuation", continuation); else q.delete("continuation");
      const page = await guarded(v.grid, access, () => api(`${base}?${q}`, { signal }));
      if (!page || signal.aborted) break;
      rows = rows.concat(page.rows);
      const known = new Set(columns);
      columns = columns.concat(page.columns.filter((c) => !known.has(c)));
      Object.assign(types, page.types);
      continuation = page.continuation;
      filterLine.textContent = page.filter ? `$filter=${page.filter}` : source === "cosmos" ? "No filter: first rows of the table." : "No filter: rows in key order.";
      render(append || !first);
      first = false;
    } while (continuation && pages === Infinity && rows.length < goal && !signal.aborted);
    if (!signal.aborted) finish();
  }

  function finish() { loading = false; footer(); }

  function render(keepScroll = false) {
    const q = search.value.trim().toLowerCase();
    const text = (r) => { let s = haystack.get(r); if (s === undefined) { s = JSON.stringify(r).toLowerCase(); haystack.set(r, s); } return s; };
    shown = q ? rows.filter((r) => text(r).includes(q)) : rows;
    grid.setColumns(columns.map((c) => ({ head: c, value: (r) => (r[c] === undefined || r[c] === null ? "" : String(r[c])), cls: ["Int32", "Int64", "Double"].includes(types[c]) ? "num" : "" })));
    grid.setRows(shown, { keepScroll });
    footer();
  }

  function footer() {
    more.disabled = bulk.disabled = !continuation || loading;
    stop.hidden = !loading;
    v.footer.replaceChildren(
      h("span", { text: `${fmtNum(shown.length)} of ${fmtNum(rows.length)} loaded${continuation ? " · more available" : rows.length ? " · end of table" : ""}${loading ? " · loading…" : ""}` }),
      h("span", { class: "spacer" }),
      h("button", { class: "ghost", text: "Export JSON", onclick: () => download(`${table}.json`, JSON.stringify(shown, null, 2), "application/json") }),
      h("button", { class: "ghost", text: "Export CSV", onclick: () => download(`${table}.csv`, toCsv(columns, shown), "text/csv") }),
      stop, more, bulk);
  }

  search.addEventListener("input", debounce(() => render()));
  [pk, rk, select].forEach((i) => i.addEventListener("keydown", (e) => e.key === "Enter" && load(false, 1)));
  raw.addEventListener("keydown", (e) => e.key === "Enter" && e.ctrlKey && load(false, 1));
  v.toolbar.append(pk, rk, from, to, select, top,
    h("button", { class: "primary", text: "Query", onclick: () => load(false, 1) }),
    h("button", { class: "ghost", text: "OData", onclick: () => { rawWrap.hidden = !rawWrap.hidden; } }),
    search, rawWrap);
  v.root.insertBefore(filterLine, v.root.children[2]);
  load(false, 1);
  return { root: v.root, dispose: () => request.stop() };
}

function toCsv(columns, rows) {
  const esc = (x) => { const s = x === null || x === undefined ? "" : String(x); return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  return [columns.map(esc).join(","), ...rows.map((r) => columns.map((c) => esc(r[c])).join(","))].join("\n");
}

// ---------- blob view ----------
function blobView(account, container, accountId) {
  const access = accountId ? { resourceId: accountId, name: account, focus: "blobs" } : null;
  const v = shell(container, `${account} · container`, containerFav(account, container, accountId), access);
  const request = latest();
  let prefix = "", continuation = null, listing = { folders: [], blobs: [] };
  const crumbs = h("div", { class: "crumbs" });
  const search = h("input", { type: "search", placeholder: "Filter this folder", class: "wide", oninput: debounce(() => render()) });
  v.toolbar.append(crumbs, h("span", { class: "spacer" }), search, h("button", { class: "ghost", text: "Refresh", onclick: () => load() }));
  const grid = virtualGrid(v.grid, { onSelect: (i) => (i.folder ? go(i.name) : preview(i)) });
  grid.setColumns([
    { head: "Name", value: (i) => (i.folder ? `▸ ${i.name.slice(prefix.length)}` : i.name.slice(prefix.length)), width: 360 },
    { head: "Size", value: (i) => (i.folder ? "" : fmtSize(i.size)), cls: "num", width: 100 },
    { head: "Modified", value: (i) => (i.folder ? "" : fmtDate(i.lastModified)), width: 180 },
    { head: "Type", value: (i) => (i.folder ? "folder" : i.contentType), width: 180 },
    { head: "Tier", value: (i) => (i.folder ? "" : i.accessTier), width: 80 },
  ]);

  async function load(append = false) {
    const signal = request.next();
    const q = new URLSearchParams({ prefix });
    if (append && continuation) q.set("continuation", continuation);
    const page = await guarded(v.grid, access, () => api(`/api/storage/${account}/containers/${encodeURIComponent(container)}/blobs?${q}`, { signal }));
    if (!page) return;
    listing = append ? { ...page, folders: listing.folders.concat(page.folders), blobs: listing.blobs.concat(page.blobs) } : page;
    continuation = page.continuation;
    render(append);
  }

  function go(p) { prefix = p; search.value = ""; load(); }

  function render(keepScroll = false) {
    const parts = prefix.split("/").filter(Boolean);
    crumbs.replaceChildren(h("a", { text: container, onclick: () => go("") }),
      ...parts.flatMap((p, i) => [" / ", h("a", { text: p, onclick: () => go(parts.slice(0, i + 1).join("/") + "/") })]));
    const q = search.value.trim().toLowerCase();
    const items = [
      ...listing.folders.map((f) => ({ folder: true, name: f })),
      ...listing.blobs.map((b) => ({ folder: false, ...b })),
    ].filter((i) => !q || i.name.toLowerCase().includes(q));
    grid.setRows(items, { keepScroll });
    v.footer.replaceChildren(h("span", { text: `${fmtNum(listing.folders.length)} folders · ${fmtNum(listing.blobs.length)} blobs${continuation ? " · more available" : ""}` }), h("span", { class: "spacer" }),
      h("button", { class: "ghost", text: "Load more", disabled: !continuation, onclick: () => load(true) }));
  }

  async function preview(blob) {
    v.detail.replaceChildren(h("p", { class: "hint", text: "Loading…" }));
    const p = await attempt(() => api(`/api/storage/${account}/containers/${encodeURIComponent(container)}/preview?name=${encodeURIComponent(blob.name)}`));
    if (!p) return;
    let body;
    if (p.text === null) body = h("p", { class: "hint", text: "Binary content: download to open it." });
    else { try { body = jsonHtml(JSON.parse(p.text)); } catch { body = h("pre", { text: p.text }); } }
    v.detail.replaceChildren(
      h("h3", { text: "Blob" }), kvTable({ name: p.name, size: fmtSize(p.size), contentType: p.contentType }),
      h("div", { style: "margin:10px 0" }, h("button", { class: "primary", text: "Download", onclick: () => saveBlob(blob.name) })),
      h("h3", { text: p.truncated ? "Preview (first 64 KB)" : "Preview" }), body,
      h("h3", { text: "Metadata" }), kvTable(p.metadata));
  }

  async function saveBlob(name) {
    const response = await attempt(() => api(`/api/storage/${account}/containers/${encodeURIComponent(container)}/download?name=${encodeURIComponent(name)}`));
    if (!response) return;
    download(name.split("/").pop(), await response.blob(), "application/octet-stream");
  }

  load();
  return { root: v.root, dispose: () => request.stop() };
}

// ---------- storage queue view ----------
function queueView(account, queue, accountId) {
  const access = accountId ? { resourceId: accountId, name: account, focus: "queues" } : null;
  const v = shell(queue, `${account} · storage queue · peek only`, queueFav(account, queue, accountId), access);
  const request = latest();
  const grid = virtualGrid(v.grid, {
    onSelect: (m) => {
      let body; try { body = jsonHtml(JSON.parse(m.body)); } catch { body = h("pre", { text: m.body }); }
      v.detail.replaceChildren(h("h3", { text: m.wasBase64 ? "Body (Base64 decoded)" : "Body" }), body, h("h3", { text: "Properties" }),
        kvTable({ id: m.id, inserted: fmtDate(m.insertedOn), expires: fmtDate(m.expiresOn), dequeueCount: m.dequeueCount }));
    },
  });
  grid.setColumns([
    { head: "Id", value: (m) => m.id, cls: "mono", width: 300 },
    { head: "Inserted", value: (m) => fmtDate(m.insertedOn), width: 170 },
    { head: "Expires", value: (m) => fmtDate(m.expiresOn), width: 170 },
    { head: "Dequeued", value: (m) => String(m.dequeueCount), cls: "num", width: 90 },
    { head: "Body", value: (m) => m.body.slice(0, 160), width: 380 },
  ]);
  async function load() {
    const messages = await guarded(v.grid, access, () => api(`/api/storage/${account}/queues/${encodeURIComponent(queue)}/messages`, { signal: request.next() }));
    if (!messages) return;
    grid.setRows(messages);
    v.footer.replaceChildren(h("span", { text: `${messages.length} peeked (Storage queues show at most 32)` }));
  }
  v.toolbar.append(h("button", { class: "primary", text: "Peek", onclick: load }));
  load();
  return { root: v.root, dispose: () => request.stop() };
}

// ---------- Service Bus view ----------
function serviceBusView(ns, entity) {
  const access = { resourceId: ns.id, name: ns.name, focus: "peek" };
  const v = shell(entity.path, `${ns.name} · ${entity.kind}`, sbFav(ns, entity), access);
  const request = latest();
  let deadLetter = false, messages = [], shown = [];
  const selected = new Set();
  const stats = h("div", { class: "stats" });
  const seg = h("div", { class: "seg" });
  const max = h("select", {}, [50, 100, 250, 500].map((n) => h("option", { value: n, text: `${n} messages` })));
  const search = h("input", { type: "search", placeholder: "Search id, subject, body, reason", class: "wide", oninput: debounce(() => render()) });
  const resubmitSel = h("button", { class: "ghost", text: "Resubmit selected", onclick: () => resubmit(true) });
  const resubmitAll = h("button", { class: "ghost", text: "Resubmit all", onclick: () => resubmit(false) });
  const purge = h("button", { class: "danger", text: "Purge", onclick: purgeAll });
  const grid = virtualGrid(v.grid, { onSelect: showMessage });

  function setCounts(c) {
    stats.replaceChildren(...(c ? [
      h("div", { class: "stat ok" }, h("b", { text: fmtNum(c.active) }), h("span", { text: "Active" })),
      h("div", { class: `stat${c.deadLetter ? " dlq" : ""}` }, h("b", { text: fmtNum(c.deadLetter) }), h("span", { text: "Dead-letter" })),
      h("div", { class: "stat" }, h("b", { text: fmtNum(c.scheduled) }), h("span", { text: "Scheduled" })),
      h("div", { class: "stat" }, h("b", { text: fmtNum(c.transferDeadLetter) }), h("span", { text: "Transfer DLQ" })),
    ] : []));
  }

  async function refreshCounts() {
    const entities = await attempt(() => entitiesOf(ns, true));
    const all = (entities ?? []).flatMap((e) => [e, ...e.children]);
    const fresh = all.find((e) => e.path === entity.path);
    if (fresh) setCounts(fresh.counts);
  }

  function renderSeg() {
    seg.replaceChildren(
      h("button", { class: deadLetter ? "" : "on", text: "Active", onclick: () => { deadLetter = false; renderSeg(); peek(); } }),
      h("button", { class: deadLetter ? "on dlq" : "", text: "Dead-letter", onclick: () => { deadLetter = true; renderSeg(); peek(); } }));
    resubmitSel.hidden = resubmitAll.hidden = !deadLetter;
    [resubmitSel, resubmitAll, purge].forEach((b) => (b.disabled = state.readOnly));
  }

  async function peek() {
    const signal = request.next();
    selected.clear();
    v.detail.replaceChildren(h("p", { class: "hint", text: "Select a message to see its body and properties." }));
    v.footer.replaceChildren(h("span", { text: "Peeking…" }));
    const q = new URLSearchParams({ entity: entity.path, deadLetter, max: max.value });
    let denied = false;
    const result = await guarded(v.grid, access, async () => {
      try { return await api(`/api/servicebus/${ns.name}/messages?${q}`, { signal }); } catch (e) { denied = e.status === 403; throw e; }
    });
    if (signal.aborted || denied) { v.footer.replaceChildren(); return; }
    messages = result ?? [];
    render();
  }

  function toggle(m, on) { if (on) selected.add(m.sequenceNumber); else selected.delete(m.sequenceNumber); }

  function render() {
    const q = search.value.trim().toLowerCase();
    shown = q ? messages.filter((m) => [m.messageId, m.subject, m.body.text, m.deadLetterReason, m.deadLetterErrorDescription, m.correlationId]
      .some((x) => x && x.toLowerCase().includes(q))) : messages;
    const all = h("input", { type: "checkbox", title: "Select all shown", checked: shown.length > 0 && shown.every((m) => selected.has(m.sequenceNumber)), onchange: (e) => { shown.forEach((m) => toggle(m, e.target.checked)); render(); } });
    const columns = [
      { head: all, width: 40, value: (m) => h("input", { type: "checkbox", checked: selected.has(m.sequenceNumber), onchange: (e) => { toggle(m, e.target.checked); updateFooter(); } }) },
      { head: "Seq", value: (m) => String(m.sequenceNumber), cls: "num", width: 70 },
      { head: "Message id", value: (m) => m.messageId, cls: "mono" },
      { head: "Subject", value: (m) => m.subject },
      { head: "Enqueued", value: (m) => fmtDate(m.enqueuedTime), width: 170 },
      { head: "Deliveries", value: (m) => String(m.deliveryCount), cls: "num", width: 90 },
      { head: "Size", value: (m) => fmtSize(m.size), cls: "num", width: 80 },
    ];
    if (deadLetter) columns.push({ head: "Reason", value: (m) => m.deadLetterReason, cls: "reason" });
    grid.setColumns(columns);
    grid.setRows(shown);
    if (!shown.length) v.detail.replaceChildren(h("p", { class: "hint", text: deadLetter ? "Dead-letter queue is empty (or nothing matches the search)." : "No active messages (or nothing matches the search)." }));
    updateFooter();
  }

  function updateFooter() {
    resubmitSel.disabled = state.readOnly || selected.size === 0;
    v.footer.replaceChildren(h("span", { text: `${shown.length} of ${messages.length} peeked · ${selected.size} selected` }),
      h("span", { class: "spacer" }),
      h("button", { class: "ghost", text: "Export JSON", onclick: () => download(`${entity.path.replaceAll("/", "_")}${deadLetter ? "_dlq" : ""}.json`, JSON.stringify(shown, null, 2), "application/json") }));
  }

  function showMessage(m) {
    const body = m.body.kind === "json" ? jsonHtml(m.body.text) : h("pre", { text: m.body.text });
    v.detail.replaceChildren(...[
      m.deadLetterReason ? h("div", { class: "notice warn" }, h("b", { text: m.deadLetterReason }), m.deadLetterErrorDescription ? h("div", { class: "mono", text: m.deadLetterErrorDescription }) : null) : null,
      h("h3", { text: `Body · ${m.body.kind}` }), body,
      h("h3", { text: "System properties" }), kvTable({
        sequenceNumber: m.sequenceNumber, messageId: m.messageId, subject: m.subject, contentType: m.contentType, correlationId: m.correlationId,
        sessionId: m.sessionId, enqueued: fmtDate(m.enqueuedTime), scheduled: fmtDate(m.scheduledEnqueueTime), deliveryCount: m.deliveryCount,
        deadLetterSource: m.deadLetterSource, size: fmtSize(m.size),
      }),
      h("h3", { text: "Application properties" }), kvTable(m.applicationProperties)].filter(Boolean));
  }

  let lastDenied = null;
  async function writeCall(work) {
    lastDenied = null;
    try { return await work(); } catch (e) { if (e.status === 403) lastDenied = e; else toast(e.message, true); return undefined; }
  }

  async function resubmit(onlySelected) {
    const count = onlySelected ? `${selected.size} selected` : "all";
    const target = entity.kind === "subscription" ? `topic "${entity.path.split("/")[0]}" (every matching subscription receives it again)` : `queue "${entity.path}"`;
    const ok = await confirmAction({
      title: "Resubmit dead letters",
      text: `Sends ${count} dead-lettered message(s) back to ${target}, then removes them from the dead-letter queue.`,
      expected: entity.path, action: "Resubmit",
    });
    if (!ok) return;
    const result = await writeCall(() => api(`/api/servicebus/${ns.name}/resubmit`, {
      method: "POST",
      body: JSON.stringify({ entity: entity.path, deadLetter: true, confirm: ok, sequenceNumbers: onlySelected ? [...selected] : null }),
    }));
    if (result) toast(`Resubmitted ${result.processed}${result.notFound ? ` · ${result.notFound} no longer there` : ""}`);
    else if (lastDenied) openAccessTab({ ...access, focus: "send" }, lastDenied);
    await Promise.all([peek(), refreshCounts()]);
  }

  async function purgeAll() {
    const which = deadLetter ? "dead-letter queue" : "active messages";
    const ok = await confirmAction({
      title: `Purge ${which}`,
      text: `Deletes every message in the ${which} of ${entity.path}. This cannot be undone.`,
      expected: entity.path, action: "Purge",
    });
    if (!ok) return;
    toast("Purging…");
    const result = await writeCall(() => api(`/api/servicebus/${ns.name}/purge`, { method: "POST", body: JSON.stringify({ entity: entity.path, deadLetter, confirm: ok, sequenceNumbers: null }) }));
    if (result) toast(`Purged ${result.processed} message(s)`);
    else if (lastDenied) openAccessTab({ ...access, focus: "peek" }, lastDenied);
    await Promise.all([peek(), refreshCounts()]);
  }

  if (entity.counts) setCounts(entity.counts); else refreshCounts();
  renderSeg();
  v.toolbar.append(seg, max, h("button", { class: "primary", text: "Peek", onclick: () => { peek(); refreshCounts(); } }), search, h("span", { class: "spacer" }), resubmitSel, resubmitAll, purge);
  v.root.insertBefore(stats, v.toolbar);
  if (entity.requiresSession) v.root.insertBefore(h("div", { class: "notice warn", text: "Session-enabled entity: peek, purge and resubmit need a session receiver, which this version does not open yet." }), v.toolbar);
  peek();
  return { root: v.root, dispose: () => request.stop() };
}

// ---------- app settings view ----------
function settingsView(site) {
  const access = { resourceId: site.id, name: site.name, focus: "settings" };
  const v = shell(site.name, `${site.resourceGroup} · app settings · read-only`, resourceFav("site", site), access);
  const request = latest();
  let settings = [];
  const search = h("input", { type: "search", placeholder: "Filter settings", class: "wide", oninput: debounce(() => render()) });
  const summary = h("div", { class: "stats" });
  v.toolbar.append(search, h("button", { class: "ghost", text: "Refresh", onclick: load }));
  v.root.insertBefore(summary, v.toolbar);
  v.detail.remove();

  async function load() {
    v.grid.replaceChildren(h("div", { class: "loading", text: "Reading settings through Resource Manager…" }));
    const result = await guarded(v.grid, access, () => api(`/api/appsettings?siteId=${encodeURIComponent(site.id)}`, { signal: request.next() }));
    if (!result) return;
    settings = result;
    const count = (k) => settings.filter((s) => s.kind === k).length;
    summary.replaceChildren(
      h("div", { class: "stat" }, h("b", { text: settings.length }), h("span", { text: "Settings" })),
      h("div", { class: "stat ok" }, h("b", { text: count("Identity") }), h("span", { text: "Identity-based" })),
      h("div", { class: "stat" }, h("b", { text: count("KeyVaultReference") }), h("span", { text: "Key Vault refs" })),
      h("div", { class: `stat${count("Secret") ? " dlq" : ""}` }, h("b", { text: count("Secret") }), h("span", { text: "Secrets (masked)" })));
    render();
  }

  function valueCell(s) {
    if (!s.masked) return h("span", { class: "mono", title: s.value ?? "", text: s.value ?? "" });
    const cell = h("span", {}, h("span", { class: "masked", text: "••••••••••" }));
    if (!state.readOnly) cell.append(h("button", { class: "link-btn", text: "Reveal", onclick: async () => {
      const r = await attempt(() => api(`/api/appsettings/reveal?siteId=${encodeURIComponent(site.id)}&name=${encodeURIComponent(s.name)}`));
      if (r) { cell.replaceChildren(h("span", { class: "mono", text: r.value })); setTimeout(() => cell.replaceChildren(h("span", { class: "masked", text: "••••••••••" })), 30000); }
    } }));
    return cell;
  }

  const labels = { Identity: "RBAC identity", KeyVaultReference: "Key Vault", Secret: "Secret", Plain: "" };
  function render() {
    const q = search.value.trim().toLowerCase();
    const shown = settings.filter((s) => !q || s.name.toLowerCase().includes(q) || (s.value ?? "").toLowerCase().includes(q));
    const rows = shown.map((s) => h("tr", { class: "row" },
      h("td", { class: "mono", title: s.name, text: s.name }), h("td", {}, valueCell(s)),
      h("td", {}, labels[s.kind] ? h("span", { class: `badge ${s.kind}`, text: labels[s.kind] }) : "")));
    v.grid.replaceChildren(h("table", { class: "grid" }, h("thead", {}, h("tr", {}, h("th", { text: "Name" }), h("th", { text: "Value" }), h("th"))), h("tbody", {}, rows)));
    v.footer.replaceChildren(h("span", { text: `${shown.length} of ${settings.length} · values that look like keys or connection strings are masked` }));
  }

  load();
  return { root: v.root, dispose: () => request.stop() };
}

// ---------- access ----------
const PIM_URL = "https://portal.azure.com/#view/Microsoft_Azure_PIMCommon/ActivationMenuBlade/~/azurerbac";
// Ids are shown shortened, so screenshots can be shared; Copy copies the full command.
const shortIds = (text) => text.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "…");

function accessNode(access) {
  return treeNode({ label: "My access", cls: "group access", title: `Your roles on ${access.name}`, onclick: () => openAccessTab(access) });
}

// After a refresh the tab tries again every 30 s for up to 10 minutes: Azure can take that long to apply a role.
const WAIT_MS = 10 * 60 * 1000, RETRY_MS = 30 * 1000;

function noAccess(access, error, tab) {
  const box = h("div", { class: "denied-box" },
    h("div", { class: "denied-head" }, h("span", { class: "pill danger", text: "No access" }), h("h3", { text: "Azure said no" })),
    h("p", { text: error.message }),
    tab ? waitBar(tab) : null,
    h("div", { class: "loading", text: "Checking your roles…" }));
  accessReport(access).then((el) => box.replaceChild(el, box.lastChild));
  return box;
}

function waitBar(tab) {
  const wait = state.waiting.get(tab.key);
  if (wait && Date.now() < wait.until) {
    wait.tries += 1;
    const left = Math.ceil((wait.until - Date.now()) / 60000);
    const timer = setTimeout(() => { if (state.waiting.has(tab.key)) reloadTab(tab); }, RETRY_MS);
    return h("div", { class: "notice wait" },
      h("span", { class: "spin" }),
      h("span", { text: `Waiting for Azure to apply the role: try ${wait.tries}, next in 30 s, giving up in ${left} min. New roles usually work within a few minutes.` }),
      h("button", { class: "link-btn", text: "Stop", onclick: () => { clearTimeout(timer); state.waiting.delete(tab.key); reloadTab(tab); } }));
  }
  state.waiting.delete(tab.key);
  return h("div", { class: "notice pim" },
    h("span", { text: "Activated a role in PIM, or just got one?" }),
    h("button", { class: "ghost small", text: "Refresh and retry", title: "Read your roles again and keep trying for 10 minutes", onclick: () => refreshAccess(false, tab) }),
    h("button", { class: "ghost small", text: "New token and retry", title: "For roles that come through a group (PIM for groups): your token lists your groups", onclick: () => refreshAccess(true, tab) }));
}

async function refreshAccess(newToken, tab) {
  if (newToken) toast("A browser window may ask you to sign in once, with the same account");
  const status = await attempt(() => api(`/api/session/refresh?newToken=${newToken}`, { method: "POST" }));
  if (!status) return;
  showToken(status);
  for (const key of [...state.cache.keys()]) state.cache.delete(key);
  if (tab) { state.waiting.set(tab.key, { until: Date.now() + WAIT_MS, tries: 0 }); reloadTab(tab); }
  else { toast(newToken ? "New token in use" : "Roles and lists read again"); if (state.active) reloadTab(state.active); }
}

// ---------- token ----------
const clock = (iso) => iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "?";

function showToken(status) {
  state.token = status;
  const btn = $("access-btn");
  btn.title = `Token issued ${clock(status.issuedAt)}, used until ${clock(status.expiresOn)}`;
}

function tokenPanel() {
  const t = state.token;
  const panel = h("div", { class: "popover", role: "dialog" },
    h("h3", { text: "Your access" }),
    t ? h("p", {}, "Token issued ", h("b", { text: clock(t.issuedAt) }), ", used until ", h("b", { text: clock(t.expiresOn) }),
      h("br"), h("span", { class: "hint", text: t.ownSignIn ? "From ClearExplorer's own sign-in." : "From the Azure CLI, which keeps it until shortly before it expires." })) : null,
    h("div", { class: "pop-row" }, h("button", { class: "primary small", text: "Refresh access", onclick: () => { close(); refreshAccess(false); } }),
      h("span", { class: "hint", text: "After a role is added or activated in PIM: reads roles and lists again and opens new connections." })),
    h("div", { class: "pop-row" }, h("button", { class: "ghost small", text: "New token", onclick: () => { close(); refreshAccess(true); } }),
      h("span", { class: "hint", text: "After joining a group or activating a group in PIM: your token lists your groups. The first time a browser window asks you to sign in, with the same account." })));
  function close() { panel.remove(); document.removeEventListener("pointerdown", outside, true); }
  function outside(e) { if (!panel.contains(e.target) && e.target !== $("access-btn")) close(); }
  document.addEventListener("pointerdown", outside, true);
  return panel;
}

function accessView(access, error) {
  const v = shell(`Access · ${access.name}`, "your roles and what they allow");
  v.detail.remove();
  v.toolbar.append(h("button", { class: "ghost", text: "Check again", onclick: () => load() }));
  if (error) v.root.insertBefore(h("div", { class: "notice warn" }, h("b", { text: "Azure denied the last request. " }), error.message), v.toolbar);
  function load() {
    v.grid.replaceChildren(h("div", { class: "loading", text: "Reading your role assignments…" }));
    accessReport(access).then((el) => v.grid.replaceChildren(el));
  }
  load();
  return { root: v.root };
}

async function accessReport(access) {
  let report;
  try { report = await api(`/api/access?resourceId=${encodeURIComponent(access.resourceId)}`); } catch (e) {
    return h("div", { class: "notice warn", text: `Could not read your roles: ${e.message}` });
  }
  const checks = h("table", { class: "grid access-checks" },
    h("thead", {}, h("tr", {}, h("th", { text: "" }), h("th", { text: "What" }), h("th", { text: "Granted by" }), h("th", { text: "Smallest role that grants it" }))),
    h("tbody", {}, report.checks.map((c) => {
      const cls = `${c.granted ? "ok" : "missing"}${c.id === access.focus ? " focus" : ""}`;
      return [h("tr", { class: cls },
        h("td", { class: "mark", text: c.granted ? "✓" : "✗" }),
        h("td", {}, h("div", { text: c.label }), h("div", { class: "op mono", text: c.operation })),
        h("td", { text: c.grantedBy.join(", ") || "none of your roles" }),
        c.eligibleBy?.length
          ? h("td", { class: "need" }, h("a", { href: PIM_URL, target: "_blank", rel: "noopener", text: `Activate ${c.eligibleBy.join(" or ")} in PIM` }))
          : h("td", { class: c.granted ? "muted" : "need", text: c.suggestedRole })),
      c.command ? h("tr", { class: `${cls} cmd-row` }, h("td"), h("td", { colspan: 3 }, commandBox(c.command))) : null];
    })));
  const roles = report.roles.length
    ? h("table", { class: "grid access-roles" },
      h("thead", {}, h("tr", {}, h("th", { text: "Role" }), h("th", { text: "Where" }), h("th", { text: "How" }))),
      h("tbody", {}, report.roles.map((r) => h("tr", {},
        h("td", {}, h("b", { text: r.roleName }), r.plane === "CosmosDataPlane" ? h("span", { class: "badge KeyVaultReference", text: "Cosmos data plane" }) : null,
          r.eligible ? h("span", { class: "badge Secret", text: "PIM · not active" }) : null,
          r.until && !r.eligible ? h("span", { class: "badge Identity", text: `PIM · active until ${clock(r.until)}` }) : null),
        h("td", { title: shortIds(r.scope), text: r.scopeLabel }),
        h("td", {}, [r.inherited ? "inherited" : "direct", r.viaGroup ? "through a group" : "you", r.conditional ? "with a condition" : null].filter(Boolean).join(" · "),
          r.eligible ? [" · ", h("a", { href: PIM_URL, target: "_blank", rel: "noopener", text: "Activate" })] : null)))))
    : h("p", { class: "hint", text: "No role assignments that apply to this resource." });
  const missing = report.checks.filter((c) => !c.granted).length;
  return h("div", { class: "access" },
    h("div", { class: "stats" },
      h("div", { class: "stat" }, h("b", { text: report.account }), h("span", { text: report.signInName ?? "signed in" })),
      h("div", { class: "stat ok" }, h("b", { text: report.checks.length - missing }), h("span", { text: "Allowed" })),
      h("div", { class: `stat${missing ? " dlq" : ""}` }, h("b", { text: missing }), h("span", { text: "Missing" }))),
    report.warnings.map((w) => h("div", { class: "notice warn", text: w })),
    h("h3", { text: `What you can do on ${report.resourceName}` }), checks,
    missing ? h("p", { class: "hint", text: "Owner and Contributor manage a resource but do not open its data: tables, blobs, queues and messages need the Data roles. Granting a role needs Owner or User Access Administrator; new data roles can take a few minutes to apply." }) : null,
    h("h3", { text: "Your roles here" }), roles);
}

function commandBox(command) {
  if (!command) return null;
  return h("div", { class: "command" }, h("code", { text: shortIds(command) }),
    h("button", { class: "link-btn", text: "Copy", onclick: async (e) => { e.stopPropagation(); await navigator.clipboard.writeText(command); toast("Command copied"); } }));
}

// ---------- Azure DevOps ----------
// Organizations, projects, pipelines and environments, read with the same Entra ID sign-in (no PAT).
const RESULT_CLASS = { succeeded: "ok", succeededWithIssues: "warn", partiallySucceeded: "warn", failed: "bad", canceled: "muted", skipped: "muted" };
const RESULT_LABEL = { succeededWithIssues: "with issues", partiallySucceeded: "partial", inProgress: "running", notStarted: "queued" };
const devopsUrl = (org, path) => `/api/devops/${encodeURIComponent(org)}/${path}`;
const shortSha = (sha) => (sha ? sha.slice(0, 7) : "");
const since = (iso) => {
  if (!iso) return "";
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  return min < 1 ? "just now" : min < 60 ? `${min} min ago` : min < 1440 ? `${Math.round(min / 60)} h ago` : `${Math.round(min / 1440)} d ago`;
};
const outcome = (run) => run.result ?? run.status;
function resultChip(value) {
  return h("span", { class: `result ${RESULT_CLASS[value] ?? "run"}`, text: RESULT_LABEL[value] ?? value ?? "never", title: value ?? "" });
}
const webLink = (url, text) => (url ? h("a", { href: url, target: "_blank", rel: "noopener", text }) : h("span", { text }));

function renderDevOps(tree) {
  const orgs = state.devops ?? [];
  const input = h("input", { class: "tree-filter", placeholder: "Organization, e.g. contoso", autocomplete: "off" });
  const add = async () => {
    const org = input.value.trim().replace(/^https:\/\/dev\.azure\.com\//i, "").replace(/\/.*$/, "");
    if (!org) return;
    const prefs = await attempt(() => api(`/api/preferences/devops?organization=${encodeURIComponent(org)}`, { method: "PUT" }));
    if (prefs) { state.devops = prefs.devOpsOrganizations ?? []; renderTree(); }
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
  const form = h("div", { class: "tree-tools add-org" }, input, h("button", { class: "icon-btn", title: "Add organization", "aria-label": "Add organization", text: "+", onclick: add }));
  const nodes = orgs.map((org) => { const el = orgNode(org); el.dataset.filter = org.toLowerCase(); return el; });
  const logs = treeNode({ label: "Log Analytics", meta: h("span", { class: "kind", text: "workspaces" }), onclick: () => openRunLogs() });
  tree.replaceChildren(logs, form, ...(nodes.length ? nodes : [h("div", { class: "loading", text: "Add an Azure DevOps organization to see its pipelines." })]));
  applyFilter();
}

function orgNode(org) {
  const remove = h("button", { class: "star", title: "Forget this organization", text: "×", onclick: async (e) => {
    e.stopPropagation();
    const prefs = await attempt(() => api(`/api/preferences/devops?organization=${encodeURIComponent(org)}`, { method: "DELETE" }));
    if (prefs) { state.devops = prefs.devOpsOrganizations ?? []; renderTree(); }
  } });
  const node = treeNode({ label: org, caret: "▸", meta: h("span", { class: "kind", text: "devops" }) });
  node.append(remove);
  attempt(() => api(devopsUrl(org, "account"))).then((r) => { if (r?.account) node.querySelector(".kind").textContent = r.account; });
  return expandable(node, async () => {
    let projects;
    try { projects = await cached(`devops:${org}`, () => api(fresh(devopsUrl(org, "projects"), `devops:${org}`))); } catch (e) {
      if (e.status !== 401 && e.status !== 403) throw e;
      return [orgSignIn(org, e.message)];
    }
    const own = node.querySelector(".kind").textContent !== "devops";
    return [...(projects.length ? projects.map((p) => projectNode(org, p)) : [h("div", { class: "loading", text: "No projects you can see." })]),
      own ? h("div", { class: "loading" }, h("button", { class: "link-btn", text: "Use the app's account for this organization", onclick: async (e) => {
        e.stopPropagation();
        await attempt(() => api(devopsUrl(org, "signout"), { method: "POST" }));
        state.cache.delete(`devops:${org}`); renderTree();
      } })) : null].filter(Boolean);
  });
}

// An organization in another tenant than the app's account signs in on its own, through the browser.
function orgSignIn(org, message) {
  const note = h("span", { class: "hint", text: `${message} ` });
  const button = h("button", { class: "primary small", text: "Sign in for this organization", onclick: async (e) => {
    e.stopPropagation();
    button.disabled = true;
    note.textContent = "Finish the sign-in in your browser… ";
    const r = await attempt(() => api(devopsUrl(org, "signin"), { method: "POST" }));
    if (r) { state.cache.delete(`devops:${org}`); renderTree(); return; }
    button.disabled = false;
    note.textContent = "Not signed in. ";
  } });
  return h("div", { class: "loading org-signin" }, note, button);
}

function projectNode(org, project) {
  const base = `${project.id}`;
  return expandable(treeNode({ label: project.name, caret: "▸", meta: h("span", { class: "kind", text: "project" }) }), async () => [
    treeNode({ label: "Environments", meta: h("span", { class: "kind", text: "what runs where" }), onclick: () => openTab(`env:${org}/${project.id}`, `Environments · ${project.name}`, () => environmentsView(org, project)) }),
    expandable(treeNode({ label: "Pipelines", caret: "▸" }), async () => {
      const pipelines = await cached(`pipes:${org}/${base}`, () => api(fresh(devopsUrl(org, `${base}/pipelines`), `pipes:${org}/${base}`)));
      if (!pipelines.length) return [h("div", { class: "loading", text: "No pipelines." })];
      return pipelines.map((p) => treeNode({ label: p.name, title: `${p.folder} · ${p.name}`,
        meta: p.latest ? resultChip(outcome(p.latest)) : h("span", { class: "kind", text: "no runs" }),
        onclick: () => openTab(`pipe:${org}/${project.id}/${p.id}`, p.name, () => pipelineView(org, project, p)) }));
    }),
    expandable(treeNode({ label: "Repositories", caret: "▸" }), async () => {
      const repos = await cached(`repos:${org}/${base}`, () => api(fresh(devopsUrl(org, `${base}/repositories`), `repos:${org}/${base}`)));
      if (!repos.length) return [h("div", { class: "loading", text: "No repositories." })];
      return repos.map((r) => h("div", { class: "node", role: "treeitem", title: r.defaultBranch ?? "" }, h("span", { class: "caret" }),
        h("span", { class: "label" }, webLink(r.web, r.name)), h("span", { class: "meta" }, h("span", { class: "kind", text: r.disabled ? "disabled" : r.defaultBranch ?? "" }))));
    }),
  ]);
}

function renderChanges(box, changes) {
  if (!changes) { box.lastChild.textContent = "Could not read the activity log."; return; }
  if (!changes.length) { box.lastChild.textContent = "Nothing changed in Azure by this run's service connections."; return; }
  const groups = Map.groupBy(changes, (c) => c.resourceGroup);
  box.lastChild.replaceWith(...[...groups].map(([rg, list]) => h("div", { class: "change-group" }, h("div", { class: "kind", text: rg }),
    ...list.map((c) => h("div", { class: "change", title: `${c.type} · ${c.connection} · ${fmtDate(c.time)}` },
      h("span", { class: `result ${c.operation === "delete" ? "bad" : "ok"}`, text: c.operation === "delete" ? "deleted" : "written" }),
      webLink(`https://portal.azure.com/#resource${c.resourceId}`, ` ${shortIds(c.name)}`), h("span", { class: "muted", text: ` ${c.type.split("/").pop()}` }))))),
    h("p", { class: "hint", text: `${changes.length} resources · from the activity log, by the identities of this project's service connections` }));
}

// Which pipeline runs changed a resource: activity log changes by app identities, matched to service connections.
function deploymentsView(access) {
  const v = shell(`Deployed by`, `${access.name} · last 30 days`);
  const request = latest();
  v.toolbar.append(h("button", { class: "ghost", text: "Refresh", onclick: load }));
  v.detail.remove();

  async function load() {
    v.grid.replaceChildren(h("div", { class: "loading", text: "Reading the activity log and matching pipeline runs…" }));
    const list = await guarded(v.grid, access, () => api(`/api/deployments?resourceId=${encodeURIComponent(access.resourceId)}`, { signal: request.next() }));
    if (!list) return;
    if (!list.length) {
      v.grid.replaceChildren(h("div", { class: "loading", text: "No changes by pipelines or other app identities in the last 30 days." }));
      return;
    }
    const days = Map.groupBy(list, (d) => new Date(d.time).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }));
    v.grid.replaceChildren(h("div", { class: "timeline" }, ...[...days].map(([day, items]) => h("section", {},
      h("h4", { class: "timeline-day", text: day }),
      ...items.map((d) => h("div", { class: `timeline-item ${d.pipeline ? "pipeline" : "other"}` },
        h("span", { class: "timeline-time", title: fmtDate(d.time), text: new Date(d.time).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) }),
        h("div", { class: "timeline-card" },
          d.pipeline
            ? h("div", { class: "timeline-title" }, h("b", { text: d.pipeline }), webLink(d.web, `run ${d.runNumber}`))
            : h("div", { class: "timeline-title" }, h("b", { text: d.connection ? `${d.connection}` : "Another app" }), h("span", { class: "muted", text: d.connection ? "no matching run found" : "not a pipeline of your organizations" })),
          d.commit ? h("div", { class: "flow-commit" }, h("span", { class: "sha", text: shortSha(d.commit) }), h("span", { class: "branch", text: d.branch ?? "" }), d.project ? h("span", { class: "muted", text: `${d.organization} · ${d.project}` }) : null) : null,
          h("div", { class: "timeline-op mono", text: d.operation }))))))));
    v.footer.replaceChildren(h("span", { text: "From the activity log; runs are matched through the service connections of the organizations in the DevOps tab." }));
  }

  load();
  return { root: v.root, dispose: () => request.stop() };
}

// One card per environment: the run, commit and stage that deployed there last.
function environmentsView(org, project) {
  const v = shell(`Environments`, `${org} · ${project.name} · what runs where`);
  const request = latest();
  v.toolbar.append(h("button", { class: "ghost", text: "Refresh", onclick: load }));
  v.detail.remove();

  async function load() {
    v.grid.replaceChildren(h("div", { class: "loading", text: "Reading environments and their last deployments…" }));
    const envs = await attempt(() => api(devopsUrl(org, `${project.id}/environments`), { signal: request.next() }));
    if (!envs) { v.grid.replaceChildren(h("div", { class: "loading", text: "Could not read the environments." })); return; }
    if (!envs.length) { v.grid.replaceChildren(h("div", { class: "loading", text: "No environments in this project. Deployment jobs create them (environment: dev)." })); return; }
    const commits = new Set(envs.map((e) => e.last?.commit).filter(Boolean));
    v.grid.replaceChildren(h("div", { class: "env-grid" }, ...envs.map((e) => {
      const d = e.last;
      return h("div", { class: `env-card ${d ? RESULT_CLASS[d.result] ?? "run" : "muted"}` },
        h("h3", { text: e.name }),
        d ? [resultChip(d.result),
          h("p", {}, webLink(d.web, `${d.pipeline} · run ${d.runId}`)),
          h("p", { class: "mono", title: d.commit ?? "", text: `${d.branch ?? ""} @ ${shortSha(d.commit)}` }),
          h("p", { class: "muted", title: fmtDate(d.finished), text: `${d.stage ?? ""} · ${since(d.finished)}` })]
          : h("p", { class: "muted", text: "Nothing deployed yet." }));
    })));
    v.footer.replaceChildren(h("span", { text: `${envs.length} environments · ${commits.size === 1 ? "all on the same commit" : `${commits.size} different commits`}` }));
  }

  load();
  return { root: v.root, dispose: () => request.stop() };
}

// ---------- start ----------
// Warm the other sections' lists in the background, so switching sections is instant.
function prefetch(sub) {
  for (const section of ["storage", "servicebus", "websites"]) if (section !== state.section) sectionLists(section, sub, false).catch(() => {});
}

async function start() {
  if (!token) {
    $("view").replaceChildren(h("div", { class: "empty" }, h("h1", { text: "Open from the terminal" }), h("p", { class: "muted", text: "Use the link ClearExplorer printed when it started: it carries this run's access token." })));
    return;
  }
  document.querySelectorAll(".sections button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".sections button").forEach((x) => x.classList.toggle("active", x === b));
    state.section = b.dataset.section;
    renderTree();
  }));
  $("tree-filter").addEventListener("input", debounce(applyFilter, 80));
  $("tree-refresh").addEventListener("click", refreshTree);
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) { e.preventDefault(); $("tree-filter").focus(); }
  });

  const [session, subs, prefs] = await Promise.all([attempt(() => api("/api/session")), attempt(() => api("/api/subscriptions")), attempt(() => api("/api/preferences"))]);
  if (session) {
    state.readOnly = session.readOnly;
    if (session.desktop) {
      // The app window shows only ClearExplorer: outside links open in the default browser.
      document.addEventListener("click", (e) => {
        const link = e.target.closest?.("a[target=_blank]");
        if (!link) return;
        e.preventDefault();
        attempt(() => api(`/api/open?url=${encodeURIComponent(link.href)}`, { method: "POST" }));
      });
    }
    $("account").textContent = session.account;
    attempt(() => api("/api/session/token")).then((t) => t && showToken(t));
    $("access-btn").addEventListener("click", () => { const open = document.querySelector(".popover"); if (open) open.remove(); else document.body.append(tokenPanel()); });
    $("mode").textContent = session.readOnly ? "Read-only" : "Writes need typed confirmation";
  }
  if (prefs) { state.pipelineWorkspaces = prefs.pipelineWorkspaces ?? {}; setFavorites(prefs.favorites); state.devops = prefs.devOpsOrganizations ?? []; }
  if (!subs) return;
  const select = $("subscription");
  select.replaceChildren(...subs.map((s) => h("option", { value: s.id, text: s.name })));
  const remembered = prefs?.lastSubscriptionId;
  state.subscription = subs.some((s) => s.id === remembered) ? remembered : subs[0]?.id ?? null;
  select.value = state.subscription ?? "";
  select.addEventListener("change", () => {
    for (const tab of [...state.tabs]) if (tab.key.startsWith("logs:")) closeTab(tab);
    state.subscription = select.value;
    attempt(() => api(`/api/preferences/subscription?id=${encodeURIComponent(select.value)}`, { method: "PUT" }));
    renderTree();
    prefetch(select.value);
  });
  await renderTree();
  if (state.subscription) prefetch(state.subscription);
}

start();
