"use strict";

function openRunLogs(org, project, pipeline, run) {
  const sub = state.subscription;
  if (!sub) { toast("Select an Azure subscription first.", true); return; }
  const link = pipeline ? [sub, org, project.id, pipeline.id].join("/").toLowerCase() : null;
  const subscription = $("subscription").selectedOptions[0]?.textContent ?? sub;
  const name = run ? "Logs · #" + run.number : "Log Analytics";
  openTab(`logs:${link ?? sub}/${run?.id ?? ""}`, name, () => workspaceView({ sub, subscription, link, pipeline, run }));
}

function workspaceView({ sub, subscription, link, pipeline, run }) {
  const v = shell("Log Analytics", [subscription, pipeline?.name, run && "#" + run.number].filter(Boolean).join(" / "));
  v.root.classList.add("logs");
  const directory = latest(), query = latest();
  const linked = () => state.pipelineWorkspaces?.[link];
  const workspace = h("select", { "aria-label": "Workspace", onchange: protect });
  const source = h("select", { "aria-label": "Log table", onchange: protect },
    ...Object.entries({ activity: "AzureActivity", exceptions: "AppExceptions", requests: "AppRequests", traces: "AppTraces" })
      .map(([value, text]) => h("option", { value, text })));
  const range = h("select", { "aria-label": "Time window", onchange: protect },
    run ? h("option", { value: "run", text: "Run ± 5 min" }) : null,
    ...[1, 6, 24].map(n => h("option", { value: n, text: "Last " + n + "h" })));
  const search = h("input", { type: "search", autocomplete: "off", placeholder: "Filter results", "aria-label": "Filter results", oninput: render });
  const include = h("input", { type: "checkbox", autocomplete: "off", onchange: reset });
  const permission = h("label", { class: "include-messages" }, include, "Include app messages");
  const clear = h("button", { class: "ghost small", text: "Clear results", onclick: protect });
  const submit = h("button", { class: "primary", text: "Run query", onclick: execute });
  const pin = h("button", { class: "ghost small", onclick: save });
  const portal = h("span");
  const note = h("div", { class: "workspace-note" });
  const label = (text, control) => h("label", {}, text, control);
  const message = text => v.grid.replaceChildren(h("p", { class: "loading", role: "status", text }));
  let list = [], rows = [], pending = false;
  v.head.append(h("span", { class: "spacer" }), portal, h("button", { class: "ghost small", text: "↻ Workspaces", onclick: discover }));
  v.toolbar.append(label("Workspace", workspace), link ? pin : null, label("Table", source), label("Time range", range), submit);
  v.toolbar.after(h("div", { class: "log-options" }, permission, note, search, clear));
  v.footer.setAttribute("role", "status");
  v.root.addEventListener("deactivate", protect);
  v.detail.hidden = search.hidden = true;

  function windowBounds() {
    const end = range.value === "run" && run.finished ? Math.min(Date.now(), Date.parse(run.finished) + 300000) : Date.now();
    const start = range.value === "run" ? Date.parse(run.started ?? run.queued) - 300000 : end - Number(range.value) * 3600000;
    return [start, end];
  }

  function controls() {
    permission.hidden = source.value === "activity";
    const item = list.find(x => x.id === workspace.value);
    const [start, end] = windowBounds();
    const valid = start < end && end - start <= 604800000;
    const saved = linked();
    pin.textContent = saved && (saved === workspace.value || !item) ? "Unlink" : saved ? "Replace link" : "Link pipeline";
    pin.disabled = pending || (!item && !saved);
    submit.disabled = pending || !item || !valid;
    portal.replaceChildren(...(item ? [webLink("https://portal.azure.com/#resource" + item.resourceId, "Azure portal ↗")] : []));
    note.textContent = (valid ? fmtDate(start) + " – " + fmtDate(end) : "Choose a shorter time range") +
      (include.checked ? "   ·   Messages may contain sensitive data." : "") +
      (run ? "   ·   Workspace events in this window may include other workloads." : "") +
      (saved && !list.some(w => w.id === saved) ? " Linked workspace unavailable." : "");
  }

  function protect() {
    include.checked = false;
    reset();
  }

  function reset() {
    query.stop();
    rows = [];
    search.value = "";
    clear.hidden = search.hidden = v.detail.hidden = true;
    v.detail.replaceChildren();
    v.footer.replaceChildren();
    controls();
    message(workspace.value ? "Run a query to read up to 200 recent events." : "Choose a workspace in this subscription.");
  }

  async function discover() {
    const signal = directory.next();
    list = [];
    workspace.replaceChildren();
    protect();
    message("Looking up workspaces…");
    try {
      const result = await api(`/api/log-analytics/${sub}/workspaces`, { signal });
      if (signal.aborted) return;
      list = result;
      workspace.replaceChildren(h("option", { value: "", text: "Select workspace" }), ...list.map(w => h("option", { value: w.id, text: w.name, title: w.resourceId })));
      workspace.value = list.some(w => w.id === linked()) ? linked() : "";
      reset();
      if (!list.length) message("No visible workspaces. Check the subscription and workspace read access.");
    } catch (e) { if (!signal.aborted) message("Workspace discovery failed. " + e.message); }
  }

  async function save() {
    const id = workspace.value;
    const remove = linked() && (!id || id === linked());
    pending = true;
    controls();
    try {
      const links = await attempt(() => api("/api/log-analytics/" + link + (remove ? "" : "?workspace=" + encodeURIComponent(id)), { method: "PUT" }));
      if (links) {
        state.pipelineWorkspaces = links;
        toast(remove ? "Pipeline link removed." : "Workspace linked locally to " + pipeline.name);
      }
    } finally { pending = false; controls(); }
  }

  async function execute() {
    reset();
    if (submit.disabled) return;
    const signal = query.next();
    const [start, end] = windowBounds();
    const params = new URLSearchParams({ source: source.value, from: new Date(start).toISOString(), to: new Date(end).toISOString() });
    if (include.checked && source.value !== "activity") params.set("includeMessages", "true");
    submit.disabled = true;
    message("Querying " + source.selectedOptions[0].textContent + "…");
    try {
      const result = await api(`/api/log-analytics/${workspace.value}/events?${params}`, { signal });
      if (signal.aborted) return;
      rows = result.map(row => row.slice(0, include.checked || source.value === "activity" ? 4 : 3));
      clear.hidden = search.hidden = !rows.length;
      render();
    } catch (e) {
      if (!signal.aborted) message(e.status === 403 ? "Access denied. Check query permissions on this workspace and table." :
        "Query unavailable. Check that the selected table exists and receives logs. " + e.message);
    } finally { if (!signal.aborted) controls(); }
  }

  function render() {
    const filtered = rows.filter(row => row.join(" ").toLowerCase().includes(search.value.trim().toLowerCase()));
    v.detail.hidden = true;
    v.detail.replaceChildren();
    v.footer.textContent = `${filtered.length} of ${rows.length} events  ·  newest first  ·  ${include.checked ? "messages limited to 2,048 characters" : "metadata only"}`;
    if (!filtered.length) { message(rows.length ? "No events match this filter." : "No events in this window. Try another table or time range."); return; }
    const fields = ["Local time", "Status", source.value === "activity" ? "Resource group" : "App role"];
    if (source.value === "activity") fields.push("Operation");
    else if (include.checked) fields.push("Message");
    const body = h("tbody");
    for (const [time, status, resource, text] of filtered) {
      const values = [fmtDate(time), status, resource, text].slice(0, fields.length);
      const row = h("tr", { class: "row", onclick: () => {
        body.querySelector(".selected")?.classList.remove("selected");
        row.classList.add("selected");
        v.detail.hidden = false;
        v.detail.replaceChildren(h("button", { class: "ghost small", text: "Close", onclick: () => {
          v.detail.hidden = true;
          v.detail.replaceChildren();
          row.classList.remove("selected");
          row.querySelector("button").focus();
        } }), h("h3", { text: "Event details" }), kvTable({ UTC: time, Status: status, [fields[2]]: resource }),
          fields.length === 4 ? h("pre", { text: text ?? "" }) : null);
      } }, ...values.map((value, i) => h("td", {}, i === 1 && source.value === "activity" && ["failed", "succeeded"].includes(status?.toLowerCase())
        ? resultChip(status.toLowerCase()) : i ? String(value ?? "—") : h("button", { class: "run-id", text: value }))));
      body.append(row);
    }
    v.grid.replaceChildren(h("table", { class: "grid" }, h("thead", {}, h("tr", {}, ...fields.map(text => h("th", { text })))), body));
  }

  discover();
  return { root: v.root, dispose() { directory.stop(); query.stop(); } };
}
