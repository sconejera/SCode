export const webPage = '<!doctype html>\n' + String.raw`
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SCode — Sesiones</title>
<style>
:root{color-scheme:dark;--surface:#181d26;--border:#343c4b;--text:#eef1f6;--muted:#abb5c7;--accent:#a3e5c4;--bg:#11151c;font-family:system-ui,sans-serif}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text)}main{max-width:1040px;margin:auto;padding:2rem 1.1rem}
header{border-bottom:1px solid var(--border);padding-bottom:1rem;margin-bottom:1.5rem;display:flex;justify-content:space-between;align-items:center;gap:1rem}
h1,h2{margin:.1rem 0 .7rem}h1{font-size:1.5rem}h2{font-size:1.05rem}p{color:var(--muted)}
section{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:1.15rem;margin-bottom:1rem}
label{display:block;margin:.5rem 0;color:var(--muted)}input,select,textarea,button{font:inherit}
input,select,textarea{width:100%;background:var(--bg);border:1px solid var(--border);color:var(--text);border-radius:6px;padding:.65rem}
textarea{min-height:105px;resize:vertical}button{border:1px solid var(--border);border-radius:6px;background:var(--surface);color:var(--text);padding:.56rem .9rem;cursor:pointer}
button.primary{background:var(--accent);color:#0e2820;border-color:var(--accent);font-weight:650}
button:disabled{opacity:.5;cursor:default}:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.row{display:flex;gap:.6rem;flex-wrap:wrap;align-items:center;margin-top:.7rem}.grid{display:grid;grid-template-columns:minmax(15rem,1fr) minmax(19rem,1.6fr);gap:1rem}
pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:24rem;overflow:auto;background:var(--bg);padding:.8rem;border-radius:6px}
#status{margin:.25rem 0;color:var(--muted)}.permission{border-top:1px solid var(--border);padding:.55rem 0}.permission p{margin:.3rem 0}
[hidden]{display:none!important}@media(max-width:730px){.grid{grid-template-columns:1fr}}
</style></head><body><main><header><h1>SCode</h1><span id="status" role="status">Acceso requerido</span></header>
<section id="auth"><h2>Conectar al workspace</h2><form id="login"><label for="token">Token de acceso</label><input type="password" id="token" autocomplete="off" required><div class="row"><button class="primary">Conectar</button></div></form></section>
<div id="app" hidden><div class="grid"><div>
<section><h2>Objetivo</h2><form id="start"><label for="objective">Qué debe lograr SCode</label><textarea id="objective" maxlength="64000"></textarea>
<label for="session">Sesión</label><select id="session"><option value="">Nueva sesión</option></select>
<div class="row"><button class="primary">Ejecutar</button><button type="button" id="reload">Actualizar sesiones</button></div></form></section>
<section><h2>Ejecuciones</h2><label for="jobs">Seguimiento</label><select id="jobs"></select><div class="row"><button id="cancel">Cancelar</button><button id="open">Leer sesión</button></div></section></div>
<div><section id="permissions" hidden><h2>Permisos pendientes</h2><div id="pending"></div></section>
<section><h2>Actividad</h2><pre id="log" tabindex="0" aria-label="Registro de ejecución"></pre></section></div></div></div>
<script src="/ui.js" defer></script></main></body></html>
`;

export const webScript = String.raw`
const el = id => document.getElementById(id);
let token = "", job = "", cursor = 0, busy = false;
const decisions = new Set();
const log = el("log");
function status(text) { el("status").textContent = text; }
async function api(path, method = "GET", body) {
  const result = await fetch("/v1/" + path, { method, headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
  const data = await result.json();
  if (!result.ok) throw new Error(data.error || "Error " + result.status);
  return data;
}
function append(value) {
  const text = log.textContent + value + "\n";
  log.textContent = text.slice(-48000);
  log.scrollTop = log.scrollHeight;
}
function options(select, rows, label) {
  const old = select.value;
  select.replaceChildren(...rows.map(row => new Option(label(row), row.id)));
  if (rows.some(row => row.id === old)) select.value = old;
}
async function refresh() {
  const [sessions, jobs] = await Promise.all([api("sessions"), api("jobs")]);
  options(el("session"), [{id:"",title:"Nueva sesión"},...sessions], row => row.title);
  options(el("jobs"), [{id:"",status:"Selecciona ejecución"},...jobs], row => row.id ? row.status + " · " + row.id.slice(0,8) : row.status);
  if (job) el("jobs").value = job;
}
function track(id) {
  job = id; cursor = 0; decisions.clear();
  el("pending").replaceChildren(); el("permissions").hidden = true; log.textContent = "";
}
function approval(frame, jobId) {
  if (decisions.has(frame.question)) return; decisions.add(frame.question);
  const row = document.createElement("div"); row.className = "permission";
  const label = document.createElement("p"); label.textContent = frame.tool + " · " + JSON.stringify(frame.args); row.append(label);
  for (const allow of [true,false]) {
    const button = document.createElement("button"); button.textContent = allow ? "Permitir" : "Denegar";
    button.addEventListener("click", async () => {
      try { await api("jobs/" + jobId + "/permission", "POST", {question:frame.question,allow}); row.remove();
        el("permissions").hidden = !el("pending").childElementCount; }
      catch (error) { status(error.message); }
    });
    row.append(button);
  }
  el("pending").append(row); el("permissions").hidden = false;
}
async function poll() {
  if (!job || busy) return;
  const selected = job;
  busy = true;
  try {
    const data = await api("jobs/" + selected + "?after=" + cursor);
    if (selected !== job) return;
    if (data.truncated) append("Parte del registro en vivo expiró. Consulta la sesión durable.");
    for (const frame of data.events) {
      if (frame.type === "approval.requested") approval(frame.data, selected);
      else if (frame.type === "model.finished") append(frame.data.payload?.text || "");
      else if (frame.type === "turn.finished") append(frame.data.payload?.status + " · " + frame.data.payload?.summary);
      else append(frame.type + " " + JSON.stringify(frame.data.payload || frame.data).slice(0,900));
    }
    cursor = data.cursor;
    el("cancel").disabled = data.status !== "running";
    if (data.status === "finished") { el("permissions").hidden = true; status("Ejecución finalizada"); }
  } catch (error) { status(error.message); }
  finally { busy = false; }
}
el("login").addEventListener("submit", async event => {
  event.preventDefault();
  token = el("token").value; el("token").value = "";
  try { await refresh(); el("auth").hidden = true; el("app").hidden = false; status("Conectado"); }
  catch (error) { token = ""; status(error.message); }
});
el("start").addEventListener("submit", async event => {
  event.preventDefault();
  const button = event.submitter; button.disabled = true;
  try {
    const next = await api("jobs", "POST", {objective:el("objective").value,resume:el("session").value || undefined});
    track(next.id); status("Ejecución activa"); await refresh(); await poll();
  } catch (error) { status(error.message); }
  finally { button.disabled = false; }
});
el("jobs").addEventListener("change", event => { track(event.target.value); void poll(); });
el("reload").addEventListener("click", async () => { try { await refresh(); } catch (error) { status(error.message); } });
el("cancel").addEventListener("click", async () => {
  try { if (job) await api("jobs/" + job + "/cancel", "POST", {}); } catch (error) { status(error.message); }
});
el("open").addEventListener("click", async () => {
  try {
    const id = el("session").value;
    if (!id) return;
    const history = await api("sessions/" + id);
    log.textContent = history.messages.map(row => row.value.role + " · " + (row.value.text || JSON.stringify(row.value.result))).join("\n\n");
  } catch (error) { status(error.message); }
});
setInterval(poll, 1200);
`;
