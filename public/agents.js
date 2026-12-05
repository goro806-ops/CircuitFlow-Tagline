const $ = (id) => document.getElementById(id);

const promptEl = $("prompt");
const runBtn = $("runBtn");
const statusBadge = $("statusBadge");
const emptyState = $("emptyState");
const loadingState = $("loadingState");
const errorState = $("errorState");
const results = $("results");

const TOKEN_KEY = "cf_token";
const USER_KEY = "cf_user";

function show(el) { if (el) el.classList.remove("hidden"); }
function hide(el) { if (el) el.classList.add("hidden"); }

function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

function getUser() {
  try { return JSON.parse(localStorage.getItem(USER_KEY) || "null"); } catch { return null; }
}

function setSession(token, user) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  updateAuthUI();
}

function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  updateAuthUI();
}

function authHeaders(extra = {}) {
  const h = { ...extra };
  const t = getToken();
  if (t) h["Authorization"] = `Bearer ${t}`;
  return h;
}

function bindProtectedDownload(element, url, filename) {
  if (!element) return;
  element.href = '#';
  element.onclick = async (event) => {
    event.preventDefault();
    try {
      const response = await fetch(url, { headers: authHeaders() });
      if (!response.ok) throw new Error(`Download failed (HTTP ${response.status})`);
      const blob = await response.blob();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) {
      alert(error.message || 'Download failed');
    }
  };
}

function updateAuthUI() {
  const user = getUser();
  const chip = $("userChip");
  const googleBtn = $("googleBtn");
  const logoutBtn = $("logoutBtn");
  if (user && getToken()) {
    if (chip) {
      chip.textContent = user.name || user.email || "Signed in";
      show(chip);
    }
    if (googleBtn) googleBtn.style.display = "none";
    if (logoutBtn) show(logoutBtn);
  } else {
    if (chip) hide(chip);
    if (logoutBtn) hide(logoutBtn);
  }
}

function setBadge(text, kind) {
  statusBadge.textContent = text;
  statusBadge.className = "badge" + (kind ? " " + kind : "");
}

function handleOAuthReturn() {
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const params = new URLSearchParams([...query, ...hash]);
  if (params.get("auth_error")) {
    alert("Google sign-in failed: " + params.get("auth_error"));
    window.history.replaceState({}, "", "/agents.html");
    return;
  }
  if (params.get("google_auth") === "1" && params.get("token")) {
    setSession(params.get("token"), {
      name: params.get("name") || "",
      email: params.get("email") || ""
    });
    window.history.replaceState({}, "", "/agents.html");
  }
}

async function loadStatus() {
  try {
    const res = await fetch("/api/agents/status");
    const data = await res.json();
    if (data.success) {
      const llm = data.llm_enabled ? "LLM on" : "rules";
      setBadge(`v${data.version || "?"} · ${llm}`, "ok");
      const googleBtn = $("googleBtn");
      if (googleBtn) {
        if (data.auth && data.auth.google_configured) {
          googleBtn.style.display = getToken() ? "none" : "inline-flex";
        } else {
          googleBtn.style.display = "none";
        }
      }
    } else setBadge("API error", "err");
  } catch {
    setBadge("offline", "err");
  }
}

function renderSummary(data) {
  const p = data.project || {};
  const s = data.summary || {};

  $("resultTitle").textContent = p.project_id || data.project_id || "Project";
  $("resultMeta").textContent = p.user_intent?.raw_text || "";

  const status = p.status || data.status || "unknown";
  const statusEl = $("resultStatus");
  statusEl.textContent = status;
  statusEl.className = "badge " + (status === "needs_human" ? "warn" : status === "failed" ? "err" : "ok");

  $("constraintsOut").textContent = JSON.stringify(s.constraints || p.user_intent?.parsed_constraints || {}, null, 2);
  $("archOut").textContent = JSON.stringify({
    mcu: s.architecture_mcu || p.architecture?.mcu_family,
    wireless: p.architecture?.wireless,
    power: p.architecture?.power_architecture,
    blocks: p.architecture?.blocks?.map(b => b.name)
  }, null, 2);
  $("bomOut").textContent = JSON.stringify({
    estimate: s.bom_estimate || p.bom?.estimated_total,
    target: p.bom?.target_cost,
    meets_target: p.bom?.meets_target,
    items: p.bom?.line_items?.length,
    source: p.bom?.source
  }, null, 2);
  $("pcbOut").textContent = JSON.stringify(s.pcb || (p.pcb && {
    size_mm: `${p.pcb.outline.width_mm}x${p.pcb.outline.height_mm}`,
    layers: p.pcb.layers,
    placements: p.pcb.placements?.length,
    issues: p.pcb.issues
  }) || {}, null, 2);
  $("fwOut").textContent = JSON.stringify({
    modules: s.firmware_modules || p.firmware?.modules?.length,
    mcu: p.firmware?.board_support?.mcu_family
  }, null, 2);
  $("encOut").textContent = JSON.stringify(s.enclosure || p.enclosure?.outer_mm || {}, null, 2);
  $("reviewsOut").textContent = JSON.stringify({
    review_count: s.reviews ?? p.reviews?.length,
    needs_human: s.needs_human ?? !!p.escalation,
    human_decision: p.escalation?.human_decision,
    reviews: p.reviews
  }, null, 2);
  $("rawOut").textContent = JSON.stringify(p, null, 2);

  const hr = $("humanReview");
  if (hr) {
    if (p.status === "needs_human" || (p.escalation && !p.escalation.human_decision)) {
      show(hr);
      hr.dataset.projectId = p.project_id;
    } else hide(hr);
  }

  const id = p.project_id;
  const exportLink = $("exportLink");
  const stlLink = $("stlLink");
  const kicadLink = $("kicadLink");
  const viewLink = $("viewProjectLink");
  if (id) {
    bindProtectedDownload(exportLink, `/api/agents/projects/${id}/export`, `${id}.json`); if (exportLink) show(exportLink);
    bindProtectedDownload(stlLink, `/api/agents/projects/${id}/enclosure.stl`, `${id}.stl`); if (stlLink) show(stlLink);
    bindProtectedDownload(kicadLink, `/api/agents/projects/${id}/kicad.sch`, `${id}.kicad_sch`); if (kicadLink) show(kicadLink);
    if (viewLink) {
      viewLink.href = `/project.html?id=${encodeURIComponent(id)}`;
      show(viewLink);
    }
    loadTurnkeyStatus(id);
  }

  hide(emptyState); hide(loadingState); hide(errorState); show(results);
}

function renderTurnkeyStatus(data) {
  const card = $("turnkeyCard");
  if (!card) return;
  show(card);
  const status = data.readiness_status || data.stage || "unknown";
  const badge = $("turnkeyStatus");
  if (badge) {
    badge.textContent = data.production_ready ? "production-ready pending release record" : status;
    badge.className = "badge " + (data.production_ready ? "ok" : status === "BLOCKED_PENDING_HUMAN_AND_EVIDENCE_GATES" ? "warn" : "ok");
  }
  const meta = $("turnkeyMeta");
  if (meta) meta.textContent = `Stage: ${data.stage || "unknown"} · Revision: ${(data.revision || "").slice(0, 12) || "not available"}`;
  const out = $("turnkeyOut");
  if (out) out.textContent = JSON.stringify({ production_ready: data.production_ready, validation: data.validation, bom: data.bom, blockers: data.blockers }, null, 2);
  const blockers = Array.isArray(data.blockers) ? data.blockers : [];
  const blockersOut = $("blockersOut");
  if (blockersOut) blockersOut.textContent = blockers.length ? `Blockers: ${blockers.join(" · ")}` : "No automated blockers reported. Human evidence and sign-off gates still apply.";
  if ($("validateAllBtn")) $("validateAllBtn").dataset.projectId = data.project_id || "";
  if ($("releasePackageBtn")) {
    $("releasePackageBtn").dataset.projectId = data.project_id || "";
    bindProtectedDownload($("releasePackageBtn"), `/api/agents/projects/${data.project_id}/release-package`, `${data.project_id}-release-candidate.zip`);
  }
}

async function loadTurnkeyStatus(projectId) {
  try {
    const res = await fetch(`/api/agents/projects/${projectId}/turnkey-status`, { headers: authHeaders() });
    const data = await res.json();
    if (res.ok && data.success) renderTurnkeyStatus(data);
  } catch (_) {}
}

async function pollRun(runId) {
  for (let attempt = 0; attempt < 180; attempt += 1) {
    const res = await fetch(`/api/agents/runs/${encodeURIComponent(runId)}`, { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || `Run status failed (HTTP ${res.status})`);
    const state = data.run || {};
    const loadingText = loadingState.querySelector("p");
    if (loadingText) loadingText.textContent = `Agents working… ${state.status || "queued"}`;
    if (state.status === "completed") return state.project_id;
    if (state.status === "failed") throw new Error(state.error || "Design run failed");
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error("Design run is still processing; reopen the project list and check again shortly.");
}

async function validateAll() {
  const id = $("validateAllBtn")?.dataset?.projectId;
  if (!id) return;
  const button = $("validateAllBtn");
  if (button) button.disabled = true;
  try {
    const res = await fetch(`/api/agents/projects/${id}/validate-all`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: "{}"
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || "Validation failed");
    renderTurnkeyStatus(data.overview || data);
  } catch (err) {
    alert(err.message || "Validation failed");
  } finally {
    if (button) button.disabled = false;
  }
}

async function runPipeline() {
  const prompt = promptEl.value.trim();
  if (!prompt) { promptEl.focus(); return; }

  runBtn.disabled = true;
  hide(emptyState); hide(results); hide(errorState); show(loadingState);

  try {
    const res = await fetch("/api/agents/run-async", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prompt })
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
    const projectId = await pollRun(data.run_id);
    const projectResponse = await fetch(`/api/agents/projects/${projectId}`, { headers: authHeaders() });
    const projectData = await projectResponse.json();
    if (!projectResponse.ok || !projectData.success) throw new Error(projectData.error || "Completed project could not be loaded");
    renderSummary({ success: true, project: projectData.project, project_id: projectId, status: projectData.project.status });
    loadProjects();
  } catch (err) {
    hide(loadingState);
    errorState.textContent = err.message || String(err);
    show(errorState);
  } finally {
    runBtn.disabled = false;
  }
}

async function submitHumanReview(decision) {
  const hr = $("humanReview");
  const id = hr?.dataset?.projectId;
  if (!id) return;
  const comments = $("reviewComments")?.value || "";
  const reviewed_by = $("reviewBy")?.value || getUser()?.name || "web-ui";
  try {
    const res = await fetch(`/api/agents/projects/${id}/review`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ decision, comments, reviewed_by })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || "Review failed");
    const loaded = await fetch(`/api/agents/projects/${id}`, { headers: authHeaders() });
    const body = await loaded.json();
    renderSummary({ success: true, project: body.project, status: body.project.status, project_id: id });
    loadProjects();
  } catch (err) {
    alert(err.message);
  }
}

async function loadProjects() {
  const list = $("projectList");
  try {
    const res = await fetch("/api/agents/projects", { headers: authHeaders() });
    const data = await res.json();
    const projects = data.projects || [];
    if (!projects.length) {
      list.innerHTML = '<li class="empty-msg">No saved projects yet</li>';
      return;
    }
    list.innerHTML = projects.map(p => `
      <li data-id="${p.project_id}">
        <span class="id">${p.project_id}</span>
        <span class="prompt">${(p.prompt || "").replace(/</g, "&lt;")}</span>
        <span class="badge ${p.status === "needs_human" ? "warn" : p.status === "failed" ? "err" : "ok"}">${p.status || ""}</span>
      </li>`).join("");

    list.querySelectorAll("li[data-id]").forEach(li => {
      li.addEventListener("click", () => {
        const id = li.getAttribute("data-id");
        window.location.href = `/project.html?id=${encodeURIComponent(id)}`;
      });
    });
  } catch {
    list.innerHTML = '<li class="empty-msg">Could not load projects</li>';
  }
}

runBtn.addEventListener("click", runPipeline);
$("refreshProjects").addEventListener("click", loadProjects);
$("validateAllBtn")?.addEventListener("click", validateAll);
const logoutBtn = $("logoutBtn");
if (logoutBtn) logoutBtn.addEventListener("click", () => { clearSession(); loadProjects(); });

document.querySelectorAll(".chip").forEach(btn => {
  btn.addEventListener("click", () => {
    promptEl.value = btn.getAttribute("data-prompt") || "";
    promptEl.focus();
  });
});
promptEl.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") runPipeline();
});

["approveBtn", "changesBtn", "rejectBtn"].forEach(id => {
  const el = $(id);
  if (!el) return;
  el.addEventListener("click", () => {
    const map = { approveBtn: "approved", changesBtn: "changes_requested", rejectBtn: "rejected" };
    submitHumanReview(map[id]);
  });
});

handleOAuthReturn();
updateAuthUI();
loadStatus();
loadProjects();
