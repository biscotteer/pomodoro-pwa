'use strict';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const load = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const fmtMin = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${pad(m % 60)}`;

/* ---------- État ---------- */
const cfg = Object.assign({ work: 25, short: 5, long: 15, task: '', sound: true }, load('pomo.settings', {}));
const history = load('pomo.history', []);          // [{date:'2026-12-13', time:'09:10', task, min}]
const CYCLE = 4;                                    // longue pause toutes les 4 sessions
const NAMES = { work: 'Session de concentration', short: 'Pause courte', long: 'Pause longue' };
const T = { phase: 'work', left: cfg.work * 60, running: false, end: 0, done: 0 };
const dur = () => cfg[T.phase] * 60;

/* ---------- Son (doux, généré, sans fichier) ---------- */
let actx, wake;
function beep() {
  if (cfg.sound) try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    [523.25, 659.25, 783.99].forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * 0.28;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 1.2);
    });
  } catch {}
  if (navigator.vibrate) navigator.vibrate(200);
}
async function lock(on) {
  try {
    if (on && 'wakeLock' in navigator) wake = await navigator.wakeLock.request('screen');
    else if (wake) { await wake.release(); wake = null; }
  } catch {}
}

/* ---------- Minuteur ---------- */
function render() {
  const m = Math.floor(T.left / 60), s = T.left % 60;
  $('#time').textContent = `${pad(m)}:${pad(s)}`;
  $('#bar').style.strokeDashoffset = 804.2 * (1 - T.left / dur());
  $('#phase-label').textContent = NAMES[T.phase];
  $('#task-title').textContent = T.phase === 'work' ? (cfg.task || 'Tâche du moment') : 'Prends le temps de souffler';
  $('#phase-sub').textContent = `${T.phase === 'work' ? 'Travail' : 'Pause'} · ${cfg[T.phase]} min`;
  $('#cycle-info').textContent = `Session ${(T.phase === 'work' ? T.done % CYCLE : (T.done - 1) % CYCLE) + 1} sur ${CYCLE}`;
  $('#dots').innerHTML = Array.from({ length: CYCLE }, (_, i) =>
    `<i class="${i < T.done % CYCLE || (T.done && T.done % CYCLE === 0 && T.phase !== 'work') ? 'on' : ''}"></i>`).join('');
  $('#btn-toggle').textContent = T.running ? 'Pause' : (T.left < dur() ? 'Reprendre' : 'Démarrer');
  document.title = T.running ? `${pad(m)}:${pad(s)} · Pomodoro` : 'Pomodoro';
}
function toggle() {
  if (T.running) { T.left = Math.max(0, Math.round((T.end - Date.now()) / 1000)); T.running = false; lock(false); }
  else { T.end = Date.now() + T.left * 1000; T.running = true; lock(true);
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch {} }
  render();
}
function reset() { T.running = false; T.left = dur(); lock(false); render(); }
function finish() {
  T.running = false; lock(false); beep();
  if (T.phase === 'work') {
    const d = new Date();
    history.push({ date: dayKey(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}`, task: cfg.task || 'Sans titre', min: cfg.work });
    save('pomo.history', history);
    T.done++; T.phase = T.done % CYCLE === 0 ? 'long' : 'short';
    drawCal();
  } else T.phase = 'work';
  T.left = dur(); render();
}
setInterval(() => {
  if (!T.running) return;
  T.left = Math.max(0, Math.ceil((T.end - Date.now()) / 1000));
  T.left === 0 ? finish() : render();
}, 250);
document.addEventListener('visibilitychange', () => { if (!document.hidden && T.running) { T.left = Math.max(0, Math.ceil((T.end - Date.now()) / 1000)); T.left ? lock(true) : finish(); render(); } });
$('#btn-toggle').onclick = toggle;
$('#btn-reset').onclick = reset;

/* ---------- Calendrier ---------- */
let view = new Date(); view.setDate(1);
let sel = dayKey(new Date());
function drawCal() {
  const y = view.getFullYear(), mo = view.getMonth();
  $('#month-title').textContent = view.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const totals = {}; history.forEach(h => totals[h.date] = (totals[h.date] || 0) + h.min);
  const lead = (new Date(y, mo, 1).getDay() + 6) % 7, days = new Date(y, mo + 1, 0).getDate(), today = dayKey(new Date());
  let h = 'LMMJVSD'.split('').map(c => `<span class="wd">${c}</span>`).join('') + '<span></span>'.repeat(lead);
  for (let d = 1; d <= days; d++) {
    const k = `${y}-${pad(mo + 1)}-${pad(d)}`, t = totals[k] || 0;
    h += `<button type="button" class="day ${t ? (t >= 75 ? 'l2' : 'l1') : ''} ${k === today ? 'today' : ''} ${k === sel ? 'sel' : ''}" data-k="${k}" aria-label="${d} ${$('#month-title').textContent}${t ? ', ' + fmtMin(t) : ''}">${d}</button>`;
  }
  $('#grid').innerHTML = h;
  const [sy, sm, sd] = sel.split('-').map(Number), list = history.filter(x => x.date === sel).sort((a, b) => a.time.localeCompare(b.time));
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  $('#detail').innerHTML = `<div class="top"><h3>${new Date(sy, sm - 1, sd).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</h3><span class="tot">${list.length ? fmtMin(totals[sel]) : ''}</span></div>` +
    (list.length ? list.map(x => `<div class="s"><span>${esc(x.task)}</span><span>${x.time} · ${x.min} min</span></div>`).join('') : '<p class="empty">Aucune session ce jour-là.</p>');
}
$('#grid').onclick = e => { const b = e.target.closest('.day'); if (b) { sel = b.dataset.k; drawCal(); } };
$('#prev').onclick = () => { view.setMonth(view.getMonth() - 1); drawCal(); };
$('#next').onclick = () => { view.setMonth(view.getMonth() + 1); drawCal(); };

/* ---------- Réglages ---------- */
const ROWS = [['work', 'Travail'], ['short', 'Pause courte'], ['long', 'Pause longue']];
function drawRows() {
  $('#rows').innerHTML = ROWS.map(([k, l]) => `<div class="row"><span>${l}</span><span class="step"><button type="button" data-k="${k}" data-d="-1" aria-label="${l} : moins">−</button><b>${cfg[k]} min</b><button type="button" data-k="${k}" data-d="1" aria-label="${l} : plus">+</button></span></div>`).join('');
}
$('#rows').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  cfg[b.dataset.k] = Math.min(120, Math.max(1, cfg[b.dataset.k] + +b.dataset.d));
  save('pomo.settings', cfg); drawRows();
  if (!T.running && (T.phase === b.dataset.k)) T.left = dur();
  render();
};
$('#task').value = cfg.task; $('#sound').checked = cfg.sound;
$('#task').oninput = e => { cfg.task = e.target.value.trim(); save('pomo.settings', cfg); render(); };
$('#sound').onchange = e => { cfg.sound = e.target.checked; save('pomo.settings', cfg); };
$('#test-sound').onclick = beep;

/* ---------- Navigation ---------- */
let last = 'view-timer';
function show(id) {
  if (id !== 'settings') last = id;
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === id));
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('active', b.dataset.view === id));
  if (id === 'settings') $('#task').focus({ preventScroll: true });
}
$('#nav').onclick = e => { const b = e.target.closest('button'); if (b) show(b.dataset.view === 'settings' && $('#settings').classList.contains('active') ? last : b.dataset.view); };
$('#close-settings').onclick = () => show(last);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#settings').classList.contains('active')) show(last); });

/* ---------- Démarrage ---------- */
drawRows(); drawCal(); render();
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('service-worker.js').catch(() => {}));
