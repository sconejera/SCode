"use strict";

const element = (id) => document.getElementById(id);
const form = element("composer");
const list = element("events");
const results = element("results");
const profile = element("profile");
let sessionId;
let active = false;
let latestState = { workspace: "", sessions: [], profiles: [], attachments: [] };
let stream;

function status(message) {
  element("status").textContent = message;
}

function busy(value) {
  active = value;
  element("submit").disabled = value || !profile.value;
  element("cancel").disabled = !value;
  element("workspace").disabled = value;
  element("attachments").disabled = value;
  element("new-session").disabled = value;
  element("fork").disabled = value;
  element("restore").disabled = value || !element("checkpoint").options.length;
  profile.disabled = value;
  for (const item of element("sessions").querySelectorAll("button")) item.disabled = value;
}

function append(event) {
  if (!event || event.schemaVersion !== 1 || typeof event.type !== "string") return;
  if (event.sessionId && !sessionId) sessionId = event.sessionId;
  if (event.sessionId && sessionId && event.sessionId !== sessionId) return;
  const payload = event.payload || event.data || {};
  if (event.type === "model.delta" && typeof payload.text === "string") {
    if (!stream) {
      stream = document.createElement("li");
      stream.dataset.kind = "text";
      list.append(stream);
    }
    stream.append(document.createTextNode(payload.text));
  } else {
    stream = undefined;
    if (["turn.started", "turn.finished", "tool.proposed", "tool.finished", "checkpoint.created",
      "permission.requested", "permission.resolved", "session.notice", "session.error"].includes(event.type)) {
      const item = document.createElement("li");
      const label = document.createElement("strong");
      const detail = document.createElement("pre");
      label.textContent = event.type;
      detail.textContent = JSON.stringify(payload, null, 2).slice(0, 24_000);
      item.append(label, detail);
      if (event.type === "tool.finished" && payload.output?.paused === true && active) element("resume-browser").hidden = false;
      if (event.type === "tool.finished" && payload.output?.mimeType === "image/jpeg" && event.correlationId) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Ver captura";
        button.addEventListener("click", () => {
          void window.scode.preview(event.correlationId).then((url) => {
            const image = document.createElement("img");
            image.alt = "Captura del navegador";
            image.src = url;
            button.replaceWith(image);
          }).catch((error) => status(error.message));
        });
        item.append(button);
      }
      list.append(item);
    }
  }
  while (list.children.length > 350) list.firstElementChild.remove();
  element("empty").hidden = list.children.length > 0;
  results.scrollTop = results.scrollHeight;
}

function showAttachments(paths) {
  const text = paths.join(", ");
  element("attachment-paths").textContent = text;
  element("attachment-paths").title = text;
  element("send-media").hidden = !paths.length;
  if (!paths.length) element("send-attachments").checked = false;
}

function show(next) {
  latestState = next;
  element("workspace-path").textContent = next.workspace;
  showAttachments(next.attachments);
  const selectedProfile = profile.value;
  profile.replaceChildren(...next.profiles.map(({ id, model }) => {
    const option = document.createElement("option");
    option.value = id;
    option.textContent = model ? id + " · " + model : id;
    return option;
  }));
  if (next.profiles.some(({ id }) => id === selectedProfile)) profile.value = selectedProfile;
  const sessions = element("sessions");
  const selectedSession = next.sessions.find(({ id }) => id === sessionId);
  if (selectedSession) element("session-title").textContent = selectedSession.title || selectedSession.id;
  sessions.replaceChildren(...next.sessions.map(({ id, title }) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = title || id;
    button.setAttribute("aria-current", String(id === sessionId));
    button.addEventListener("click", () => {
      void selectSession(id, title).catch((error) => status(error.message));
    });
    item.append(button);
    return item;
  }));
  busy(active);
}

async function selectSession(id, title) {
  if (active) return;
  sessionId = id;
  element("session-title").textContent = title || "Nueva sesión";
  stream = undefined;
  list.replaceChildren();
  element("empty").hidden = false;
  element("session-tools").hidden = !id;
  element("checkpoint").replaceChildren();
  show(latestState);
  if (!id) return;
  const [events, checkpoints] = await Promise.all([window.scode.events(id), window.scode.checkpoints(id)]);
  if (sessionId !== id || active) return;
  for (const event of events) append(event);
  if (checkpoints.length) {
    const start = document.createElement("option");
    start.value = "0";
    start.textContent = "Antes de los cambios";
    element("checkpoint").append(start, ...checkpoints.map(({ sequence, path }) => {
      const option = document.createElement("option");
      option.value = String(sequence);
      option.textContent = "Después de " + path;
      return option;
    }));
    busy(active);
  }
}

window.scode.onEvent((event) => {
  if (event.type === "desktop.finished") {
    busy(false);
    element("resume-browser").hidden = true;
    status(event.code === 0 ? "Turno terminado." : event.code === 3
      ? "Objetivo pendiente. Consulta el resultado." : String(event.error || "Turno interrumpido."));
    void window.scode.state().then(async (next) => {
      show(next);
      const current = next.sessions.find(({ id }) => id === sessionId);
      if (current) await selectSession(current.id, current.title);
    }).catch((error) => status(error.message));
    return;
  }
  append(event);
});

element("workspace").addEventListener("click", () => {
  void window.scode.pickWorkspace().then((next) => {
    if (next.workspace !== latestState.workspace) void selectSession();
    show(next);
  }).catch((error) => status(error.message));
});
element("new-session").addEventListener("click", () => { void selectSession(); });
element("fork").addEventListener("click", () => {
  if (active || !sessionId) return;
  void window.scode.fork(sessionId).then(async (branch) => {
    show(await window.scode.state());
    await selectSession(branch.id, branch.title);
  }).catch((error) => status(error.message));
});
element("restore").addEventListener("click", () => {
  if (active || !sessionId || !element("checkpoint").options.length) return;
  void window.scode.restore({ id: sessionId, after: Number(element("checkpoint").value) }).then((result) => {
    if (!result) return;
    const conflicts = Array.isArray(result.conflicts) ? result.conflicts : [];
    const paths = Array.isArray(result.restored) ? result.restored : [];
    status("Restaurados: " + paths.length + ". Conflictos: " + conflicts.length + ".");
    if (conflicts.length) append({ schemaVersion: 1, type: "session.notice", payload: { conflicts, restored: paths } });
  }).catch((error) => status(error.message));
});
element("attachments").addEventListener("click", () => {
  void window.scode.pickAttachments().then((paths) => {
    latestState.attachments = paths;
    showAttachments(paths);
  }).catch((error) => status(error.message));
});
element("cancel").addEventListener("click", () => {
  status("Cancelando…");
  void window.scode.cancel().catch((error) => status(error.message));
});
element("resume-browser").addEventListener("click", () => {
  void window.scode.resumeBrowser().then(() => { element("resume-browser").hidden = true; })
    .catch((error) => status(error.message));
});
profile.addEventListener("change", () => busy(active));
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const field = element("objective");
  const objective = field.value.trim();
  if (active || !objective || !profile.value) return;
  busy(true);
  status("Procesando…");
  const grants = new FormData(form).getAll("allow");
  const sendAttachments = element("send-attachments").checked;
  void window.scode.submit({ objective, sessionId, profile: profile.value, allow: grants, sendAttachments }).then(() => {
    field.value = "";
    latestState.attachments = [];
    showAttachments([]);
    for (const item of form.querySelectorAll('input[name="allow"]')) item.checked = false;
  }).catch((error) => {
    busy(false);
    status(error.message);
  });
});

void window.scode.state().then(show).catch((error) => {
  busy(false);
  status(error.message);
});
