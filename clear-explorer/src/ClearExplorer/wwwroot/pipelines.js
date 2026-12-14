"use strict";

function elapsed(start, end) {
  if (!start) return "—";
  const s = Math.max(0, Math.round(((end ? Date.parse(end) : Date.now()) - Date.parse(start)) / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor(s / 60) % 60}m` : s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
}

function stageMark(name, value) {
  const title = `${name}: ${RESULT_LABEL[value] ?? value ?? "no record"}`;
  const icon = { succeeded: "✓", failed: "×", partiallySucceeded: "!", succeededWithIssues: "!", skipped: "–", canceled: "⊘", inProgress: "◷", notStarted: "○" };
  return h("span", { class: "stage-mark " + (RESULT_CLASS[value] ?? (value ? "run" : "none")), role: "img", title, "aria-label": title, text: icon[value] ?? (value ? "…" : "·") });
}

function pipelineView(org, project, pipeline) {
  const v = shell(pipeline.name, [org, project.name, pipeline.folder?.replace(/^\\/, "")].filter(Boolean).join(" / "));
  v.root.classList.add("pipeline");
  const request = latest(), inspect = latest();
  const lane = h("div", { class: "flow-lane" });
  const stats = h("div", { class: "run-stats" });
  const search = h("input", { type: "search", autocomplete: "off", placeholder: "Run, commit, message or author", "aria-label": "Find a run", oninput: render });
  const branch = h("select", { "aria-label": "Branch", onchange: render });
  const status = h("select", { "aria-label": "Result", onchange: render });
  const refresh = h("button", { class: "ghost small", text: "↻ Refresh", onclick: load });
  const logs = h("button", { class: "primary small", text: "Log Analytics", onclick: () => openRunLogs(org, project, pipeline, selected) });
  const summary = h("span", { "aria-live": "polite" });
  let flow, selected;
  v.head.append(h("span", { class: "spacer" }), refresh, logs);
  v.toolbar.before(stats, lane);
  const reset = h("button", { class: "ghost small", text: "Reset", onclick: () => { clearFilters(); render(); search.focus(); } });
  v.toolbar.append(search, branch, status, reset, summary);
  const placeholder = (text) => h("div", { class: "loading", role: "status", text });
  v.grid.addEventListener("keydown", e => {
    if (!e.target.matches(".run-id") || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const row = e.target.closest("tr");
    const next = e.key === "ArrowDown" ? row.nextElementSibling : row.previousElementSibling;
    next?.querySelector(".run-id").focus();
    next?.click();
  });

  function options(el, label, values) {
    const old = el.value;
    const items = [...new Set(values.filter(Boolean))];
    el.replaceChildren(h("option", { value: "", text: label }), ...items.map(value => h("option", { value, text: RESULT_LABEL[value] ?? value })));
    if (items.includes(old)) el.value = old;
  }

  async function load() {
    const signal = request.next();
    inspect.stop();
    flow = null;
    v.detail.hidden = v.toolbar.hidden = lane.hidden = stats.hidden = logs.disabled = true;
    v.grid.replaceChildren(placeholder("Loading pipeline history…"));
    v.footer.replaceChildren();
    const data = await attempt(() => api(devopsUrl(org, `${project.id}/pipelines/${pipeline.id}/flow`), { signal }));
    if (signal.aborted) return;
    if (!data?.runs.length) {
      v.grid.replaceChildren(placeholder(data ? "No runs yet." : "Could not load this pipeline. Check access and refresh."));
      return;
    }
    flow = data;
    const runs = data.runs.map(x => x.run);
    options(branch, "All branches", runs.map(r => r.branch));
    options(status, "All results", runs.map(outcome));
    const failed = runs.filter(r => r.result === "failed");
    const count = runs.filter(r => r.result === "succeeded").length;
    const last = runs[0];
    stats.replaceChildren(h("span", { class: "eyebrow", text: "Latest" }), resultChip(outcome(last)), webLink(last.web, "#" + last.number),
      h("span", { text: since(last.finished ?? last.started ?? last.queued) }), h("span", { class: "spacer" }),
      h("span", { text: `Last ${runs.length}  ·  ${count} passed` }),
      h("button", { class: "failures", disabled: !failed.length, text: failed.length + " failed", onclick: () => { clearFilters(); status.value = "failed"; render(); } }));
    lane.replaceChildren(...flow.current.map(({ stage, run, behind }) => {
      const current = flow.runs[0].results[stage];
      return h("button", { class: "flow-stage " + (!run ? "never" : behind ? "behind" : "current") + (current === "failed" ? " failed" : ""),
        disabled: !run, title: run ? "Select last successful run for " + stage : "No success in this history",
        onclick: () => { clearFilters(); render(run.id); },
      }, h("span", { class: "flow-head" }, stageMark(stage, current), h("strong", { text: stage, title: stage })),
      h("span", { class: "flow-label", text: run ? "Last passed  #" + run.number : "No successful run" }),
      h("span", { class: "flow-tail" }, h("span", { class: "mono", text: shortSha(run?.commit) }),
        h("span", { text: behind ? behind + " behind" : run ? since(run.finished ?? run.started) : "—" })));
    }));
    stats.hidden = v.toolbar.hidden = false;
    lane.hidden = !flow.current.length;
    v.footer.replaceChildren(h("span", { text: flow.current.length ? "Select a stage to inspect its last successful run" : "No stage history" }), h("span", { text: "Updated " + new Date().toLocaleTimeString() }));
    render(selected?.id, true);
  }

  function clearFilters() { search.value = branch.value = status.value = ""; }

  function render(id, force = false) {
    if (!flow) return;
    const term = search.value.trim().toLowerCase();
    const matches = flow.runs.filter(({ run: r }) => (!branch.value || r.branch === branch.value) && (!status.value || outcome(r) === status.value)
      && [r.number, r.branch, r.commit, r.message, r.requestedBy].join(" ").toLowerCase().includes(term));
    summary.textContent = matches.length + " of " + flow.runs.length;
    reset.hidden = !(search.value || branch.value || status.value);
    v.detail.hidden = logs.disabled = !matches.length;
    if (!matches.length) {
      inspect.stop();
      selected = null;
      v.grid.replaceChildren(placeholder("No runs match these filters."), h("button", { class: "ghost", text: "Clear filters", onclick: () => { clearFilters(); render(); } }));
      return;
    }
    const rows = matches.map(({ run: r, results }) => {
      const row = h("tr", { class: "row", onclick: () => choose(r, row) },
        h("td", {}, h("button", { class: "run-id", text: "#" + r.number, "aria-label": "Inspect run " + r.number + ", " + outcome(r) }), resultChip(outcome(r))),
        h("td", { class: "run-message", title: r.message ?? r.branch }, h("strong", { text: r.message ?? r.branch ?? "No commit message" }),
          h("div", { class: "run-sub", text: [r.branch, shortSha(r.commit), r.requestedBy].filter(Boolean).join("  ·  ") })),
        h("td", {}, h("div", { class: "stage-path" }, ...flow.stages.map(st => stageMark(st, results[st])))),
        h("td", { title: fmtDate(r.started ?? r.queued) }, since(r.started ?? r.queued), h("div", { class: "run-sub", text: elapsed(r.started, r.finished) })));
      return row;
    });
    v.grid.replaceChildren(h("table", { class: "grid runs-matrix" },
      h("thead", {}, h("tr", {}, ...["Run", "Commit / branch", "Stages", "Started"].map(text => h("th", { text })))),
      h("tbody", {}, rows)));
    const index = Math.max(0, matches.findIndex(x => x.run.id === (typeof id === "number" ? id : selected?.id)));
    choose(matches[index].run, rows[index], force);
    if (typeof id === "number") rows[index].scrollIntoView({ block: "nearest" });
  }

  function choose(run, row, force = false) {
    v.grid.querySelector(".selected")?.classList.remove("selected");
    row.classList.add("selected");
    v.grid.querySelector("[aria-current]")?.removeAttribute("aria-current");
    row.querySelector(".run-id").setAttribute("aria-current", "true");
    if (selected?.id === run.id && !force) return;
    selected = run;
    const signal = inspect.next();
    const stages = placeholder("Loading stages…");
    const changes = h("div", { class: "changes" }, h("h4", { text: "Azure changes" }), placeholder("Reading activity…"));
    v.detail.scrollTop = 0;
    const failures = Object.entries(flow.runs.find(x => x.run.id === run.id).results).filter(([, value]) => value === "failed").map(([name]) => name);
    v.detail.replaceChildren(h("div", { class: "run-title" }, resultChip(outcome(run)), webLink(run.web, "#" + run.number + " ↗")),
      failures.length ? h("div", { class: "failed-summary", role: "status", text: "Failed in " + failures.join(", ") }) : null,
      h("p", { class: "run-caption", text: run.message ?? run.branch }),
      kvTable({ Branch: run.branch ?? "—", Commit: run.commit ?? "—", By: run.requestedBy ?? "—", Started: fmtDate(run.started ?? run.queued), Duration: elapsed(run.started, run.finished) }),
      h("h4", { text: "Stage timeline" }), stages, changes);
    const get = path => attempt(() => api(devopsUrl(org, `${project.id}/runs/${run.id}/${path}`), { signal }));
    get("stages").then(items => {
      if (signal.aborted) return;
      if (!items?.length) { stages.textContent = items ? "No stages recorded." : "Stages unavailable."; return; }
      stages.replaceWith(h("ol", { class: "stages" }, ...items.map(s => h("li", { title: fmtDate(s.started) },
        stageMark(s.name, s.result ?? s.state), h("strong", { text: s.name }), resultChip(s.result ?? s.state),
        h("span", { class: "mono", text: elapsed(s.started, s.finished) })))));
    });
    get("changes").then(items => { if (!signal.aborted) renderChanges(changes, items); });
  }

  load();
  return { root: v.root, dispose() { request.stop(); inspect.stop(); } };
}
