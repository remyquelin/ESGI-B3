const API = "/api/v1";
const names = { instances: "Instances", ressources: "Ressources", activite: "Activité", parametres: "Paramètres" };
const $ = selector => document.querySelector(selector);

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    credentials: "include",
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers }
  });
  if (response.status === 401) {
    const returnTo = location.pathname + location.search + location.hash;
    window.location.assign(`login.html?return_to=${encodeURIComponent(returnTo)}`);
    throw new Error("Session expirée.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail || `Erreur API (${response.status}).`);
  }
  return response.status === 204 ? null : response.json();
}

function setError(id, error) {
  const node = document.getElementById(id);
  if (node) node.textContent = error ? error.message : "";
}

function safeText(tag, className, value) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = value ?? "";
  return element;
}

function showPage(key) {
  const page = names[key] ? key : "instances";
  document.querySelectorAll("[data-view]").forEach(node => node.classList.toggle("active", node.dataset.view === page));
  document.querySelectorAll(".nav-link").forEach(node => {
    const active = node.dataset.page === page;
    node.classList.toggle("active", active);
    if (active) node.setAttribute("aria-current", "page");
    else node.removeAttribute("aria-current");
  });
  $("#breadcrumb").textContent = names[page];
  if (page === "instances") loadInstances();
  if (page === "ressources") loadResources();
  if (page === "activite") loadActivity();
  if (page === "parametres") loadSettings();
}

async function loadInstances() {
  setError("instances-error", null);
  try {
    const data = await api("/instances");
    const instances = data.items ?? data;
    const list = $("#instance-list");
    list.replaceChildren();
    let cpu = 0, memory = 0, active = 0;
    for (const vm of instances) {
      cpu += Number(vm.cpu ?? vm.vcpu ?? 0);
      memory += Number(vm.memory_gb ?? vm.memory ?? 0);
      if (vm.status === "running" || vm.status === "running_pending") active++;
      list.append(renderInstance(vm));
    }
    if (!instances.length) list.append(safeText("p", "empty-state", "Aucune instance. Créez votre première machine pour commencer."));
    $("#active-count").textContent = active;
    $("#cpu-total").textContent = `${cpu} vCPU`;
    $("#memory-total").textContent = `${memory} Go`;
    $("#instance-count").textContent = `${instances.length} instance${instances.length === 1 ? "" : "s"}`;
  } catch (error) {
    $("#instance-list").replaceChildren(safeText("p", "empty-state", "Les instances ne sont pas disponibles."));
    setError("instances-error", error);
  }
}

function renderInstance(vm) {
  const article = safeText("article", "instance-row", "");
  const identity = safeText("div", "instance-identity", "");
  identity.append(safeText("span", "os-icon", (vm.image ?? vm.os ?? "VM").slice(0, 1).toUpperCase()));
  const labels = safeText("span", "", "");
  labels.append(safeText("strong", "", vm.name), safeText("small", "", `${vm.image ?? vm.os ?? "Machine virtuelle"} · ${vm.id}`));
  identity.append(labels);
  const statusText = ({ running: "En ligne", stopped: "Arrêtée", provisioning: "Création en cours", stopping: "Arrêt en cours", deleting: "Suppression en cours", failed: "Échec" })[vm.status] ?? vm.status;
  const status = safeText("span", `status ${vm.status === "stopped" ? "status-warn" : ""}`, "");
  status.append(safeText("i", "dot", ""), document.createTextNode(` ${statusText}`));
  const stateCell = safeText("span", "instance-meta", "État ");
  stateCell.append(status);
  const cpu = safeText("span", "instance-meta", `CPU ${vm.cpu ?? vm.vcpu} vCPU`);
  const ram = safeText("span", "instance-meta", `Mémoire ${vm.memory_gb ?? vm.memory} Go`);
  const actions = safeText("div", "instance-actions", "");
  const action = vm.status === "running" ? "stop" : "start";
  if (["running", "stopped"].includes(vm.status)) {
    const toggle = safeText("button", "small-button", action === "stop" ? "Arrêter" : "Démarrer");
    toggle.type = "button";
    toggle.addEventListener("click", () => runAction(vm.id, action));
    actions.append(toggle);
    const backup = safeText("button", "small-button", "Sauvegarder");
    backup.type = "button";
    backup.addEventListener("click", () => runAction(vm.id, "backup"));
    actions.append(backup);
  }
  const remove = safeText("button", "small-button danger", "Supprimer");
  remove.type = "button";
  remove.addEventListener("click", () => runAction(vm.id, "delete"));
  actions.append(remove);
  article.append(identity, stateCell, cpu, ram, actions);
  return article;
}

async function runAction(id, action) {
  if (action === "delete" && !window.confirm("Demander la suppression de cette instance ?")) return;
  try {
    await api(`/instances/${encodeURIComponent(id)}/actions`, { method: "POST", body: JSON.stringify({ action }) });
    await loadInstances();
  } catch (error) {
    setError("instances-error", error);
  }
}

async function loadResources() {
  setError("resources-error", null);
  try {
    const data = await api("/resources");
    $("#resource-vms").textContent = `${data.instances.used} / ${data.instances.limit}`;
    $("#resource-cpu").textContent = `${data.cpu.used} / ${data.cpu.limit} vCPU`;
    $("#resource-ram").textContent = `${data.memory_gb.used} / ${data.memory_gb.limit} Go`;
    const list = $("#resource-list");
    list.replaceChildren();
    for (const [label, resource] of [["vCPU", data.cpu], ["Mémoire", data.memory_gb], ["Stockage", data.storage_gb]]) {
      list.append(renderMeter(label, resource.used, resource.limit, resource.unit ?? ""));
    }
  } catch (error) {
    $("#resource-list").replaceChildren(safeText("p", "empty-state", "Les quotas ne sont pas disponibles."));
    setError("resources-error", error);
  }
}

function renderMeter(label, used, limit, unit) {
  const item = safeText("div", "resource-item", "");
  const heading = safeText("div", "resource-heading", "");
  heading.append(safeText("strong", "", label), safeText("span", "", `${used} / ${limit} ${unit}`));
  const track = safeText("div", "meter", "");
  const fill = safeText("i", "", "");
  fill.style.width = `${limit > 0 ? Math.min(used / limit * 100, 100) : 0}%`;
  track.append(fill);
  item.append(heading, track);
  return item;
}

async function loadActivity() {
  setError("activity-error", null);
  try {
    const data = await api("/activity?limit=50");
    const events = data.items ?? data;
    const list = $("#activity-list");
    list.replaceChildren();
    $("#activity-count").textContent = `${events.length} événement${events.length === 1 ? "" : "s"}`;
    if (!events.length) list.append(safeText("p", "empty-state", "Aucune activité pour le moment."));
    for (const event of events) {
      const row = safeText("article", "activity-row", "");
      row.append(safeText("span", "activity-icon", event.category === "backup" ? "⛨" : "◷"));
      const body = safeText("div", "activity-body", "");
      body.append(safeText("strong", "", event.message));
      const time = safeText("time", "", new Date(event.created_at).toLocaleString("fr-FR"));
      time.dateTime = event.created_at;
      body.append(time);
      row.append(body);
      list.append(row);
    }
  } catch (error) {
    $("#activity-list").replaceChildren(safeText("p", "empty-state", "L'activité n'est pas disponible."));
    setError("activity-error", error);
  }
}

async function loadSettings() {
  setError("settings-error", null);
  try {
    const data = await api("/settings");
    $("#workspace-name").value = data.display_name ?? "";
    $("#workspace-email").value = data.email ?? "";
    $("#notifications").checked = Boolean(data.notifications);
    $("#user-name").textContent = data.display_name || data.email || "Mon espace";
    $("#user-avatar").textContent = (data.display_name || data.email || "M").slice(0, 1).toUpperCase();
    $("#sso-status").textContent = data.sso?.enabled ? `Actif · ${data.sso.provider}` : "Non configuré";
    $("#airback-status").textContent = data.airback?.connected ? `Connecté · dernière vérification ${data.airback.checked_at ?? ""}` : "Non connecté";
  } catch (error) {
    setError("settings-error", error);
  }
}

document.querySelectorAll(".nav-link").forEach(link => link.addEventListener("click", event => {
  event.preventDefault();
  if (location.hash !== link.hash) history.pushState(null, "", link.hash);
  showPage(link.dataset.page);
}));
window.addEventListener("hashchange", () => showPage(location.hash.slice(1)));
window.addEventListener("popstate", () => showPage(location.hash.slice(1)));

const dialog = $("#create-dialog");
const requestedPlan = new URLSearchParams(location.search).get("plan");
const planSelect = $("#instance-plan");
if ([...planSelect.options].some(option => option.value === requestedPlan)) {
  planSelect.value = requestedPlan;
}

$("#create-open").addEventListener("click", () => dialog.showModal());
$("#create-close").addEventListener("click", () => dialog.close());
$("#create-cancel").addEventListener("click", () => dialog.close());
$("#create-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const data = new FormData(form);
  $("#create-error").textContent = "";
  try {
    await api("/instances", { method: "POST", body: JSON.stringify({
      name: data.get("name"), image: data.get("image"), plan: data.get("plan")
    }) });
    form.reset();
    dialog.close();
    await loadInstances();
  } catch (error) {
    $("#create-error").textContent = error.message;
  }
});

$("#settings-form").addEventListener("submit", async event => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  $("#settings-message").textContent = "";
  try {
    await api("/settings", { method: "PATCH", body: JSON.stringify({
      display_name: data.get("displayName"), notifications: data.has("notifications")
    }) });
    $("#settings-message").textContent = "Préférences enregistrées.";
    await loadSettings();
  } catch (error) {
    setError("settings-error", error);
  }
});

$("#airback-refresh").addEventListener("click", async () => {
  try {
    await api("/integrations/airback/refresh", { method: "POST", body: "{}" });
    await loadSettings();
  } catch (error) {
    setError("settings-error", error);
  }
});
$("#logout").addEventListener("click", async () => {
  try {
    await fetch("/auth/logout", { method: "POST", credentials: "include" });
  } finally {
    window.location.assign("login.html");
  }
});

showPage(location.hash.slice(1));
