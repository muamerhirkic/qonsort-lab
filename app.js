{
const ARTIFACT_URL = 'https://claude.ai/artifact/5YjBQPWtT3WLnrSYqGGBGU';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rid = (n = 8) => { const a = 'abcdefghijkmnpqrstuvwxyz23456789'; let s = ''; for (const x of crypto.getRandomValues(new Uint8Array(n))) s += a[x % a.length]; return s; };
const clone = o => JSON.parse(JSON.stringify(o));
const fmt = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '-');
const sgn = v => (v > 0 ? '+' + v : String(v));
const timeout = (p, ms = 10000) => Promise.race([p, new Promise((_, r) => setTimeout(() => r({ code: 'timeout' }), ms))]);
const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
const FC = ['#8fcff2', '#f3a865', '#a6e3bf', '#d9b8ff', '#ffd978', '#ff9fbd', '#7fdcdc'];
const app = $('#app');

/* ---------- language ---------- */
let LANG = ls.get('qonsort-lang') || ((navigator.language || '').match(/^(bs|hr|sr|sh|cnr)/i) ? 'bs' : 'en');
const tr = (bs, en) => (LANG === 'en' ? en : bs);
const dt = t => (t ? new Date(t).toLocaleString(LANG === 'en' ? 'en-GB' : 'bs-BA', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
function setLang(l, remember = true) { LANG = l; if (remember) ls.set('qonsort-lang', l); document.documentElement.lang = l === 'en' ? 'en' : 'bs'; paintChrome(); }
function paintChrome() {
  $$('#lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === LANG));
  $('#tagline').textContent = tr('Q metodologija', 'Q methodology');
  const m = $('#mode'); m.className = 'mode ' + (MODE === 'db' ? 'ok' : 'warn');
  m.title = MODE === 'db' ? tr('Podaci se čuvaju u bazi ove stranice', 'Data is stored in this page’s database') : tr('Lokalni pregled, podaci se ne čuvaju', 'Local preview, nothing is saved');
  if (typeof paintAccount === 'function') paintAccount();
  if (typeof paintNav === 'function') paintNav();
  if (MODE === 'api') { m.hidden = true; } else m.textContent = MODE === 'db' ? tr('Povezano', 'Connected') : tr('Lokalni pregled', 'Local preview');
}
$('#lang').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.dataset.l === LANG) return; setLang(b.dataset.l); rerender(); });

const API = window.QONSORT_API || null;
let DB = null, USER = null, DL = null, MY_ID = 'local', IS_OWNER = true, MODE = API ? 'api' : 'local', ME = null;
const mem = { projects: {}, responses: {} };
async function api(a, body, q = '') {
  const r = await fetch(`${API}?a=${a}${q}`, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json', 'X-Qonsort': '1' } : { 'X-Qonsort': '1' }, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  let j = {}; try { j = await r.json(); } catch (e) {}
  if (!r.ok || j.error) throw { code: j.error || 'http' + r.status, message: j.message || '' };
  return j;
}
const partToken = pid => { let t = ls.get('qonsort-tok-' + pid); if (!t) { t = rid(24); ls.set('qonsort-tok-' + pid, t); } return t; };
const splitResp = rows => ({ done: rows.filter(r => r.submittedAt).sort((a, b) => a.submittedAt - b.submittedAt), started: rows.filter(r => !r.submittedAt) });
/* one interface, three back ends: own server (API), Claude artifact database (DB), in-memory preview */
const store = {
  async listProjects() {
    if (API) return (await api('projects')).projects;
    const ps = DB ? (await timeout(DB.collection('projects').get())).docs.map(d => ({ ...d.data(), id: d.id })) : Object.values(mem.projects).map(clone);
    const all = await this.allResponses();
    for (const p of ps) { const rows = all.filter(d => d.projects[p.id]).map(d => d.projects[p.id]); p.counts = { done: rows.filter(r => r.submittedAt).length, started: rows.filter(r => !r.submittedAt).length }; }
    return ps;
  },
  async getProject(id) {
    if (API) return (await api('project', null, '&id=' + encodeURIComponent(id))).project;
    if (DB) { const s = await timeout(DB.doc('projects/' + id).get()); return s.exists ? { ...s.data(), id } : null; }
    return mem.projects[id] ? clone(mem.projects[id]) : null;
  },
  async saveProject(p) {
    if (API) { const j = await api('project_save', { project: p }); p.updatedAt = j.updatedAt; return; }
    const { id, ...data } = clone(p); data.updatedAt = Date.now(); delete data.counts;
    if (DB) await DB.doc('projects/' + id).set(data); else mem.projects[id] = { ...data, id };
    p.updatedAt = data.updatedAt;
  },
  async deleteProject(id) { if (API) return api('project_delete', { id }); if (DB) await DB.doc('projects/' + id).delete(); else delete mem.projects[id]; },
  async allResponses() {
    if (DB) { const s = await timeout(DB.collection('responses').get()); return s.docs.map(d => ({ uid: d.id, projects: d.data().projects || {} })); }
    return Object.entries(mem.responses).map(([uid, projects]) => ({ uid, projects: clone(projects) }));
  },
  async listResponses(pid) {
    if (API) { const j = await api('responses', null, '&pid=' + encodeURIComponent(pid)); return splitResp(j.responses); }
    const all = await this.allResponses();
    return splitResp(all.filter(d => d.projects[pid]).map(d => ({ ...d.projects[pid], uid: d.uid })));
  },
  async deleteResponse(uid, pid) {
    if (API) return api('response_delete', { id: uid, pid });
    if (DB) { await DB.doc('responses/' + uid).update({ projects: { [pid]: null } }); }
    else if (mem.responses[uid]) delete mem.responses[uid][pid];
  },
  async importSorts(pid, rows) {
    if (API) return api('import', { pid, rows });
    for (const r of rows) { const uid = 'imp' + rid(12); if (DB) await DB.doc('responses/' + uid).set({ projects: { [pid]: r } }); else mem.responses[uid] = { [pid]: clone(r) }; }
  },
  /* participant side */
  async getPublicProject(pid) {
    if (API) { const j = await api('public', null, '&pid=' + encodeURIComponent(pid)); if (j.project) j.project.isOwner = !!j.isOwner; return j.project; }
    return this.getProject(pid);
  },
  async getMine(pid) {
    if (API) { const t = ls.get('qonsort-tok-' + pid); if (!t) return null; return (await api('mine', { pid, token: t })).response; }
    if (DB) { const s = await timeout(DB.doc('responses/' + MY_ID).get()); const r = s.exists ? (s.data().projects || {})[pid] : null; return r && r.submittedAt ? r : null; }
    const r = (mem.responses[MY_ID] || {})[pid]; return r && r.submittedAt ? r : null;
  },
  async writeMine(pid, r) {
    if (DB) { const ref = DB.doc('responses/' + MY_ID), s = await timeout(ref.get()); if (s.exists) await ref.update({ projects: { [pid]: r } }); else await ref.set({ projects: { [pid]: r } }); }
    else (mem.responses[MY_ID] ||= {})[pid] = { ...((mem.responses[MY_ID] || {})[pid] || {}), ...clone(r) };
  },
  async progress(pid, step, startedAt, access) {
    if (API) return api('progress', { pid, token: partToken(pid), step, access: access || '' });
    return this.writeMine(pid, { step, startedAt, lastAt: Date.now(), test: IS_OWNER });
  },
  async submit(pid, r) {
    if (API) return api('submit', { pid, token: partToken(pid), response: r, access: S.sv?.access || '' });
    return this.writeMine(pid, r);
  }
};

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); }
function modal(html) { const m = $('#modal'); m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`; m.hidden = false; $('.sheet [autofocus]', m)?.focus(); }
function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); if (e.target.closest('[data-copytext]')) { const ta = $('#modal textarea'); navigator.clipboard?.writeText(ta.value).then(() => toast(tr('Kopirano', 'Copied')), () => { ta.select(); toast(tr('Označeno. Kopirajte s Ctrl+C', 'Selected. Copy with Ctrl+C')); }); } });

/* ---------- defaults ---------- */
const CONSENT = {
  bs: `Pozivamo vas da učestvujete u istraživanju o temi navedenoj iznad.

• Učešće je dobrovoljno. Možete odustati u bilo kom trenutku prije predaje odgovora, bez ikakvih posljedica.
• Zadatak traje oko 20-30 minuta: razvrstaćete izjave, poredati ih u piramidu i ukratko objasniti svoj izbor.
• Ne prikupljamo vaše ime niti e-mail. Odgovori se čuvaju pod nasumičnom šifrom i koriste se isključivo u istraživačke svrhe.
• Rezultati će biti objavljeni samo zbirno; pojedinačni komentari mogu biti citirani anonimno.
• Ako odustanete prije kraja, bilježi se samo da ste započeli i do kojeg koraka ste stigli, bez vaših odgovora.
• Podaci se čuvaju najduže {{M}} mjeseci od predaje, nakon čega se automatski brišu.

Kontakt istraživača: istrazivac@primjer.ba`,
  en: `You are invited to take part in a study on the topic described above.

• Participation is voluntary. You may stop at any time before submitting, without any consequences.
• The task takes about 20-30 minutes: you will sort statements, arrange them in a pyramid and briefly explain your choices.
• We do not collect your name or e-mail. Responses are stored under a random code and used for research purposes only.
• Results will be reported in aggregate; individual comments may be quoted anonymously.
• If you stop before the end, we only record that you started and which step you reached, never your answers.
• Data is kept for no longer than {{M}} months after submission and is then deleted automatically.

Researcher contact: researcher@example.org`
};
const consentTpl = (l, m) => CONSENT[l].replace('{{M}}', m);
const AGES = () => ['18-24', '25-34', '35-44', '45-54', '55-64', '65+', tr('Ne želim reći', 'Prefer not to say')];
const GENDERS = () => [tr('Žensko', 'Female'), tr('Muško', 'Male'), tr('Drugo', 'Other'), tr('Ne želim reći', 'Prefer not to say')];
const STD_Q = () => [
  { key: 'hard', text: tr('Da li vam je neka izjava bila posebno teška za smjestiti? Koja i zašto?', 'Was any statement especially hard to place? Which one, and why?') },
  { key: 'missing', text: tr('Da li nedostaje neka izjava koja je za vas važna? Kako bi glasila?', 'Is a statement that matters to you missing? How would it read?') },
  { key: 'overall', text: tr('Opišite s nekoliko rečenica svoj stav o ovoj temi.', 'Describe your view on this topic in a few sentences.') }
];
function suggestGrid(N, r) {
  const sig = (r + 1) / 2, w = []; for (let i = 0; i <= r; i++) w.push(Math.exp(-(i * i) / (2 * sig * sig)));
  const W = w[0] + 2 * w.slice(1).reduce((a, b) => a + b, 0), t = w.map(x => (N * x) / W), h = Array(r + 1).fill(1);
  let left = N - (2 * r + 1); if (left % 2) { h[0]++; left--; }
  while (left > 0) { let best = 0, bs = -1;
    for (let k = 0; k <= r; k++) { if (k > 0 && h[k] + 1 > h[k - 1]) continue; const sc = k === 0 ? (t[0] - h[0] - 1) : (t[k] - h[k] - 0.5); if (sc > bs) { bs = sc; best = k; } }
    h[best] += best === 0 ? 2 : 1; left -= 2; }
  return [...h.slice(1).reverse(), ...h];
}
/* participant codes */
const CODE_CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
const needCode = p => p.access === 'codes';
function makeCodes(n, have) { const set = new Set(have), out = []; const a = new Uint32Array(6);
  while (out.length < n) { crypto.getRandomValues(a); const c = Array.from(a, x => CODE_CH[x % CODE_CH.length]).join(''); if (!set.has(c)) { set.add(c); out.push(c); } } return out; }
const codeLink = (p, c) => surveyUrl(p.id) + '/' + c;
function newProject() {
  return { id: rid(10), title: tr('Novi Q projekat', 'New Q study'), intro: '', consent: consentTpl(LANG, 24), instruction: tr('Razvrstajte izjave prema tome koliko se s njima slažete.', 'Sort the statements by how much you agree with them.'),
    leftLabel: tr('Najmanje se slažem', 'Most disagree'), rightLabel: tr('Najviše se slažem', 'Most agree'), lang: LANG, minAge: 18, retentionMonths: 24, includedTests: [], analyses: [], statements: [], range: 4, grid: [1, 2, 3, 4, 5, 4, 3, 2, 1],
    q: { ext: 1, hard: true, missing: true, overall: true, age: false, gender: false }, custom: [], open: false, excluded: [], createdAt: Date.now(), updatedAt: Date.now() };
}
const SAMPLE = {
  bs: ['Rad od kuće mi omogućava bolju koncentraciju.', 'Nedostaje mi svakodnevni kontakt s kolegama.', 'Kod kuće teže odvajam posao od privatnog života.', 'Uštedim mnogo vremena jer ne putujem na posao.', 'Rukovodioci manje vjeruju onima koji rade od kuće.', 'Online sastanci su iscrpljujući.', 'Fleksibilno radno vrijeme mi je važnije od veće plate.', 'Kancelarija je mjesto gdje nastaju najbolje ideje.', 'Kod kuće nemam odgovarajuće uslove za rad.', 'Rad od kuće je dobar za okoliš.', 'Mlađi zaposleni najviše gube kad nema kancelarije.', 'Lakše usklađujem posao i brigu o porodici.', 'Osjećam se usamljeno kad dugo radim od kuće.', 'Produktivnost treba mjeriti rezultatima, a ne prisustvom.', 'Hibridni model je najbolji kompromis.', 'Kod kuće radim više sati nego u kancelariji.', 'Napredovanje u karijeri je teže bez fizičkog prisustva.', 'Digitalni alati su dovoljni za dobru saradnju.', 'Poslodavac bi trebao pokriti troškove rada od kuće.', 'Timska kultura slabi kad svi rade odvojeno.', 'Rad od kuće mi smanjuje stres.', 'Ne volim kad kamera stalno mora biti uključena.', 'Novi zaposleni se teško uklapaju na daljinu.', 'Svako bi trebao sam birati gdje radi.', 'Kancelarijski rad pruža jasniju strukturu dana.'],
  en: ['Working from home helps me concentrate better.', 'I miss daily contact with colleagues.', 'At home it is harder to separate work from private life.', 'I save a lot of time by not commuting.', 'Managers trust remote workers less.', 'Online meetings are exhausting.', 'Flexible hours matter more to me than a higher salary.', 'The office is where the best ideas are born.', 'I do not have proper working conditions at home.', 'Remote work is good for the environment.', 'Younger employees lose the most without an office.', 'It is easier to balance work and family care.', 'I feel lonely when I work from home for long.', 'Productivity should be measured by results, not presence.', 'A hybrid model is the best compromise.', 'At home I work more hours than in the office.', 'Career progress is harder without being physically present.', 'Digital tools are enough for good collaboration.', 'Employers should cover the costs of working from home.', 'Team culture weakens when everyone works apart.', 'Working from home reduces my stress.', 'I dislike having to keep my camera on all the time.', 'New employees struggle to fit in remotely.', 'Everyone should choose where they work.', 'Office work gives the day a clearer structure.']
};
function sampleProject() {
  const p = newProject();
  Object.assign(p, { title: tr('Iskustva rada od kuće', 'Experiences of remote work'),
    intro: tr('Istražujemo kako zaposleni doživljavaju rad od kuće i hibridni rad. Zanima nas vaše lično gledište. Nema tačnih ni pogrešnih odgovora.', 'We are exploring how employees experience remote and hybrid work. We are interested in your personal view. There are no right or wrong answers.'),
    instruction: tr('Koliko se svaka izjava poklapa s vašim iskustvom rada od kuće?', 'How well does each statement match your experience of working from home?'),
    statements: SAMPLE[LANG].map((t, i) => ({ id: 's' + (i + 1), text: t })),
    q: { ext: 1, hard: true, missing: true, overall: true, age: true, gender: false },
    custom: [{ id: 'c1', text: tr('Koliko dana sedmično obično radite od kuće?', 'How many days a week do you usually work from home?'), type: 'choice', options: '0, 1-2, 3-4, 5', req: true }], open: true });
  return p;
}
const vals = p => Array.from({ length: 2 * p.range + 1 }, (_, i) => i - p.range);
const gridDesc = p => { const out = [], v = vals(p); for (let c = v.length - 1; c >= 0; c--) for (let i = 0; i < p.grid[c]; i++) out.push(v[c]); return out; };
const gridSum = p => p.grid.reduce((a, b) => a + (+b || 0), 0);
const surveyUrl = id => (window.QONSORT_API ? location.origin + location.pathname + '#s-' + id : ARTIFACT_URL ? ARTIFACT_URL + '#s-' + id : '#s-' + id);
const sCode = (s, i) => 'S' + String(i + 1).padStart(2, '0');
const isFree = p => p && p.dist === 'free';
function projectProblems(p) {
  const out = [];
  if (p.statements.length < 9) out.push(tr('Dodajte barem 9 izjava.', 'Add at least 9 statements.'));
  if (gridSum(p) !== p.statements.length) out.push(tr(`Piramida ima ${gridSum(p)} polja, a izjava je ${p.statements.length}. Broj mora biti isti.`, `The pyramid has ${gridSum(p)} slots for ${p.statements.length} statements. They must match.`));
  if (p.grid.some(x => !(+x >= 1))) out.push(tr('Svaka kolona piramide treba imati barem jedno polje.', 'Every pyramid column needs at least one slot.'));
  if (p.access === 'codes' && Array.isArray(p.codes) && !p.codes.length) out.push(tr('Napravite šifre za učesnike ili odaberite „Svako s linkom“.', 'Create participant codes or choose “Anyone with the link”.'));
  return out;
}
function tint(v, r) { if (v === 0) return 'var(--neu-t)'; const pct = Math.round(22 + (Math.abs(v) / r) * 60); return `color-mix(in srgb, var(${v > 0 ? '--pos' : '--neg'}) ${pct}%, var(--surface))`; }
const tintInk = (v, r) => (Math.abs(v) / r > 0.55 ? 'var(--on-acc)' : 'var(--ink)');

/* ---------- state & routing ---------- */
const S = { projects: [], counts: {}, p: null, responses: [], tab: 'setup', an: { method: 'pca', k: 3, rot: 'varimax', sim: false, flags: null, fx: 0, fy: 1, arr: 0, bipolar: 'merge', manual: [] }, imgLight: true, res: null, sv: null, confirmDel: false, confirmResp: null, sep: ';', view: '' };
let observers = [];
function loading() { app.innerHTML = `<div class="wrap band"><p class="muted">${tr('Učitavanje…', 'Loading…')}</p></div>`; }
function msgView(title, body, extra = '') { S.view = 'msg'; app.innerHTML = `<div class="wrap band narrow"><h1>${esc(title)}</h1><p class="lead">${body}</p>${extra}</div>`; }
function errView() { msgView(tr('Podaci trenutno nisu dostupni', 'Data is not available right now'), tr('Veza s bazom nije uspostavljena. Provjerite internet vezu i pokušajte ponovo za nekoliko trenutaka.', 'Could not reach the database. Check your connection and try again in a moment.'), `<button class="btn" data-act="reload">${tr('Pokušaj ponovo', 'Try again')}</button>`); }
function killCharts() { observers.forEach(o => o.disconnect()); observers = []; }
async function route() {
  flushSave(); killCharts();
  if (pageFromPath() && location.hash.length > 1) history.replaceState(null, '', '/' + location.hash); // leave the static page URL once the app takes over
  const h = curRoute();
  window.scrollTo(0, 0); paintNav();
  if (h.startsWith('s-')) { const [pid, code] = h.slice(2).split('/'); return openSurvey(pid, code); }
  if (h.startsWith('legal-') && DOCS[h.slice(6)] && API) return legalView(h.slice(6));
  if (h === 'fields') return fieldsView();
  if (h === 'about-q') return aboutView();
  if (h === 'resources') return resourcesView();
  if (h === 'methods') return methodsView();
  if (API && !ME) { if (new URLSearchParams(location.search).get('reset')) return authView('reset'); const m = { signin: 'login', register: 'register', forgot: 'forgot' }[h]; return m ? authView(m) : openHome(); }
  if (['signin', 'register', 'forgot'].includes(h)) { location.hash = ''; return; }
  if (h === 'import') { S.p = null; return importView(null); }
  if (h.startsWith('import-')) { const pid = h.slice(7); if (!S.p || S.p.id !== pid) { try { S.p = await store.getProject(pid); } catch (e) { S.p = null; } if (!S.p) { location.hash = ''; return; } normalizeProject(S.p); } return importView(pid); }
  if (h === 'account' && API) return accountView();
  if (!IS_OWNER) return msgView(tr('Radni prostor istraživača', 'Researcher workspace'), tr('Ovu stranicu uređuje autor istraživanja. Ako ste učesnik, otvorite link koji ste dobili od istraživača.', 'This page is managed by the study’s author. If you are a participant, open the link you received from the researcher.'));
  if (h.startsWith('p-')) return openProject(h.slice(2));
  return openHome();
}
function rerender() {
  killCharts();
  if (S.view === 'survey' && S.sv) return renderSurvey();
  if (S.view === 'project' && S.p) return renderProject();
  route();
}
window.addEventListener('hashchange', route);

/* ---------- import of sorts collected outside Qonsort Lab (xlsx / csv) ---------- */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const [name, data] of files) {
    const nb = enc.encode(name), d = typeof data === 'string' ? enc.encode(data) : data, crc = crc32(d);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(h.buffer), nb, d);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), nb); off += 30 + nb.length + d.length;
  }
  const cl = cen.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cl, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const xesc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
const colName = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
function xlsxWrite(sheets) {
  const sheetXml = sh => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${sh.freeze ? `<sheetViews><sheetView workbookViewId="0"><pane xSplit="${sh.freeze[0]}" ySplit="${sh.freeze[1]}" topLeftCell="${colName(sh.freeze[0])}${sh.freeze[1] + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>` : ''}${sh.cols ? `<cols>${sh.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${sh.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => v === '' || v == null ? '' : typeof v === 'number' ? `<c r="${colName(ci)}${ri + 1}"${ri === 0 && sh.bold ? ' s="1"' : ''}><v>${v}</v></c>` : `<c r="${colName(ci)}${ri + 1}" t="inlineStr"${ri === 0 && sh.bold ? ' s="1"' : ''}><is><t xml:space="preserve">${xesc(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const files = [['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xesc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)])];
  return zipStore(files);
}
async function unzip(buf) {
  const u = new Uint8Array(buf), dv = new DataView(buf), out = {};
  let e = u.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip');
  let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true), dec = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = dec.decode(u.subarray(p + 46, p + 46 + nl)); p += 46 + nl + el + cl;
    const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), data = u.subarray(start, start + csize);
    if (!/^(xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml))$/.test(name)) continue;
    if (method === 0) out[name] = dec.decode(data);
    else if (method === 8) out[name] = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }
  return out;
}
async function xlsxRead(buf) {
  const f = await unzip(buf), P = s => new DOMParser().parseFromString(s, 'application/xml');
  const tx = el => [...el.getElementsByTagNameNS('*', 't')].map(t => t.textContent).join('');
  const ss = f['xl/sharedStrings.xml'] ? [...P(f['xl/sharedStrings.xml']).getElementsByTagNameNS('*', 'si')].map(tx) : [];
  const rels = {}; if (f['xl/_rels/workbook.xml.rels']) for (const r of P(f['xl/_rels/workbook.xml.rels']).getElementsByTagNameNS('*', 'Relationship')) rels[r.getAttribute('Id')] = r.getAttribute('Target').replace(/^\/?(xl\/)?/, 'xl/');
  const sheets = [];
  for (const s of P(f['xl/workbook.xml']).getElementsByTagNameNS('*', 'sheet')) {
    const rid = s.getAttribute('r:id') || [...s.attributes].find(a => /:id$/.test(a.name))?.value, path = rels[rid], xml = f[path]; if (!xml) continue;
    const rows = [];
    for (const c of P(xml).getElementsByTagNameNS('*', 'c')) {
      const ref = c.getAttribute('r') || '', m = /^([A-Z]+)(\d+)$/.exec(ref); if (!m) continue;
      let col = 0; for (const ch of m[1]) col = col * 26 + ch.charCodeAt(0) - 64; col--; const row = +m[2] - 1;
      const t = c.getAttribute('t'), v = c.getElementsByTagNameNS('*', 'v')[0]?.textContent ?? '';
      const val = t === 's' ? ss[+v] ?? '' : t === 'inlineStr' ? tx(c) : v;
      (rows[row] ||= [])[col] = val;
    }
    sheets.push({ name: s.getAttribute('name') || '', rows: Array.from(rows, r => Array.from(r || [], x => x ?? '')) });
  }
  return sheets;
}
function csvRead(text) {
  text = text.replace(/^﻿/, ''); const first = text.split(/\r?\n/)[0] || '';
  const sep = ['\t', ';', ','].map(s => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch; }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return [{ name: 'csv', rows }];
}
const cellStr = v => String(v ?? '').trim();
const cellNum = v => { const s = cellStr(v).replace(/[−–]/g, '-').replace(/^\+/, '').replace(',', '.'); return s === '' ? null : /^-?\d+(\.0+)?$/.test(s) ? Math.round(+s) : NaN; };

/* reads the template layout: one row per statement, column A = number, column B = statement text, one column per participant */
function parseImport(sheets, proj) {
  const errors = [], warns = [];
  const pick = re => sheets.find(s => re.test(s.name.trim()));
  const main = pick(/^(sorts?|sortovi|q-?sorts?|data|podaci)$/i) || sheets.find(s => !/^(read ?me|uputstvo|upute|instructions|comments?|komentari)$/i.test(s.name.trim())) || sheets[0];
  if (!main) return { errors: [tr('Datoteka je prazna.', 'The file is empty.')] };
  const R = main.rows.filter(r => r && r.some(x => cellStr(x) !== ''));
  if (R.length < 3) return { errors: [tr('U tabeli nema dovoljno redova.', 'The table has too few rows.')] };
  const head = R[0], width = Math.max(...R.map(r => r.length));
  const hasText = /izjav|statement|tekst|text/i.test(cellStr(head[1])) || R.slice(1).some(r => cellStr(r[1]) !== '' && Number.isNaN(cellNum(r[1])));
  const c0 = hasText ? 2 : 1, body = R.slice(1);
  const statements = body.map((r, i) => ({ no: cellStr(r[0]) || String(i + 1), text: hasText ? cellStr(r[1]) : '' }));
  const parts = [];
  for (let c = c0; c < width; c++) {
    const vals = body.map(r => cellNum(r[c])), code = cellStr(head[c]) || `P${c - c0 + 1}`;
    if (vals.every(v => v === null)) continue;
    parts.push({ code, vals, col: colName(c) });
  }
  if (!parts.length) return { errors: [tr('Nisam pronašao kolone sa sortovima. Svaki učesnik treba imati svoju kolonu, počevši od kolone ', 'No sort columns found. Each participant needs a column, starting at column ') + colName(c0) + '.'] };
  const dup = parts.map(p => p.code).filter((c, i, a) => a.indexOf(c) !== i); if (dup.length) warns.push(tr('Ponovljene šifre učesnika: ', 'Repeated participant codes: ') + [...new Set(dup)].join(', '));
  for (const p of parts) {
    const miss = p.vals.map((v, i) => v === null ? statements[i].no : null).filter(Boolean), bad = p.vals.map((v, i) => Number.isNaN(v) ? statements[i].no : null).filter(Boolean);
    if (miss.length) p.err = tr('nedostaju vrijednosti (izjave ', 'missing values (statements ') + miss.slice(0, 6).join(', ') + (miss.length > 6 ? '…' : '') + ')';
    else if (bad.length) p.err = tr('vrijednosti nisu cijeli brojevi (izjave ', 'values are not whole numbers (statements ') + bad.slice(0, 6).join(', ') + ')';
  }
  const ok = parts.filter(p => !p.err), N = statements.length;
  let shift = 0, grid = null, range = 0, free = false;
  if (proj) {
    if (N !== proj.statements.length) return { errors: [tr(`Datoteka ima ${N} izjava, a ova studija ${proj.statements.length}.`, `The file has ${N} statements, but this study has ${proj.statements.length}.`)] };
    const want = gridDesc(proj).slice().sort((a, b) => a - b), key = want.join();
    const cand = [0, ...ok.map(p => { const s = p.vals.slice().sort((a, b) => a - b); return -(s[0] + s[N - 1]) / 2; })];
    if (isFree(proj)) { const all = ok.flatMap(p => p.vals), lo = Math.min(...all), hi = Math.max(...all), R = proj.range;
      shift = lo >= -R && hi <= R ? 0 : lo >= 1 && hi <= 2 * R + 1 ? -(R + 1) : lo >= 0 && hi <= 2 * R ? -R : 0;
      for (const p of ok) { const w = p.vals.map(v => v + shift); if (w.some(v => Math.abs(v) > R)) p.err = tr('vrijednosti su izvan raspona piramide', 'values are outside the grid range'); else if (new Set(w).size < 2) p.err = tr('sve izjave su u istoj koloni', 'all statements are in the same column'); } }
    else {
    shift = cand.find(sh => ok.some(p => p.vals.map(v => v + sh).sort((a, b) => a - b).join() === key)) ?? 0;
    for (const p of ok) if (p.vals.map(v => v + shift).sort((a, b) => a - b).join() !== key) p.err = tr('raspodjela ne odgovara piramidi studije', 'distribution does not match the study grid'); }
    grid = proj.grid.slice(); range = proj.range;
    const diff = proj.statements.map((s, i) => statements[i].text && statements[i].text.toLowerCase() !== s.text.trim().toLowerCase() ? statements[i].no : null).filter(Boolean);
    if (diff.length) warns.push(tr('Tekst nekih izjava se razlikuje od studije (redovi ', 'Some statement texts differ from the study (rows ') + diff.slice(0, 8).join(', ') + (diff.length > 8 ? '…' : '') + tr('). Uvoz koristi redoslijed izjava.', '). The import matches statements by their order.'));
  } else if (ok.length) {
    const keys = {}; for (const p of ok) { const k = p.vals.slice().sort((a, b) => a - b).join(); keys[k] = (keys[k] || 0) + 1; }
    const ref = Object.entries(keys).sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
    const top = Math.max(...Object.values(keys)), mixed = top * 2 <= ok.length && ok.length > 1;
    if (!mixed) { for (const p of ok) if (p.vals.slice().sort((a, b) => a - b).join() !== ref.join()) p.err = tr('raspodjela se razlikuje od većine sortova', 'distribution differs from most sorts'); }
    else { free = true; const all = ok.flatMap(p => p.vals); ref.length = 0; ref.push(Math.min(...all), Math.max(...all));
      for (const p of ok) if (new Set(p.vals).size < 2) p.err = tr('sve izjave su u istoj koloni', 'all statements are in the same column');
      warns.push(tr('Sortovi nemaju istu raspodjelu, pa će studija koristiti slobodnu raspodjelu. Za faktorske nizove predložena je kvazinormalna piramida koju možete promijeniti u Postavkama.', 'The sorts do not share one distribution, so the study will use free distribution. A quasi-normal grid is suggested for the factor arrays; you can change it in Setup.')); }
    const lo = ref[0], hi = ref[ref.length - 1], cols = hi - lo + 1;
    if (cols % 2 === 0) errors.push(tr(`Skala ide od ${lo} do ${hi}, što je paran broj kolona. Q piramida treba neparan broj kolona sa sredinom.`, `The scale runs from ${lo} to ${hi}, an even number of columns. A Q grid needs an odd number of columns with a middle.`));
    else { shift = -(lo + hi) / 2; range = (cols - 1) / 2; grid = free ? suggestGrid(N, range) : Array.from({ length: cols }, (_, i) => ref.filter(v => v === lo + i).length);
      if (grid.some(g => g < 1)) errors.push(tr('Neka vrijednost na skali nije korištena ni za jednu izjavu, pa piramida nema sve kolone.', 'Some value on the scale is never used, so the grid is missing a column.'));
      if (range > 6) errors.push(tr('Skala je šira od −6 do +6.', 'The scale is wider than −6 to +6.')); }
    if (N < 9) errors.push(tr('Potrebno je barem 9 izjava.', 'At least 9 statements are needed.'));
    const blank = statements.filter(s => !s.text).length; if (hasText && blank) warns.push(tr(`${blank} izjava nema tekst.`, `${blank} statements have no text.`));
  }
  const com = pick(/^(comments?|komentari)$/i), comments = {};
  if (com) { const CR = com.rows.filter(r => r && r.some(x => cellStr(x) !== '')), ch = CR[0] || [], cc0 = /izjav|statement|tekst|text/i.test(cellStr(ch[1])) ? 2 : 1;
    for (let c = cc0; c < (ch.length || 0); c++) { const code = cellStr(ch[c]); if (!code) continue; const m = {}; CR.slice(1).forEach((r, i) => { const t = cellStr(r[c]); if (t && i < N) m[i] = t.slice(0, 2000); }); if (Object.keys(m).length) comments[code] = m; } }
  const valid = parts.filter(p => !p.err);
  if (!valid.length && !errors.length) errors.push(tr('Nijedan sort nije ispravan.', 'None of the sorts is valid.'));
  return { errors, warns, statements, parts, valid, shift, grid, range, comments, N, free };
}
function templateRows(proj, withExample) {
  const st = proj ? proj.statements.map(s => s.text) : Array.from({ length: 25 }, (_, i) => tr(`Izjava ${i + 1}`, `Statement ${i + 1}`));
  const codes = ['P01', 'P02', 'P03'];
  let ex = [];
  if (withExample && !proj) { const vals = [-4, -3, -3, -2, -2, -2, -1, -1, -1, -1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 3, 3, 4]; ex = [vals, vals.slice().reverse(), vals.map((_, i) => vals[(i * 7) % 25])]; }
  return [[tr('Br.', 'No'), tr('Izjava', 'Statement'), ...codes], ...st.map((t, i) => [i + 1, t, ...codes.map((_, c) => ex[c] ? ex[c][i] : '')])];
}
function readmeRows(proj) {
  const g = proj ? gridDesc(proj).slice().sort((a, b) => a - b) : null, dist = proj ? proj.grid.map((n, i) => `${sgn(i - proj.range)}: ${n}`).join('   ') : '-4: 1   -3: 2   -2: 3   -1: 4   0: 5   +1: 4   +2: 3   +3: 2   +4: 1';
  return [[tr('Kako popuniti', 'How to fill in')], [''],
    [tr('1. List „Sorts“: jedan red po izjavi, jedna kolona po učesniku.', '1. Sheet "Sorts": one row per statement, one column per participant.')],
    [tr('2. U prvi red upišite šifru učesnika (npr. P01). Ne upisujte imena.', '2. Put a participant code in the first row (e.g. P01). Do not use names.')],
    [tr('3. U ćelije upišite vrijednost iz piramide koju je učesnik dao izjavi (npr. -4 do +4).', '3. In each cell, enter the grid value the participant gave the statement (e.g. -4 to +4).')],
    [tr('4. Svaki sort mora imati istu raspodjelu kao piramida (osim ako studija koristi slobodnu raspodjelu). Može i skala 1 do 9, pretvara se automatski.', '4. Every sort must follow the same distribution as the grid (unless the study uses free distribution). A 1 to 9 scale also works and is converted automatically.')],
    [tr('5. Neobavezno: list „Comments“ ima isti raspored, s komentarima umjesto brojeva.', '5. Optional: sheet "Comments" has the same layout, with comments instead of numbers.')],
    [tr('6. Dodajte kolona koliko imate učesnika. Primjer P01 do P03 obrišite ili prepišite.', '6. Add as many columns as you have participants. Overwrite or delete the examples P01 to P03.')],
    [''], [tr('Raspodjela (vrijednost: broj izjava)', 'Distribution (value: number of statements)')], [dist], [''],
    [tr('Ova datoteka je iz Qonsort Laba (qonsortlab.com).', 'This file comes from Qonsort Lab (qonsortlab.com).')]];
}
async function downloadTemplate(kind) {
  const proj = S.imp?.pid ? S.p : null, base = proj ? 'qonsort_' + (proj.title || 'study').toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 30) + '_import' : tr('qonsort_predlozak_uvoz', 'qonsort_import_template');
  const rows = templateRows(proj, true);
  if (kind === 'csv') return saveFile(base + '.csv', csv(rows));
  const w = [8, 60, ...rows[0].slice(2).map(() => 10)];
  const blob = xlsxWrite([{ name: 'Sorts', rows, cols: w, bold: true, freeze: [2, 1] }, { name: 'Comments', rows: [rows[0], ...rows.slice(1).map(r => [r[0], r[1]])], cols: w, bold: true, freeze: [2, 1] }, { name: tr('Uputstvo', 'Read me'), rows: readmeRows(proj), cols: [110], bold: true }]);
  return saveFile(base + '.xlsx', blob);
}

function importView(pid) {
  S.view = 'import';
  const proj = pid ? S.p : null;
  S.imp = S.imp && S.imp.pid === (pid || null) ? S.imp : { pid: pid || null, res: null, file: '', ok: false };
  const step = (n, t, body) => `<li class="istep"><span class="sn">${n}</span><div><b>${t}</b>${body}</div></li>`;
  app.innerHTML = `<section class="band"><div class="wrap narrow">
    ${proj ? `<a href="#p-${proj.id}" class="back">← ${esc(proj.title)}</a>` : `<a href="#" class="back">← ${tr('Početna', 'Home')}</a>`}
    <h1>${proj ? tr('Uvoz sortova u ovu studiju', 'Import sorts into this study') : tr('Uvoz podataka prikupljenih izvan Qonsort Laba', 'Import data collected outside Qonsort Lab')}</h1>
    <p class="lead">${proj ? tr('Dodajte sortove prikupljene na papiru ili u drugom programu. Analiziraju se zajedno s online odgovorima.', 'Add sorts collected on paper or in another program. They are analysed together with the online responses.') : tr('Sortove ste prikupili na papiru ili u drugom programu? Unesite ih u Excel predložak i odmah radite analizu.', 'Collected your sorts on paper or in another program? Put them into the Excel template and go straight to the analysis.')}</p>
    <ol class="isteps">
      ${step(1, tr('Preuzmite predložak', 'Download the template'), `<p class="muted">${proj ? tr('Predložak već sadrži izjave ove studije.', 'The template already contains this study’s statements.') : tr('Jedan red po izjavi, jedna kolona po učesniku.', 'One row per statement, one column per participant.')}</p><div class="row"><button class="btn" data-act="imptpl" data-k="xlsx">Excel (.xlsx)</button><button class="btn ghost" data-act="imptpl" data-k="csv">CSV</button></div>`)}
      ${step(2, tr('Popunite ga', 'Fill it in'), `<div class="ipreview" aria-hidden="true"><table><tr><th>${tr('Br.', 'No')}</th><th>${tr('Izjava', 'Statement')}</th><th>P01</th><th>P02</th><th>P03</th></tr><tr><td>1</td><td>${tr('Prva izjava…', 'First statement…')}</td><td>+3</td><td>-1</td><td>0</td></tr><tr><td>2</td><td>${tr('Druga izjava…', 'Second statement…')}</td><td>-4</td><td>+2</td><td>+1</td></tr><tr><td>3</td><td>…</td><td>…</td><td>…</td><td>…</td></tr></table></div>
        <p class="muted sm">${tr('U ćelije idu vrijednosti iz piramide. Svaki sort mora imati istu raspodjelu. Šifre umjesto imena. Komentari idu, ako ih imate, u list „Comments“.', 'Cells hold grid values. Every sort must have the same distribution. Use codes, not names. Comments, if you have them, go in the "Comments" sheet.')}</p>`)}
      ${step(3, tr('Učitajte datoteku', 'Upload the file'), `<label class="drop"><input type="file" id="impfile" accept=".xlsx,.csv,.tsv,.txt"><span>${S.imp.file ? esc(S.imp.file) : tr('Izaberite .xlsx ili .csv datoteku', 'Choose an .xlsx or .csv file')}</span></label>`)}
    </ol>
    <div id="imppv">${importPreview()}</div></div></section>`;
  $('#impfile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return; S.imp.file = f.name;
    try { const sheets = /\.xlsx$/i.test(f.name) ? await xlsxRead(await f.arrayBuffer()) : csvRead(await f.text()); S.imp.res = parseImport(sheets, proj); }
    catch (err) { S.imp.res = { errors: [tr('Datoteku nije moguće pročitati. Sačuvajte je kao .xlsx ili .csv i pokušajte ponovo.', 'The file could not be read. Save it as .xlsx or .csv and try again.')] }; }
    $('.drop span').textContent = f.name; $('#imppv').innerHTML = importPreview();
  });
}
function importPreview() {
  const r = S.imp?.res; if (!r) return '';
  if (r.errors?.length && !r.parts) return `<div class="note warnnote">${r.errors.map(esc).join('<br>')}</div>`;
  const proj = S.imp.pid ? S.p : null, bad = r.parts.filter(p => p.err);
  const gridViz = r.grid ? `<div class="igrid">${r.grid.map((n, i) => `<div><span>${Array.from({ length: n }, () => `<i style="background:${tint(i - r.range, r.range)}"></i>`).join('')}</span><b>${sgn(i - r.range)}</b></div>`).join('')}</div>` : '';
  const canGo = !r.errors.length && r.valid.length >= (proj ? 1 : 2);
  return `<div class="icard"><h2>${tr('Pregled', 'Preview')}</h2>
    <div class="istats"><div><b>${r.N}</b><span>${tr('izjava', 'statements')}</span></div><div><b>${r.valid.length}</b><span>${tr('ispravnih sortova', 'valid sorts')}</span></div>${bad.length ? `<div class="bad"><b>${bad.length}</b><span>${tr('s greškom', 'with errors')}</span></div>` : ''}<div><b>${Object.keys(r.comments).length}</b><span>${tr('s komentarima', 'with comments')}</span></div></div>
    ${gridViz}
    ${r.shift && !r.errors.length ? `<p class="muted sm">${tr(`Vrijednosti su pomjerene za ${r.shift > 0 ? '+' : ''}${r.shift} da sredina piramide bude 0. Statistika se time ne mijenja.`, `Values were shifted by ${r.shift > 0 ? '+' : ''}${r.shift} so the grid is centred on 0. This does not change the statistics.`)}</p>` : ''}
    ${r.errors.length ? `<div class="note warnnote">${r.errors.map(esc).join('<br>')}</div>` : ''}
    ${r.warns.length ? `<div class="note">${r.warns.map(esc).join('<br>')}</div>` : ''}
    ${bad.length ? `<div class="note warnnote"><b>${tr('Ovi sortovi neće biti uvezeni:', 'These sorts will not be imported:')}</b><br>${bad.map(p => `<code>${esc(p.code)}</code> (${tr('kolona', 'column')} ${p.col}): ${esc(p.err)}`).join('<br>')}</div>` : ''}
    ${canGo ? `${proj ? '' : `<div class="field"><label for="imptitle">${tr('Naziv studije', 'Study title')}</label><input id="imptitle" value="${esc((S.imp.file || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 80) || tr('Uvezena studija', 'Imported study'))}"></div>`}
      <label class="chk"><input type="checkbox" id="impok"> ${tr('Potvrđujem da su učesnici dali informirani pristanak i da smijem obrađivati ove podatke. Podaci ne sadrže imena.', 'I confirm the participants gave informed consent and that I may process this data. The data contains no names.')}</label>
      <div class="row"><button class="btn pri" data-act="impgo">${proj ? tr(`Uvezi ${r.valid.length} sortova`, `Import ${r.valid.length} sorts`) : tr(`Napravi studiju i uvezi ${r.valid.length} sortova`, `Create study and import ${r.valid.length} sorts`)}</button></div>` : ''}
  </div>`;
}
async function importGo(btn) {
  const r = S.imp.res, proj = S.imp.pid ? S.p : null;
  if (!$('#impok')?.checked) return toast(tr('Potvrdite pristanak učesnika', 'Please confirm participant consent'));
  btn.disabled = true;
  let p = proj;
  try {
    if (!p) {
      p = newProject(); p.title = ($('#imptitle').value || '').trim().slice(0, 120) || tr('Uvezena studija', 'Imported study');
      p.statements = r.statements.map((s, i) => ({ id: 's' + (i + 1), text: s.text || tr(`Izjava ${s.no}`, `Statement ${s.no}`) }));
      p.range = r.range; p.grid = r.grid.slice(); p.importedAt = Date.now(); if (r.free) p.dist = 'free';
      await store.saveProject(p);
    }
    const now = Date.now(), file = S.imp.file.slice(0, 120);
    const rows = r.valid.map(x => ({ code: x.code.replace(/[^\p{L}\p{N}_.-]/gu, '').slice(0, 24) || 'P', startedAt: now, submittedAt: now, sort: Object.fromEntries(p.statements.map((s, i) => [s.id, x.vals[i] + r.shift])), comments: Object.fromEntries(Object.entries(r.comments[x.code] || {}).map(([i, t]) => [p.statements[+i].id, t])), imported: { at: now, file } }));
    await store.importSorts(p.id, rows);
  } catch (e) { btn.disabled = false; return toast(tr('Uvoz nije uspio', 'Import failed') + (e?.message ? ': ' + e.message : '')); }
  toast(tr(`Uvezeno ${r.valid.length} sortova`, `Imported ${r.valid.length} sorts`));
  S.imp = null; S.p = null; S.afterImport = proj ? 'responses' : 'analysis'; location.hash = 'p-' + p.id;
}

/* ---------- home and info pages ---------- */
const INFO = ['fields', 'about-q', 'resources', 'methods'];
/* Info pages also exist as real URLs on the self-hosted site, so search engines can index them */
const PAGES = { 'about-q': 'what-is-q-methodology', fields: 'q-methodology-fields', resources: 'q-resources', methods: 'methods' };
const pageFromPath = () => { if (!API) return ''; const slug = location.pathname.replace(/^\/+|\/+$/g, '').replace(/\/index\.html$/, ''); return Object.keys(PAGES).find(k => PAGES[k] === slug) || ''; };
const curRoute = () => location.hash.slice(1) || pageFromPath();
const pl = k => API && PAGES[k] ? '/' + PAGES[k] + '/' : API && !k && pageFromPath() ? '/' : '#' + k;
function paintNav() {
  const n = $('#nav'); if (!n) return;
  const h = curRoute();
  n.hidden = h.startsWith('s-');
  const items = [['', tr('O Qonsort Labu', 'About Qonsort Lab')], ['about-q', tr('Šta je Q metodologija?', 'What is Q methodology?')], ['fields', tr('Jedna metoda, mnogo oblasti', 'One method, many fields')], ['resources', tr('Q resursi', 'Q resources')]];
  const cur = INFO.includes(h) ? h : (h === '' ? '' : null);
  n.innerHTML = items.map(([k, l]) => `<a href="${pl(k)}"${cur === k ? ' aria-current="page"' : ''}>${l}</a>`).join('');
}
const heroTitle = () => `${freePill()}<h1>${tr('Od izjava do gledišta', 'From statements to viewpoints')}<span class="dot">.</span></h1>
    <p class="lead">${tr('Postavite Q studiju, podijelite jedan link i analizirajte sortove, sve u pregledniku.', 'Set up a Q study, share one link and analyse the sorts, all in your browser.')}</p>`;
async function openHome() {
  if (API && !ME) {
    S.view = 'home';
    app.innerHTML = `<section class="hero band"><div class="wrap hero-in"><div>${heroTitle()}
      <p class="hint">${tr('Nalog je samo za istraživače. Učesnici ne trebaju nalog, nego samo link do studije.', 'Accounts are for researchers only. Participants need no account, just the link to your study.')}</p></div>
      ${heroArt()}</div></section>${howItWorks()}`;
    return;
  }
  loading();
  try { S.projects = await store.listProjects(); }
  catch (e) { return errView(); }
  S.view = 'home';
  S.projects.sort((a, b) => b.updatedAt - a.updatedAt);
  S.hf ||= { q: '', f: 'all' };
  const P = S.projects, nOpen = P.filter(p => p.open).length, nResp = P.reduce((a, p) => a + (p.counts?.done || 0), 0), last = P[0]?.updatedAt;
  const first = (ME?.name || '').trim().split(/\s+/)[0];
  const tile = (ic, n, l) => `<div class="dtile"><span class="dt-ico"><svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg></span><div><b class="${typeof n === 'number' ? '' : 'tx'}">${n}</b><span>${l}</span></div></div>`;
  const IC = { st: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h8M8 17h5"/>', open: '<circle cx="12" cy="12" r="8"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>', resp: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="16.5" cy="9.5" r="2.6"/><path d="M15.6 14.2c2.4-.2 4.3 1.3 4.9 4.3"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>' };
  app.innerHTML = `<section class="band dash"><div class="wrap">
    <div class="dash-h"><div><p class="kicker">${tr('Vaš radni prostor', 'Your workspace')}</p><h1>${first ? tr(`Zdravo<span class="dot">,</span> ${esc(first)}`, `Hello<span class="dot">,</span> ${esc(first)}`) : tr('Vaše Q studije', 'Your Q studies')}<span class="dot">.</span></h1>
      <p class="muted">${P.length ? tr('Nastavite gdje ste stali ili pokrenite novu studiju.', 'Pick up where you left off or start a new study.') : tr('Napravite prvu studiju ili isprobajte gotov primjer.', 'Create your first study or try a ready-made example.')}</p></div>
      <div class="dash-act"><button class="btn pri" data-act="new">+ ${tr('Nova studija', 'New study')}</button><a class="btn" href="#import">${tr('Uvezi iz Excela', 'Import from Excel')}</a><span class="tipwrap"><button class="btn ghost" data-act="sample" aria-describedby="sampletip">${tr('Isprobaj na primjeru', 'Test it with a sample study')}</button><span class="tip" role="tooltip" id="sampletip">${tr('Napravi gotovu probnu studiju s 25 izjava. Prođite je kao učesnik i odmah vidite analizu, uz 18 simuliranih učesnika.', 'Creates a ready-made demo study with 25 statements. Take it as a participant and see the analysis right away, with 18 simulated participants.')}</span></span></div></div>
    <div class="dtiles">${tile(IC.st, P.length, tr('studija', 'studies'))}${tile(IC.open, nOpen, tr('otvoreno za učesnike', 'open to participants'))}${tile(IC.resp, nResp, tr('predatih odgovora', 'submitted responses'))}${tile(IC.clock, last ? relTime(last) : '–', tr('zadnja izmjena', 'last edit'))}</div>
    ${P.length ? `<div class="sbar"><h2>${tr('Studije', 'Studies')}</h2><div class="sbar-r"><input id="hsearch" type="search" placeholder="${tr('Traži po nazivu…', 'Search by title…')}" value="${esc(S.hf.q)}" aria-label="${tr('Traži studije', 'Search studies')}"><div class="seg" role="group">${[['all', tr('Sve', 'All')], ['open', tr('Otvorene', 'Open')], ['closed', tr('Zatvorene', 'Closed')]].map(([k, l]) => `<button data-act="hfilter" data-k="${k}" aria-pressed="${S.hf.f === k}">${l}</button>`).join('')}</div></div></div>
    <div class="scards" id="scards">${studyCards()}</div>` : `<div class="sempty"><div class="se-art" aria-hidden="true">${[1, 2, 3, 2, 1].map((n, c) => `<span>${Array.from({ length: n }, () => `<i style="background:${tint(c - 2, 2)}"></i>`).join('')}</span>`).join('')}</div><h2>${tr('Još nemate studija', 'No studies yet')}</h2><p class="muted">${tr('Nova studija se postavlja za nekoliko minuta: izjave, piramida, pristanak i link za učesnike.', 'A new study takes a few minutes to set up: statements, grid, consent and a link for participants.')}</p><div class="row"><button class="btn pri" data-act="new">+ ${tr('Nova studija', 'New study')}</button><button class="btn" data-act="sample">${tr('Isprobaj na primjeru', 'Test it with a sample study')}</button></div></div>`}
  </div></section>
    ${howItWorks()}`;
  $('#hsearch')?.addEventListener('input', e => { S.hf.q = e.target.value; $('#scards').innerHTML = studyCards(); });
}
function relTime(t) { const d = Math.floor((Date.now() - t) / 864e5);
  if (d <= 0) { const h = Math.floor((Date.now() - t) / 36e5); return h <= 0 ? tr('upravo sada', 'just now') : tr(`prije ${h} h`, `${h} h ago`); }
  if (d === 1) return tr('jučer', 'yesterday'); if (d < 30) return tr(`prije ${d} dana`, `${d} days ago`); return new Date(t).toLocaleDateString(LANG === 'en' ? 'en-GB' : 'bs-BA', { day: 'numeric', month: 'short', year: 'numeric' }); }
function studyCards() {
  const q = (S.hf.q || '').trim().toLowerCase();
  const list = S.projects.filter(p => (S.hf.f === 'all' || (S.hf.f === 'open') === !!p.open) && (!q || (p.title || '').toLowerCase().includes(q)));
  const pyr = p => { const g = (p.grid || []).slice(0, 13), r = (g.length - 1) / 2, mx = Math.max(1, ...g);
    return `<div class="sc-pyr" aria-hidden="true">${g.map((n, c) => `<span>${Array.from({ length: n }, () => `<i style="background:${tint(c - r, Math.max(1, r))}"></i>`).join('')}</span>`).join('')}</div>`; };
  const cards = list.map(p => { const done = p.counts?.done || 0, started = p.counts?.started || 0;
    return `<a class="scard" href="#p-${p.id}"><div class="sc-top"><span class="sc-st ${p.open ? 'on' : ''}"><i></i>${p.open ? tr('Otvoreno', 'Open') : tr('Zatvoreno', 'Closed')}</span><span class="sc-lang">${(p.lang || 'bs') === 'en' ? 'EN' : 'BHS'}</span></div>
      <h3>${esc(p.title || tr('Bez naziva', 'Untitled'))}</h3>${pyr(p)}
      <div class="sc-meta"><span><b>${p.statements.length}</b> ${tr('izjava', 'statements')}</span><span><b>${done}</b> ${tr('odgovora', 'responses')}</span>${started ? `<span><b>${started}</b> ${tr('u toku', 'in progress')}</span>` : ''}</div>
      <div class="sc-foot"><span>${tr('Izmijenjeno', 'Edited')} ${relTime(p.updatedAt)}</span><span class="sc-go">${tr('Otvori', 'Open')} →</span></div></a>`; }).join('');
  return cards ? cards + `<button class="scard sc-new" data-act="new"><span>+</span>${tr('Nova studija', 'New study')}</button>` : `<p class="muted">${tr('Nijedna studija ne odgovara pretrazi.', 'No study matches your search.')}</p>`;
}
const freePill = () => `<p class="freepill"><b>${tr('Potpuno besplatno', 'Completely free')}</b><span>${tr('bez skrivenih troškova', 'no hidden fees')}</span></p>`;
const ICONS = {
  chart: '<path d="M4 20V4M4 20h16" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M7 16l4-5 3 3 5-7" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/>',
  globe: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 12h17M12 3.5c3 3.2 3 13.8 0 17M12 3.5c-3 3.2-3 13.8 0 17" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  q: '<circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15 15l5 5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  book: '<path d="M4 5.5C6.5 4 9.5 4 12 6c2.5-2 5.5-2 8-.5V19c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 6v13.5" stroke="currentColor" stroke-width="1.6"/>'
};
const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;

/* small illustrations for the four steps */
function stepArt(k) {
  if (k === 'write') return `<div class="sa sa-write">${[1, 2, 3].map(i => `<div class="sc"><b>${i}</b><i style="width:${[78, 62, 70][i - 1]}%"></i><i style="width:${[50, 66, 40][i - 1]}%"></i></div>`).join('')}</div>`;
  if (k === 'share') return `<div class="sa sa-share"><div class="url"><span>qonsortlab.com/#s-…</span><em>${tr('Kopiraj', 'Copy')}</em></div><div class="ppl">${[0, 1, 2, 3, 4].map(i => `<span style="--i:${i}"></span>`).join('')}</div></div>`;
  if (k === 'sort') { const g = [1, 2, 3, 2, 1]; return `<div class="sa sa-sort">${g.map((n, c) => `<div>${Array.from({ length: n }, () => `<i style="background:${tint(c - 2, 2)}"></i>`).join('')}</div>`).join('')}</div>`; }
  const pts = [[22, 30, 0], [30, 24, 0], [26, 40, 0], [36, 34, 0], [70, 64, 1], [78, 72, 1], [66, 76, 1], [82, 60, 1], [48, 52, 2]];
  return `<div class="sa sa-chart"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M8 92H96M8 92V6" stroke="var(--line)" stroke-width="1.5" fill="none"/>${pts.map(([x, y, c]) => `<circle cx="${x}" cy="${100 - y}" r="6" fill="${['var(--pos)', 'var(--neg)', 'var(--muted)'][c]}"/>`).join('')}<text x="94" y="86" text-anchor="end">F1</text><text x="12" y="14">F2</text></svg></div>`;
}
const HIW_ICONS = {
  write: '<rect x="13" y="8" width="30" height="40" rx="4"/><path d="M20 18h16M20 25h16M20 32h10"/><path d="M38 44l12-12 4 4-12 12h-4z"/>',
  share: '<path d="M27 37l-4 4a7 7 0 01-10-10l7-7a7 7 0 0110 0"/><path d="M33 23l4-4a7 7 0 0110 10l-7 7a7 7 0 01-10 0"/><circle cx="48" cy="12" r="3"/><circle cx="12" cy="48" r="3"/>',
  sort: '<rect x="7" y="12" width="9" height="9" rx="2"/><rect x="18.5" y="12" width="9" height="9" rx="2"/><rect x="32.5" y="12" width="9" height="9" rx="2"/><rect x="44" y="12" width="9" height="9" rx="2"/><rect x="18.5" y="24" width="9" height="9" rx="2"/><rect x="32.5" y="24" width="9" height="9" rx="2"/><rect x="25.5" y="36" width="9" height="9" rx="2"/>',
  chart: '<path d="M10 50h44M10 50V10"/><circle cx="20" cy="38" r="3"/><circle cx="26" cy="31" r="3"/><circle cx="40" cy="22" r="3"/><circle cx="47" cy="16" r="3"/><circle cx="34" cy="40" r="3"/><path d="M16 44L50 12" stroke-dasharray="3 4"/>'
};
const hiwIcon = k => `<svg viewBox="0 0 60 60" aria-hidden="true">${HIW_ICONS[k]}</svg>`;
function howItWorks() {
  const steps = [['write', tr('Napišite izjave', 'Write statements'), tr('Q-set, piramida, pristanak i pitanja.', 'Q-set, grid, consent and questions.')],
    ['share', tr('Podijelite link', 'Share one link'), tr('Učesnicima ne treba nalog.', 'Participants need no account.')],
    ['sort', tr('Učesnici sortiraju', 'Participants sort'), tr('Tri grupe, piramida, kratki komentari.', 'Three piles, the grid, short comments.')],
    ['chart', tr('Analizirajte i izvezite', 'Analyse and export'), tr('Faktori, nizovi, slike i CSV za R.', 'Factors, arrays, figures and CSV for R.')]];
  const TI = { check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', layers: '<path d="M12 4l8 4-8 4-8-4z"/><path d="M4 12l8 4 8-4M4 16l8 4 8-4"/>', shield: '<path d="M12 3l7 3v5.5c0 4.5-3 8-7 9.5-4-1.5-7-5-7-9.5V6z"/><path d="M9 12l2 2 4-4"/>', lang: '<path d="M4 6h9M8.5 4v2c0 4-2 7-4.5 8.5M6 10c1.5 2.5 3.5 4 6 4.5"/><path d="M13 20l4-9 4 9M14.5 17h5"/>' };
  const tiles = [['check', tr('Provjereno prema R paketu qmethod', 'Validated against the R package qmethod'), tr('Isti rezultati kao qmethod 1.8.4 u 213 testiranih analiza.', 'Same results as qmethod 1.8.4 in 213 tested analyses.')],
    ['layers', tr('PCA ili centroid', 'PCA or centroid'), tr('Uz varimax ili ručnu rotaciju.', 'With varimax or manual rotation.')],
    API ? ['shield', tr('Privatnost na prvom mjestu', 'Privacy first'), tr('Bez kolačića i sačuvanih IP adresa za učesnike.', 'No cookies or stored IP addresses for participants.')] : ['lang', tr('Dva jezika', 'Two languages'), tr('Sučelje i studije na engleskom i BHS.', 'Interface and studies in English and BHS.')]];
  const explore = [['fields', 'globe', tr('Jedna metoda, mnogo oblasti', 'One method, many fields'), tr('Od zdravstva do urbanizma.', 'From health care to urban planning.')],
    ['about-q', 'q', tr('Šta je Q metodologija?', 'What is Q methodology?'), tr('Ideja, pojmovi i koraci.', 'The idea, the terms and the steps.')],
    ['resources', 'book', tr('Q resursi', 'Q resources'), tr('Knjige, članci i drugi programi.', 'Books, articles and other software.')]];
  return `<section class="band steps"><div class="wrap"><h2>${tr('Kako radi', 'How it works')}</h2>
    <ol class="hiw">${steps.map(([i, t, d], n) => `<li style="--k:${n}"><div class="hico">${hiwIcon(i)}</div><span class="hnum">${n + 1}</span><b>${t}</b><span class="hd">${d}</span></li>`).join('')}</ol>
    </div></section>
    ${whyQ()}

    ${whoLine()}`;
}
function flowAnim() {
  const cells = [1, 2, 3, 2, 1].map((n, c) => `<span>${Array.from({ length: n }, (_, i) => `<i style="--i:${c * 3 + i};background:${tint(c - 2, 2)}"></i>`).join('')}</span>`).join('');
  return `<div class="fa" aria-hidden="true">
    <div class="fa-st s1"><div class="fa-box"><svg viewBox="0 0 24 24"><path d="M10 14l-2 2a3 3 0 01-4-4l3-3a3 3 0 014 0M14 10l2-2a3 3 0 014 4l-3 3a3 3 0 01-4 0"/></svg></div><em>${tr('Link', 'Link')}</em></div>
    <div class="fa-ln"><i></i><i></i><i></i></div>
    <div class="fa-st s2"><div class="fa-box ppl">${[0, 1, 2].map(i => `<b style="--i:${i}"></b>`).join('')}</div><em>${tr('Učesnici', 'Participants')}</em></div>
    <div class="fa-ln l2"><i></i><i></i><i></i></div>
    <div class="fa-st s3"><div class="fa-box pyr">${cells}</div><em>${tr('Sortovi', 'Sorts')}</em></div>
    <div class="fa-ln l3"><i></i><i></i><i></i></div>
    <div class="fa-st s4"><div class="fa-box bars"><b style="--h:85%;--i:0"></b><b style="--h:60%;--i:1"></b><b style="--h:40%;--i:2"></b></div><em>${tr('Faktori', 'Factors')}</em></div>
  </div>`;
}
function whyQ() {
  const chip = (t, cls) => `<span class="wq-chip ${cls || ''}">${t}</span>`, arr = '<i class="wq-arr" aria-hidden="true">→</i>';
  const phone = `<svg class="wq-phone" viewBox="0 0 120 200" aria-hidden="true"><rect x="6" y="4" width="108" height="192" rx="18" class="ph-b"/><rect x="44" y="12" width="32" height="5" rx="2.5" class="ph-n"/>
    ${[0, 1, 2, 3, 4].map(r => `<rect x="18" y="${28 + r * 18}" width="84" height="13" rx="3" class="ph-l" style="--i:${r}"/>`).join('')}
    <g class="ph-card"><rect x="16" y="126" width="88" height="28" rx="5" class="ph-c"/><rect x="22" y="134" width="60" height="4" rx="2" class="ph-t"/><rect x="22" y="142" width="40" height="4" rx="2" class="ph-t"/></g>
    ${[0, 1, 2, 3, 4, 5, 6].map(c => `<rect x="${16 + c * 12.6}" y="162" width="10.6" height="16" rx="2.5" fill="${tint(c - 3, 3)}" class="${c === 5 ? 'ph-hit' : ''}"/>`).join('')}
    <circle cx="${16 + 5 * 12.6 + 5.3}" cy="170" r="9" class="ph-tap"/></svg>`;
  const bub = `<div class="wq-bubbles" aria-hidden="true"><span class="b1"><b>+4</b>${tr('Ovo je za mene ključno, jer…', 'This is key for me, because…')}</span><span class="b2"><b>−4</b>${tr('Ne slažem se, iz iskustva…', 'I disagree, from experience…')}</span><span class="b3"><i></i><i></i><i></i></span></div>`;
  const shield = `<ul class="gdpr" aria-hidden="true">${[[tr('Pristanak sačuvan', 'Consent recorded'), ''], [tr('Potvrđeno 18+', '18+ confirmed'), ''], [tr('Brisanje nakon 24 mj.', 'Deleted after 24 mo.'), 'clock']].map(([t, k], i) => `<li style="--i:${i}" class="${k}"><span class="box">${k ? '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5"/><path class="hand" d="M8 8V4"/></svg>' : '<svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg>'}</span>${t}</li>`).join('')}</ul>`;
  const bars = [62, 30, 85, 48, 20, 70];
  const check = `<div class="cmp" aria-hidden="true"><div class="cmp-col"><span class="cmp-b">${bars.map((h, i) => `<i style="--h:${h}%;--i:${i}"></i>`).join('')}</span><em>Qonsort Lab</em></div><b class="cmp-eq">=</b><div class="cmp-col r"><span class="cmp-b">${bars.map((h, i) => `<i style="--h:${h}%;--i:${i}"></i>`).join('')}</span><em>R qmethod</em></div></div>`;
  return `<section class="band why"><div class="wrap"><h2>${tr('Zašto Qonsort Lab', 'Why Qonsort Lab')}</h2>
  <div class="bento">
    <article class="bt bt-wide"><div><p class="bt-k">${tr('Sve na jednom mjestu', 'All in one place')}</p><h3>${tr('Od linka do faktora u jednom alatu', 'From link to factors in one tool')}</h3>
      <p>${tr('Podijelite link, učesnici sortiraju, a analiza je spremna čim stignu odgovori.', 'Share a link, participants sort, and the analysis is ready as soon as responses arrive.')}</p></div>
      ${flowAnim()}</article>
    <article class="bt bt-phone">${phone}<div><p class="bt-k">${tr('Bilo koji ekran', 'Any screen')}</p><h3>${tr('Sortiranje i na telefonu', 'Sorting on phones too')}</h3><p>${tr('Na računaru se prevlači, na telefonu se slaže dodirom.', 'Drag on a computer, tap to place on a phone.')}</p></div></article>
    <article class="bt">${bub}<p class="bt-k">${tr('Intervju ugrađen', 'Interview built in')}</p><h3>${tr('Komentari uz svaki sort', 'Comments with every sort')}</h3><p>${tr('Učesnici objašnjavaju krajnje izjave i odgovaraju na vaša pitanja.', 'Participants explain the extreme statements and answer your questions.')}</p></article>
    <article class="bt">${check}<p class="bt-k">${tr('Pouzdani rezultati', 'Results you can defend')}</p><h3>${tr('Isti rezultati kao R paket qmethod', 'Same results as the R package qmethod')}</h3><p>${tr('Provjereno u 213 analiza: PCA i centroid, varimax, ručna rotacija, ručno označavanje i slobodna raspodjela. Za svoju studiju preuzmite R skriptu koja to sama provjeri.', 'Tested in 213 analyses: PCA and centroid, varimax, manual rotation, hand-set flags and free distribution. For your own study, download an R script that checks it.')} <a href="${pl('methods')}">${tr('Kako smo provjerili', 'How we tested')} →</a></p></article>
    <article class="bt">${shield}<p class="bt-k">${tr('Etika ugrađena', 'Ethics built in')}</p><h3>${tr('Pristanak i GDPR', 'Consent and GDPR')}</h3><p>${tr('Zapis pristanka, provjera punoljetnosti i automatsko brisanje podataka.', 'Consent records, an 18+ check and automatic data deletion.')}</p></article>
  </div></div></section>`;
}
const whoLine = () => `<section class="band who"><div class="wrap"><p>${tr('Qonsort Lab je napravio Muamer Hirkić, viši stručni saradnik za istraživanje na Univerzitetu u Sarajevu i doktorand na Univerzitetu u Ljubljani.', 'Qonsort Lab was made by Muamer Hirkić, Senior Research Associate at the University of Sarajevo and PhD candidate at the University of Ljubljana.')}</p></div></section>`;
const pageHead = (kicker, title, lead) => `<section class="band phero"><div class="wrap"><p class="kicker">${kicker}</p><h1>${title}${/[?!]$/.test(title) ? '' : '<span class="dot">.</span>'}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}</div></section>`;
const ctaBand = () => API && !ME ? '' : `<section class="band ctab"><div class="wrap"><p>${tr('Spremni za svoju Q studiju?', 'Ready for your own Q study?')}</p>${API && !ME ? '' : `<a class="btn pri" href="#">${tr('Na početnu', 'Go to your studies')}</a>`}</div></section>`;

function fieldsView() {
  S.view = 'info';
  const F = [['Psihologija', 'Psychology', 'Kako ljudi razumiju vlastito blagostanje?', 'How do people make sense of their own wellbeing?'],
    ['Političke nauke', 'Political science', 'Kako građani vide demokratiju i povjerenje u institucije?', 'How do citizens see democracy and trust in institutions?'],
    ['Zdravstvo i njega', 'Health and nursing', 'Šta za pacijente i medicinske sestre znači dobra njega?', 'What does good care mean to patients and nurses?'],
    ['Obrazovanje', 'Education', 'Kako nastavnici vide inkluzivnu učionicu?', 'How do teachers see the inclusive classroom?'],
    ['Okoliš i održivost', 'Environment and sustainability', 'Kako poljoprivrednici gledaju na mjere zaštite prirode?', 'How do farmers view nature conservation measures?'],
    ['Komunikacije i mediji', 'Communication and media', 'Po čemu publika procjenjuje vjerodostojnost vijesti?', 'How do audiences judge whether news is credible?'],
    ['Marketing', 'Marketing', 'Šta potrošači cijene kod održivih brendova?', 'What do consumers value in sustainable brands?'],
    ['Socijalni rad', 'Social work', 'Kako praktičari vide podršku porodicama?', 'How do practitioners see support for families?'],
    ['Urbanizam', 'Urban planning', 'Kako stanovnici zamišljaju budućnost svog naselja?', 'How do residents imagine the future of their neighbourhood?'],
    ['Menadžment', 'Management', 'Kako zaposleni doživljavaju rad na daljinu?', 'How do employees experience remote work?']];
  const why = [[tr('Svaka tema s više gledišta', 'Any topic with several viewpoints'), tr('Dovoljno je da ljudi o nečemu misle različito. Izjave se pišu iz onoga što se o temi zaista govori.', 'All it takes is that people think differently about something. Statements come from what is actually said about the topic.')],
    [tr('Mali uzorak, duboki uvid', 'Small sample, deep insight'), tr('Cilj nije koliko ljudi nešto misli, nego koja gledišta postoje. Zato je uzorak učesnika obično manji nego u anketi.', 'The goal is not how many people hold a view but which views exist. That is why the participant group is usually smaller than in a survey.')],
    [tr('Kvalitativno i kvantitativno', 'Qualitative meets quantitative'), tr('Faktorska analiza pronalazi obrasce, a komentari učesnika pomažu da ih protumačite.', 'Factor analysis finds the patterns, and participants’ comments help you interpret them.')]];
  app.innerHTML = pageHead(tr('Primjena', 'Applications'), tr('Jedna metoda, mnogo oblasti', 'One method, many fields'), tr('Q metodologija radi svuda gdje ljudi vide istu temu na različite načine. Evo kakva pitanja može otvoriti.', 'Q methodology works wherever people see the same topic in different ways. Here are the kinds of questions it can open.')) +
    `<section class="band"><div class="wrap"><ul class="fgrid">${F.map(([bs, en, qb, qe], i) => `<li style="--c:${tint(i % 2 ? (i % 4) + 1 : -((i % 4) + 1), 4)}"><b>${tr(bs, en)}</b><span>${tr('npr.', 'e.g.')} ${tr(qb, qe)}</span></li>`).join('')}</ul>
    <p class="cap">${tr('Primjeri pitanja služe kao ilustracija.', 'The example questions are illustrations.')}</p></div></section>
    <section class="band"><div class="wrap"><h2>${tr('Zašto radi u svakoj oblasti', 'Why it travels across fields')}</h2><div class="whygrid">${why.map(([t, d], i) => `<div><span class="sn">${i + 1}</span><b>${t}</b><p>${d}</p></div>`).join('')}</div></div></section>${ctaBand()}`;
}

function aboutView() {
  S.view = 'info';
  const cells = (mode) => `<div class="mx ${mode}">${Array.from({ length: 20 }, (_, i) => `<i class="${mode === 'r' ? (i % 5 === 1 || i % 5 === 3 ? 'hl' : '') : (Math.floor(i / 5) === 1 || Math.floor(i / 5) === 2 ? 'hl' : '')}"></i>`).join('')}</div>`;
  const steps = [[tr('Koncurs', 'Concourse'), tr('Sve što se o temi govori i piše.', 'Everything that is said and written about the topic.')],
    [tr('Q-set', 'Q-set'), tr('Uravnotežen izbor izjava iz koncursa, obično nekoliko desetina.', 'A balanced sample of statements from the concourse, usually a few dozen.')],
    [tr('P-set', 'P-set'), tr('Učesnici izabrani zato što mogu imati različita gledišta.', 'Participants chosen because they may hold different viewpoints.')],
    [tr('Q-sort', 'Q-sort'), tr('Svaki učesnik rangira izjave u piramidu, od najmanjeg do najvećeg slaganja.', 'Each participant ranks the statements in a grid, from most disagree to most agree.')],
    [tr('Faktorska analiza', 'Factor analysis'), tr('Sortovi se međusobno koreliraju, a slični se grupišu u faktore.', 'The sorts are correlated with each other and similar ones are grouped into factors.')],
    [tr('Tumačenje', 'Interpretation'), tr('Iz faktorskog niza i komentara opisujete zajedničko gledište.', 'From the factor array and the comments you describe a shared viewpoint.')]];
  app.innerHTML = pageHead(tr('Metoda', 'The method'), tr('Šta je Q metodologija?', 'What is Q methodology?'), '') +
    `<section class="band about"><div class="wrap about-in"><h2>${tr('Ukratko', 'In short')}</h2>
    <div><p>${tr('Q metodologija je pristup za sistematsko proučavanje subjektivnosti, odnosno načina na koji ljudi vide neku temu. Uveo ju je psiholog William Stephenson (1935), čija je ključna ideja bila da se umjesto testova međusobno koreliraju ljudi, pa faktorska analiza grupiše učesnike koji su izjave rasporedili na sličan način. Svaki faktor tako predstavlja jedno zajedničko gledište, koje istraživač tumači iz rasporeda izjava i komentara učesnika (Brown, 1980).', 'Q methodology is an approach for the systematic study of subjectivity, that is, of how people see a topic. It was introduced by the psychologist William Stephenson (1935), whose key idea was to correlate people rather than tests, so that factor analysis groups participants who arranged the statements in a similar way. Each factor then stands for a shared viewpoint, which the researcher interprets from the arrangement of statements and the participants’ comments (Brown, 1980).')}</p></div></div></section>
    <section class="band"><div class="wrap"><h2>${tr('Obrnuta faktorska analiza', 'Factor analysis, inverted')}</h2>
    <div class="rq"><figure>${cells('r')}<figcaption><b>${tr('Uobičajeno (R)', 'Usual (R)')}</b>${tr('Koreliraju se varijable, odnosno kolone. Pitanje je koje osobine idu zajedno.', 'Variables, the columns, are correlated. The question is which traits go together.')}</figcaption></figure>
    <figure>${cells('q')}<figcaption><b>${tr('Q metodologija', 'Q methodology')}</b>${tr('Koreliraju se osobe, odnosno redovi. Pitanje je ko vidi temu na sličan način.', 'People, the rows, are correlated. The question is who sees the topic in a similar way.')}</figcaption></figure></div>
    <p class="cap">${tr('Redovi su učesnici, kolone su izjave ili testovi. Istaknuto je ono što se korelira.', 'Rows are participants, columns are statements or tests. Highlighted is what gets correlated.')}</p></div></section>
    <section class="band"><div class="wrap"><h2>${tr('Koraci i pojmovi', 'Steps and terms')}</h2><ol class="flow">${steps.map(([t, d], i) => `<li><span class="sn">${i + 1}</span><b>${t}</b><span>${d}</span></li>`).join('')}</ol></div></section>
    <section class="band"><div class="wrap"><p class="refs">Stephenson, W. (1935). Technique of factor analysis. <i>Nature, 136</i>, 297.<br>Brown, S. R. (1980). <i>Political subjectivity: Applications of Q methodology in political science</i>. Yale University Press.</p>
    <p><a href="${pl('resources')}">${tr('Više knjiga, članaka i programa', 'More books, articles and software')} →</a></p></div></section>${ctaBand()}`;
}

function resourcesView() {
  S.view = 'info';
  const L = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t || tr('Otvori', 'Open')} ↗</a>`;
  const books = [['1953', 'Stephenson, W. (1953). <i>The study of behavior: Q-technique and its methodology</i>. University of Chicago Press.', tr('Temeljna knjiga u kojoj je Stephenson postavio Q tehniku i njenu metodologiju.', 'The founding book, in which Stephenson laid out Q technique and its methodology.')],
    ['1980', 'Brown, S. R. (1980). <i>Political subjectivity: Applications of Q methodology in political science</i>. Yale University Press.', tr('Klasičan priručnik, s detaljnim objašnjenjem statističkih postupaka.', 'The classic handbook, with a detailed account of the statistical procedures.')],
    ['2012', 'Watts, S., & Stenner, P. (2012). <i>Doing Q methodological research: Theory, method and interpretation</i>. SAGE.', tr('Praktičan vodič od dizajna studije do tumačenja i objavljivanja.', 'A practical guide from study design to interpretation and publishing.'), 'https://doi.org/10.4135/9781446251911'],
    ['2013', 'McKeown, B., & Thomas, D. B. (2013). <i>Q methodology</i> (2nd ed.). SAGE.', tr('Kratak uvod iz serije Quantitative Applications in the Social Sciences (br. 66).', 'A short introduction in the Quantitative Applications in the Social Sciences series (no. 66).')]];
  const arts = [['Stephenson, W. (1935). Technique of factor analysis. <i>Nature, 136</i>, 297.', tr('Kratko pismo kojim je sve počelo. Tekst pisma je dostupan na qmethod.org.', 'The short letter where it all began. Its text is available on qmethod.org.'), 'https://qmethod.org/2010/06/28/644'],
    ['Brown, S. R. (1993). A primer on Q methodology. <i>Operant Subjectivity, 16</i>(3/4), 91–138.', tr('Pristupačan uvod s malo statistike, besplatno dostupan.', 'An accessible, low-statistics introduction, free to read.'), 'https://ojs.library.okstate.edu/osu/index.php/osub/article/view/9020'],
    ['Zabala, A. (2014). qmethod: A package to explore human perspectives using Q methodology. <i>The R Journal, 6</i>(2), 163–173.', tr('Opis R paketa qmethod, prema kojem su rezultati Qonsort Laba provjereni (vidi Metoda i provjera).', 'Describes the R package qmethod, against which Qonsort Lab’s results were validated (see Methods).'), 'https://doi.org/10.32614/RJ-2014-032']];
  const comm = [['Operant Subjectivity', tr('Međunarodni časopis za Q metodologiju i službeni časopis ISSSS-a.', 'The international journal of Q methodology and the official journal of ISSSS.'), 'https://ojs.library.okstate.edu/osu/index.php/osub'],
    ['ISSSS · qmethod.org', tr('Međunarodno društvo za naučno proučavanje subjektivnosti: konferencije, novosti i spisak programa.', 'The International Society for the Scientific Study of Subjectivity: conferences, news and a software list.'), 'https://qmethod.org']];
  const sw = [['qmethod', 'R', tr('R paket za analizu: PCA ili centroid, rotacije, faktorski nizovi.', 'R package for analysis: PCA or centroid, rotations, factor arrays.'), 'https://github.com/aiorazabala/qmethod'],
    ['KADE', tr('Desktop', 'Desktop'), tr('Besplatna aplikacija za analizu na Windowsu, macOS-u i Linuxu.', 'Free analysis app for Windows, macOS and Linux.'), 'https://github.com/shawnbanasick/kade'],
    ['Ken-Q Analysis', tr('Web', 'Web'), tr('Analiza u pregledniku, bez instalacije.', 'Analysis in the browser, no installation.'), 'https://doi.org/10.5281/zenodo.1300189'],
    ['EQ Web Sort', tr('Online sortiranje', 'Online sorting'), tr('Šablon za online Q sortiranje koji postavljate na vlastiti hosting.', 'A template for online Q sorting that you deploy on your own hosting.'), 'https://doi.org/10.5281/zenodo.8339818'],
    ['PQMethod', 'DOS · Windows', tr('Dugo najkorišteniji program za Q analizu, besplatan.', 'Long the most widely used Q analysis program, free.'), 'https://qmethod.org/pqmethod-software/']];
  app.innerHTML = pageHead(tr('Za dalje čitanje', 'Further reading'), tr('Q resursi', 'Q resources'), tr('Izbor knjiga, članaka, zajednica i programa za one koji žele dublje u Q metodologiju.', 'A short selection of books, articles, communities and software for going deeper into Q methodology.')) +
    `<section class="band"><div class="wrap"><h2>${tr('Ključne knjige', 'Key books')}</h2><div class="bookgrid">${books.map(([y, c, d, u]) => `<article class="book"><span class="yr">${y}</span><p class="ref">${c}</p><p>${d}</p>${u ? L(u, 'DOI') : ''}</article>`).join('')}</div></div></section>
    <section class="band"><div class="wrap"><h2>${tr('Članci za početak', 'Articles to start with')}</h2><ul class="rlist">${arts.map(([c, d, u]) => `<li><p class="ref">${c}</p><p>${d} ${L(u)}</p></li>`).join('')}</ul></div></section>
    <section class="band"><div class="wrap"><h2>${tr('Časopis i zajednica', 'Journal and community')}</h2><div class="comgrid">${comm.map(([t, d, u]) => `<a class="excard" href="${u}" target="_blank" rel="noopener"><b>${t}</b><span>${d}</span><em aria-hidden="true">↗</em></a>`).join('')}</div></div></section>
    <section class="band"><div class="wrap"><h2>${tr('Drugi programi', 'Other software')}</h2><div class="swgrid">${sw.map(([t, k, d, u]) => `<a class="sw" href="${u}" target="_blank" rel="noopener"><span class="pill">${k}</span><b>${t}</b><span>${d}</span></a>`).join('')}</div>
    <p>${tr('Kako Qonsort Lab računa i kako je provjeren prema qmethodu:', 'How Qonsort Lab computes and how it was validated against qmethod:')} <a href="${pl('methods')}">${tr('Metoda i provjera', 'Methods and validation')} →</a></p>
    <p class="cap">${tr('Qonsort Lab nije povezan s ovim projektima. Linkovi vode na vanjske stranice.', 'Qonsort Lab is not affiliated with these projects. Links lead to external sites.')}</p></div></section>
    <section class="band citesec"><div class="wrap about-in"><h2>${tr('Kako citirati Qonsort Lab', 'How to cite Qonsort Lab')}</h2>${citeBox(false)}</div></section>${whoLine()}`;
}

function methodsView() {
  S.view = 'info';
  const L = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t} ↗</a>`;
  const steps = [
    [tr('Korelacije', 'Correlations'), tr('Pearsonove korelacije između svih parova Q-sortova (izjave su opažanja).', 'Pearson correlations between every pair of Q-sorts (statements are the observations).'), 'cor()'],
    [tr('Ekstrakcija: glavne komponente', 'Extraction: principal components'), tr('Svojstveni vektori korelacijske matrice pomnoženi s korijenom svojstvene vrijednosti, bez rotacije.', 'Eigenvectors of the correlation matrix multiplied by the square root of their eigenvalues, unrotated.'), 'psych::principal(rotate = "none")'],
    [tr('Ekstrakcija: centroid', 'Extraction: centroid'), tr('Brownova (1980) centroidna metoda s iterativnim procjenama komunaliteta; prag konvergencije 1e-5. Predznaci faktora ostaju kako ih metoda daje.', 'Brown’s (1980) centroid method with iterated communality estimates; convergence threshold 1e-5. Factor signs are kept as extracted.'), 'qmethod:::centroid'],
    [tr('Rotacija', 'Rotation'), tr('Varimax s Kaiserovom normalizacijom (eps 1e-5) ili bez rotacije.', 'Varimax with Kaiser normalisation (eps 1e-5), or none.'), 'stats::varimax'],
    [tr('Ručna rotacija', 'Manual rotation'), tr('Par faktora (x, y) okreće se za ugao θ: x′ = x·cos θ + y·sin θ, y′ = −x·sin θ + y·cos θ. Okreti se primjenjuju redom, nakon varimaxa.', 'A factor pair (x, y) is turned by angle θ: x′ = x·cos θ + y·sin θ, y′ = −x·sin θ + y·cos θ. Turns are applied in order, after varimax.'), tr('ista formula u R skripti', 'same formula in the R script')],
    [tr('Označavanje', 'Flagging'), tr('Q-sort se automatski označava za faktor ako je a² &gt; h² − a² (faktor objašnjava više od pola zajedničke varijanse sorta) i |a| &gt; 1,96/√N, gdje je N broj izjava. Oznake možete mijenjati ručno.', 'A Q-sort is flagged for a factor when a² &gt; h² − a² (the factor explains more than half of the sort’s common variance) and |a| &gt; 1.96/√N, where N is the number of statements. You can change flags by hand.'), 'qflag()'],
    [tr('Faktorski nizovi', 'Factor arrays'), tr('Označeni sortovi se ponderišu s w = a/(1 − a²) i sabiraju. Zbir se standardizuje u z-vrijednosti (uzoračka SD, n − 1). Izjave se rangiraju po z i dobijaju vrijednosti iz rešetke; kod jednakih z vrijedi pravilo iz qmethoda 1.8.4 (vrijednost na poziciji prosječnog ranga, zaokruženo naniže). Sort s negativnim opterećenjem ulazi obrnuto, u isti niz. Kod slobodne raspodjele vrijednosti daje piramida studije, kao argument distribution u qmethodu.', 'Flagged sorts are weighted by w = a/(1 − a²) and summed. The sums are standardised to z-scores (sample SD, n − 1). Statements are ranked by z and given the grid values; tied z-scores follow the qmethod 1.8.4 rule (the value at the average rank, rounded down). A sort with a negative loading enters the same array reversed. With free distribution, the study grid gives the values, as the distribution argument in qmethod.'), 'qzscores()'],
    [tr('Pouzdanost i greške', 'Reliability and errors'), tr('Pouzdanost faktora r = 0,8p / (1 + (p − 1)·0,8), p = broj označenih sortova. SE = SD(z)·√(1 − r). Standardna greška razlike dva faktora SED = √(SE₁² + SE₂²).', 'Factor reliability r = 0.8p / (1 + (p − 1)·0.8), p = number of flagged sorts. SE = SD(z)·√(1 − r). Standard error of the difference between two factors SED = √(SE₁² + SE₂²).'), 'qfcharact()'],
    [tr('Razlikovne i konsenzus izjave', 'Distinguishing and consensus statements'), tr('Razlika z-vrijednosti dva faktora je značajna ako je |d| veće od SED × 1,96 (p &lt; .05), 2,576 (p &lt; .01), 3,291 (p &lt; .001) ili 4,8916 (p &lt; .000001). Konsenzus izjava: nijedan par faktora se ne razlikuje na p &lt; .05.', 'A difference between two factors’ z-scores is significant when |d| exceeds SED × 1.96 (p &lt; .05), 2.576 (p &lt; .01), 3.291 (p &lt; .001) or 4.8916 (p &lt; .000001). Consensus statement: no pair of factors differs at p &lt; .05.'), 'qdc()']];
  const checked = [tr('faktorska opterećenja', 'factor loadings'), tr('oznake (automatske i ručne)', 'flags (automatic and hand-set)'), tr('z-vrijednosti (razlika manja od 1e-9)', 'z-scores (difference below 1e-9)'), tr('vrijednosti u faktorskim nizovima', 'factor array values'), tr('nivoi značajnosti za svaki par faktora', 'significance levels for every pair of factors'), tr('razlikovne i konsenzus izjave', 'distinguishing and consensus statements')];
  const diffs = [[tr('Poseban niz za negativni pol', 'Separate array for the negative pole'), tr('Opcija u Analizi. qmethod je nema; zadano je ponašanje kao u qmethodu (isti niz, obrnuto).', 'An option in Analysis. qmethod does not have it; the default behaves as qmethod (same array, reversed).')],
    [tr('Pozitivna orijentacija centroidnih faktora', 'Positive orientation of centroid factors'), tr('Opcija u Analizi, isključena po zadanom. Okreće predznak faktora tako da većina opterećenja bude pozitivna; R skripta tada isto okreće iste faktore.', 'An option in Analysis, off by default. It flips factor signs so most loadings are positive; the R script then flips the same factors.')],
    [tr('Simulirani učesnici', 'Simulated participants'), tr('Samo za probu, da vidite kako izgleda analiza. Nisu dio validacije i ne treba ih koristiti u radu.', 'Only for trying out the analysis. They are not part of the validation and should not be used in a paper.')]];
  const para = tr(`Podaci su analizirani u alatu Qonsort Lab (verzija ${VERSION}), čiji proračuni slijede R paket qmethod (Zabala, 2014). Iz korelacijske matrice [broj] Q-sortova izdvojeno je [broj] faktora metodom [glavnih komponenti / centroida] i rotirano [varimax rotacijom / ručno]. Sortovi su označeni [automatski, prema kriterijima a² &gt; h² − a² i |a| &gt; 1,96/√N / ručno], a faktorski nizovi izračunati ponderisanim prosjekom označenih sortova.`, `Data were analysed with Qonsort Lab (version ${VERSION}), whose computations follow the R package qmethod (Zabala, 2014). [Number] factors were extracted from the correlation matrix of [number] Q-sorts using [principal components / the centroid method] and rotated [with varimax / by hand]. Sorts were flagged [automatically, using a² &gt; h² − a² and |a| &gt; 1.96/√N / by hand], and factor arrays were computed as weighted averages of the flagged sorts.`);
  app.innerHTML = pageHead(tr('Metoda i provjera', 'Methods and validation'), tr('Kako Qonsort Lab računa', 'How Qonsort Lab computes'), tr('Svaki korak analize, formule koje koristimo i kako smo rezultate provjerili prema R paketu qmethod.', 'Every step of the analysis, the formulas we use and how we checked the results against the R package qmethod.')) +
    `<section class="band"><div class="wrap"><h2>${tr('Koraci analize', 'Steps of the analysis')}</h2><div class="scroll"><table class="tbl mtbl"><thead><tr><th>${tr('Korak', 'Step')}</th><th>${tr('Šta Qonsort Lab radi', 'What Qonsort Lab does')}</th><th>${tr('U R-u', 'In R')}</th></tr></thead><tbody>${steps.map(([a, b, c]) => `<tr><td><b>${a}</b></td><td>${b}</td><td><code>${c}</code></td></tr>`).join('')}</tbody></table></div>
    <p class="cap">${tr('Svojstvene vrijednosti, Humphreyjevo pravilo i objašnjena varijansa prikazuju se kao pomoć pri izboru broja faktora; odluka ostaje istraživaču.', 'Eigenvalues, Humphrey’s rule and explained variance are shown to help choose the number of factors; the decision stays with the researcher.')}</p></div></section>
    <section class="band"><div class="wrap about-in"><h2>${tr('Kako smo provjerili', 'How we validated')}</h2><div>
      <p>${tr('Iste podatke smo analizirali u Qonsort Labu i u R-u (R 4.3.3, qmethod 1.8.4, psych 2.4.1) i uporedili sve rezultate, broj po broj.', 'We analysed the same data in Qonsort Lab and in R (R 4.3.3, qmethod 1.8.4, psych 2.4.1) and compared every result, number by number.')}</p>
      <ul class="rlist"><li><p><b>${tr('Podaci', 'Data')}:</b> ${tr('Lipsetov skup podataka koji dolazi s qmethodom i 8 simuliranih studija s različitim rešetkama, od 12 do 40 Q-sortova i od 14 do 49 izjava.', 'the Lipset dataset that ships with qmethod and 8 simulated studies with different grids, 12 to 40 Q-sorts and 14 to 49 statements.')}</p></li>
      <li><p><b>${tr('Postavke', 'Settings')}:</b> ${tr('2, 3 i 4 faktora × PCA i centroid × varimax i bez rotacije (105 analiza), 54 analize s ručnom rotacijom, ručnim oznakama ili oboje, te 54 analize sa slobodnom raspodjelom (5 simuliranih studija, qmethod s forced = FALSE). Ukupno 213.', '2, 3 and 4 factors × PCA and centroid × varimax and no rotation (105 analyses), 54 analyses with manual rotation, hand-set flags or both, and 54 analyses with free distribution (5 simulated studies, qmethod with forced = FALSE). 213 in total.')}</p></li>
      <li><p><b>${tr('Upoređeno', 'Compared')}:</b> ${checked.join(', ')}.</p></li>
      <li><p><b>${tr('Rezultat', 'Result')}:</b> ${tr('identično u svih 213 analiza.', 'identical in all 213 analyses.')}</p></li></ul>
      <p>${tr('Isto možete provjeriti za svoju studiju: u kartici Izvoz preuzmite R skriptu. Ona sadrži vaše podatke i postavke, pokreće qmethod i javlja grešku ako se ijedna z-vrijednost ili vrijednost u nizu razlikuje od Qonsort Laba.', 'You can check the same for your own study: download the R script in the Export tab. It contains your data and settings, runs qmethod and stops with an error if any z-score or array value differs from Qonsort Lab.')}</p></div></div></section>
    <section class="band"><div class="wrap about-in"><h2>${tr('Gdje se razlikujemo', 'Where we differ')}</h2><ul class="rlist">${diffs.map(([a, b]) => `<li><p><b>${a}</b></p><p>${b}</p></li>`).join('')}</ul></div></section>
    <section class="band"><div class="wrap about-in"><h2>${tr('Tekst za poglavlje o metodi', 'Text for your methods section')}</h2><div><div class="code"><button class="btn sm" data-act="copymeth">${tr('Kopiraj', 'Copy')}</button><pre><code id="methpara" style="white-space:pre-wrap">${para}</code></pre></div>
      <p class="cap">${tr('Uglaste zagrade zamijenite svojim postavkama. Tačne postavke vaše analize su u izvozu „Postavke analize“.', 'Replace the square brackets with your settings. The exact settings of your analysis are in the “Analysis settings” export.')}</p>
      <p>${L('https://doi.org/10.32614/RJ-2014-032', 'Zabala (2014), The R Journal')} · ${L('https://cran.r-project.org/package=qmethod', 'qmethod (CRAN)')}</p></div></div></section>
    <section class="band citesec"><div class="wrap about-in"><h2>${tr('Kako citirati Qonsort Lab', 'How to cite Qonsort Lab')}</h2>${citeBox(false)}</div></section>${whoLine()}`;
}

const SOCIAL_DEFAULT = { linkedin: 'https://www.linkedin.com/company/qonsort-lab-a-free-online-tool-for-q-methodology/' };
const VERSION = '1.3.0', CITE_YEAR = 2026, DOI_DEFAULT = '';
const doi = () => CONF?.doi || DOI_DEFAULT;
function citeTexts() {
  const d = doi(), title = 'Qonsort Lab: Free online tool for Q methodology';
  const apa = `Hirkić, M. (${CITE_YEAR}). <i>${title}</i> (Version ${VERSION}) [Computer software]. ${d ? 'https://doi.org/' + d : 'https://qonsortlab.com'}`;
  const bib = `@software{hirkic_${CITE_YEAR}_qonsortlab,\n  author  = {Hirki{\\'c}, Muamer},\n  title   = {${title}},\n  year    = {${CITE_YEAR}},\n  version = {${VERSION}},\n  url     = {https://qonsortlab.com}${d ? `,\n  doi     = {${d}}` : ''}\n}`;
  return { apa, bib };
}
function citeBox(compact) {
  const { apa, bib } = citeTexts();
  return `<div class="cite"><p class="cite-apa" id="cite-apa">${apa}</p>
    <div class="row"><button class="btn sm" data-act="copycite" data-k="apa">${tr('Kopiraj (APA)', 'Copy (APA)')}</button><button class="btn sm" data-act="copycite" data-k="bib">${tr('Kopiraj BibTeX', 'Copy BibTeX')}</button></div>
    <pre class="cite-bib" hidden id="cite-bib">${esc(bib)}</pre>
    ${compact ? '' : `<p class="cap">${tr('Ako koristite Qonsort Lab u radu, navedite ga u metodologiji, npr. „Podaci su prikupljeni i analizirani u Qonsort Lab (Hirkić, ' + CITE_YEAR + ').“', 'If you use Qonsort Lab in a paper, cite it in your methods section, e.g. “Data were collected and analysed with Qonsort Lab (Hirkić, ' + CITE_YEAR + ').”')}</p>`}</div>`;
}
function socialLinks() {
  const cfg = { linkedin: CONF?.linkedin_url || SOCIAL_DEFAULT.linkedin };
  return [['linkedin', 'LinkedIn']].map(([k, l]) => cfg[k] ? `<a class="soc" href="${esc(cfg[k])}" target="_blank" rel="noopener">${l}</a>` : `<span class="soc" title="${tr('Uskoro', 'Coming soon')}">${l}</span>`).join('');
}
let heroRaf = 0;
addEventListener('scroll', () => { if (heroRaf) return; heroRaf = requestAnimationFrame(() => { heroRaf = 0; const a = document.querySelector('.hero .art'); if (!a) return; a.style.setProperty('--sp', Math.min(1, Math.max(0, scrollY / 320)).toFixed(3)); }); }, { passive: true });
function heroArt() {
  const g = [1, 2, 3, 4, 5, 4, 3, 2, 1];
  return `<div class="art" aria-hidden="true"><div class="mini">${g.map((n, c) => `<div class="mcol">${Array.from({ length: n }, (_, i) => `<i style="--d:${(c * 5 + i) * 14}ms;--o:${((c * 5 + i) / 44).toFixed(3)};--c:${tint(c - 4, 4)}"></i>`).join('')}<b>${sgn(c - 4)}</b></div>`).join('')}</div>
  <div class="art-cap"><span>${tr('Najmanje se slažem', 'Most disagree')}</span><span>${tr('Najviše se slažem', 'Most agree')}</span></div></div>`;
}

/* ---------- project ---------- */
async function openProject(pid) {
  if (!S.p || S.p.id !== pid) { loading(); try { S.p = await store.getProject(pid); if (S.p) await loadResponses(); } catch (e) { return errView(); }
    if (!S.p) { location.hash = ''; return; } normalizeProject(S.p); resetAnalysis(); await retentionCleanup(); S.tab = S.afterImport || (S.p.statements.length ? 'responses' : 'setup'); S.afterImport = null; S.res = null; S.an.flags = null; S.confirmDel = false; }
  renderProject();
}
function normalizeProject(p) { p.lang ||= 'bs'; p.minAge ??= 18; p.retentionMonths ??= 24; p.excluded ||= []; p.includedTests ||= []; p.analyses ||= []; return p; }
async function loadResponses() { const r = await store.listResponses(S.p.id); S.responses = r.done; S.started = r.started; }
const dday = t => new Date(t).toLocaleDateString(LANG === 'en' ? 'en-GB' : 'bs-BA', { day: 'numeric', month: 'long', year: 'numeric' });
const addMonths = (t, m) => { const d = new Date(t); d.setMonth(d.getMonth() + m); return d.getTime(); };
async function retentionCleanup() {
  const p = S.p, m = +p.retentionMonths; if (!m || API) return; // on the server the backend deletes
  const old = [...S.responses, ...S.started].filter(r => addMonths(r.submittedAt || r.lastAt || r.startedAt || Date.now(), m) < Date.now());
  for (const r of old) { try { await store.deleteResponse(r.uid, p.id); } catch (e) {} }
  if (old.length) { await loadResponses(); toast(tr(`Automatski obrisano ${old.length} zapisa starijih od ${m} mjeseci`, `Automatically deleted ${old.length} records older than ${m} months`)); }
}
const isIncluded = (p, r) => (r.test ? p.includedTests.includes(r.uid) : !p.excluded.includes(r.uid));
function sortProblem(p, r) {
  const sort = r.sort || {}, want = gridDesc(p).slice().sort((a, b) => a - b), got = p.statements.map(s => sort[s.id]);
  if (got.some(v => typeof v !== 'number')) return tr('nedostaju vrijednosti za neke izjave', 'values missing for some statements');
  if (isFree(p)) { if (got.some(v => Math.abs(v) > p.range || !Number.isInteger(v))) return tr('vrijednost je izvan raspona piramide', 'a value is outside the grid range'); if (new Set(got).size < 2) return tr('sve izjave su u istoj koloni', 'all statements are in the same column'); return ''; }
  const g = got.slice().sort((a, b) => a - b); if (g.some((v, i) => v !== want[i])) return tr('raspodjela ne odgovara piramidi', 'distribution does not match the grid');
  return '';
}
function renderProject() {
  S.view = 'project';
  const p = S.p, probs = projectProblems(p), url = surveyUrl(p.id);
  const TI = { setup: '<circle cx="9" cy="7" r="2.4"/><path d="M4 7h2.6M11.4 7H20"/><circle cx="15" cy="12" r="2.4"/><path d="M4 12h8.6M17.4 12H20"/><circle cx="8" cy="17" r="2.4"/><path d="M4 17h1.6M10.4 17H20"/>',
    responses: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="16.5" cy="9.5" r="2.6"/><path d="M15.6 14.2c2.4-.2 4.3 1.3 4.9 4.3"/>',
    analysis: '<path d="M4 20V4M4 20h16"/><circle cx="9" cy="14" r="1.6"/><circle cx="12.5" cy="10" r="1.6"/><circle cx="17" cy="7" r="1.6"/><circle cx="15" cy="14.5" r="1.6"/>',
    export: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 17v2.5h14V17"/>' };
  const tabs = [['setup', tr('Postavke', 'Setup'), tr('Izjave i piramida', 'Statements and grid')], ['responses', tr('Odgovori', 'Responses'), tr('Ko je učestvovao', 'Who took part'), S.responses.length], ['analysis', tr('Analiza', 'Analysis'), tr('Faktori i nizovi', 'Factors and arrays')], ['export', tr('Izvoz', 'Export'), tr('Excel, CSV, slike', 'Excel, CSV, figures')]];
  app.innerHTML = `<div class="wrap band ptop">
    <a class="back" href="#">← ${tr('Svi projekti', 'All studies')}</a>
    <div class="phead"><h1 id="ptitle">${esc(p.title)}</h1><span class="pill ${p.open ? 'on' : ''}">${p.open ? tr('Otvoreno za učesnike', 'Open to participants') : tr('Zatvoreno', 'Closed')}</span></div>
    <div class="linkbox"><label for="lnk">${tr('Link za učesnike', 'Participant link')}</label><div class="row nowrap lrow"><input id="lnk" readonly value="${esc(url)}"><button class="btn" data-act="copylink">${tr('Kopiraj', 'Copy')}</button><a class="btn ghost" href="#s-${p.id}">${tr('Probaj kao učesnik', 'Try as participant')}</a></div>
    ${!p.open ? `<small class="warn-t">${tr('Učesnici ne mogu pristupiti dok projekat ne otvorite u postavkama.', 'Participants cannot open it until you mark the study as open in Setup.')}</small>` : ''}${probs.length && p.open ? `<small class="warn-t">${esc(probs[0])}</small>` : ''}</div>
    <nav class="ptabs" role="tablist">${tabs.map(([k, l, d, n], i) => `<button role="tab" aria-selected="${S.tab === k}" data-act="tab" data-t="${k}" style="--k:${i}"><span class="pt-ico"><svg viewBox="0 0 24 24" aria-hidden="true">${TI[k]}</svg></span><span class="pt-tx"><b>${l}${n != null ? `<em class="pt-n">${n}</em>` : ''}</b><small>${d}</small></span></button>`).join('')}</nav></div>
    <div id="tabbody" class="wrap band tb"></div>`;
  ({ setup: renderSetup, responses: renderResponses, analysis: renderAnalysis, export: renderExport })[S.tab]();
}

function accessSection(p) {
  const codes = p.codes || [], used = new Set(S.responses.filter(r => r.submittedAt && r.access).map(r => r.access)), on = needCode(p);
  return `<section class="sec" id="accsec"><h2>${tr('Ko može učestvovati', 'Who can take part')}</h2>
    <div class="seg2" role="radiogroup"><label class="chk"><input type="radio" name="acc" data-acc="open" ${on ? '' : 'checked'}> <span><b>${tr('Svako s linkom', 'Anyone with the link')}</b><br><small class="muted">${tr('Najjednostavnije. Pogodno kad link dijelite u zatvorenoj grupi.', 'Simplest. Good when you share the link within a closed group.')}</small></span></label>
    <label class="chk"><input type="radio" name="acc" data-acc="codes" ${on ? 'checked' : ''}> <span><b>${tr('Samo sa šifrom', 'Only with a code')}</b><br><small class="muted">${tr('Svaki učesnik dobija svoju šifru ili lični link. Jedna šifra vrijedi za jedan odgovor.', 'Each participant gets their own code or personal link. One code is valid for one response.')}</small></span></label></div>
    ${on ? `<div class="row codegen"><label for="f-ncodes" class="sm">${tr('Broj novih šifri', 'Number of new codes')}</label><input id="f-ncodes" type="number" min="1" max="500" value="${codes.length ? 10 : 30}" style="max-width:100px"><button class="btn" data-act="gencodes">${tr('Napravi šifre', 'Create codes')}</button></div>
    ${codes.length ? `<p class="sm">${tr(`${codes.length} šifri, iskorišteno ${codes.filter(c => used.has(c)).length}.`, `${codes.length} codes, ${codes.filter(c => used.has(c)).length} used.`)}</p>
    <div class="codelist">${codes.map(c => `<span class="${used.has(c) ? 'used' : ''}" title="${used.has(c) ? tr('iskorištena', 'used') : ''}">${c}</span>`).join('')}</div>
    <div class="row"><button class="btn sm" data-act="copycodes">${tr('Kopiraj šifre', 'Copy codes')}</button><button class="btn sm" data-act="codescsv">${tr('Preuzmi šifre i lične linkove (CSV)', 'Download codes and personal links (CSV)')}</button>${codes.some(c => !used.has(c)) ? `<button class="btn ghost sm" data-act="delcodes">${S.confirmCodes ? tr('Potvrdi: ukloni neiskorištene', 'Confirm: remove unused') : tr('Ukloni neiskorištene', 'Remove unused')}</button>` : ''}</div>
    <small class="muted">${tr('Lični link već sadrži šifru, pa je učesnik ne mora upisivati. Šifre su vidljive samo vama.', 'A personal link already contains the code, so the participant does not have to type it. Only you can see the codes.')}${API ? '' : ' ' + tr('U ovoj probnoj verziji jednokratnost šifre provjerava samo vaš server.', 'In this preview, single use of a code is enforced only by the self-hosted server.')}</small>` : `<p class="warn-t sm">${tr('Napravite šifre prije nego što otvorite studiju.', 'Create codes before you open the study.')}</p>`}` : ''}
    ${API ? `<h3>${tr('Obavještenja', 'Notifications')}</h3><label class="chk"><input type="checkbox" data-f="notify" ${p.notify ? 'checked' : ''}> ${tr('Pošalji mi e-mail kad stigne novi odgovor (najviše jedan e-mail na sat)', 'E-mail me when a new response arrives (at most one e-mail per hour)')}</label>` : ''}
  </section>`;
}
function renderSetup() {
  const p = S.p, locked = S.responses.length > 0, v = vals(p);
  const qs = STD_Q().map(q => `<label class="chk"><input type="checkbox" data-qf="${q.key}" ${p.q[q.key] ? 'checked' : ''}> ${esc(q.text)}</label>`).join('');
  const custom = p.custom.map((c, i) => `<div class="cq"><div class="cq-row"><input aria-label="${tr('Tekst pitanja', 'Question text')}" data-cq="${i}" data-cf="text" value="${esc(c.text)}" placeholder="${tr('Tekst pitanja', 'Question text')}">
    <select aria-label="${tr('Vrsta odgovora', 'Answer type')}" data-cq="${i}" data-cf="type">${[['short', tr('Kratak tekst', 'Short text')], ['long', tr('Duži tekst', 'Long text')], ['choice', tr('Izbor jedne opcije', 'Single choice')]].map(([k, l]) => `<option value="${k}" ${c.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <button class="btn ghost sm" data-act="delq" data-i="${i}">${tr('Ukloni', 'Remove')}</button></div>
    ${c.type === 'choice' ? `<input aria-label="${tr('Opcije', 'Options')}" data-cq="${i}" data-cf="options" value="${esc(c.options || '')}" placeholder="${tr('Opcije odvojene zarezom', 'Options, separated by commas')}">` : ''}
    <label class="chk sm"><input type="checkbox" data-cq="${i}" data-cf="req" ${c.req ? 'checked' : ''}> ${tr('Obavezno pitanje', 'Required')}</label></div>`).join('');
  $('#tabbody').innerHTML = `<div class="setup">
  <section class="sec"><h2>${tr('Osnovno', 'Basics')}</h2>
    <div class="field"><label for="f-title">${tr('Naziv istraživanja', 'Study title')}</label><input id="f-title" data-f="title" value="${esc(p.title)}"></div>
    <div class="field"><label for="f-lang">${tr('Jezik za učesnike', 'Participant language')}</label><select id="f-lang" data-f="lang"><option value="bs" ${p.lang === 'bs' ? 'selected' : ''}>Bosanski / Hrvatski / Srpski</option><option value="en" ${p.lang === 'en' ? 'selected' : ''}>English</option></select>
      <small class="muted">${tr('Sučelje za učesnike otvara se na ovom jeziku; učesnik ga može promijeniti. Izjave, uvod i pristanak prikazuju se onako kako ih vi napišete.', 'The participant interface opens in this language and participants can switch. Your statements, intro and consent text are shown exactly as you write them.')}</small></div>
    <div class="field"><label for="f-intro">${tr('Uvod za učesnike', 'Introduction for participants')}</label><textarea id="f-intro" data-f="intro" rows="3" placeholder="${tr('Kratko objasnite o čemu je istraživanje.', 'Briefly explain what the study is about.')}">${esc(p.intro)}</textarea></div>
    <div class="field"><label for="f-cons">${tr('Informisani pristanak', 'Informed consent')}</label><textarea id="f-cons" data-f="consent" rows="9">${esc(p.consent)}</textarea>
      <div class="row"><button class="btn sm" data-act="tpl" data-l="bs">${tr('Predložak na BHS', 'BHS template')}</button><button class="btn sm" data-act="tpl" data-l="en">${tr('Predložak na engleskom', 'English template')}</button></div>
      <small class="muted">${tr('Učesnik mora označiti da pristaje prije početka. Uz svaki odgovor čuvaju se vrijeme pristanka, tačan tekst koji je učesnik vidio i njegov SHA-256 otisak. Prilagodite tekst zahtjevima vaše etičke komisije.', 'Participants must tick consent before starting. Each response stores the consent time, the exact text the participant saw and its SHA-256 fingerprint. Adapt the text to your ethics committee’s requirements.')}</small></div>
    <div class="field"><label for="f-age">${tr('Minimalna dob učesnika', 'Minimum participant age')}</label><input id="f-age" type="number" min="0" max="99" style="max-width:120px" data-f="minAge" value="${p.minAge ?? 18}">
      <small class="muted">${tr('Učesnik mora posebno potvrditi da ima barem ovoliko godina. Upišite 0 da isključite provjeru.', 'Participants must separately confirm they are at least this old. Enter 0 to turn the check off.')}</small></div>
    <div class="field"><label for="f-ret">${tr('Automatsko brisanje odgovora', 'Automatic deletion of responses')}</label><select id="f-ret" data-f="retentionMonths">${[6, 12, 24, 36, 60].map(m => `<option value="${m}" ${+p.retentionMonths === m ? 'selected' : ''}>${tr(`${m} mjeseci nakon predaje`, `${m} months after submission`)}</option>`).join('')}</select>
      <small class="muted">${tr('Sistem sam briše odgovore i zapise o odustajanju kad istekne rok. To je pomoć, a ne zamjena za vašu obavezu: kao istraživač vi odgovarate za brisanje podataka u skladu s pristankom, etičkim odobrenjem i zakonom, uključujući kopije koje ste preuzeli na svoj računar. Provjerite da tekst pristanka navodi isti rok.', 'The system deletes responses and dropout records when the period ends. This is a help, not a substitute for your duty: as the researcher you are responsible for deleting data in line with the consent, ethics approval and the law, including copies you downloaded. Make sure the consent text states the same period.')}</small>
      ${p.consent && !p.consent.includes(String(p.retentionMonths)) ? `<small class="warn-t">${tr('Tekst pristanka možda ne navodi odabrani rok.', 'The consent text may not mention the selected period.')}</small>` : ''}</div>
  </section>
  <section class="sec"><h2>Q-set</h2>
    <div class="field"><label>${tr('Izjave', 'Statements')} <span class="muted" id="stcount">(${p.statements.length})</span></label>
    ${stEditor(p, locked)}</div>
    ${locked ? `<small class="warn-t">${tr('Izjave i piramida su zaključane jer postoje odgovori. Promjena bi poremetila već prikupljene sortove.', 'Statements and grid are locked because responses exist; changing them would corrupt the collected sorts.')}</small>` : ''}</div>
    <div class="field"><label for="f-ins">${tr('Uputa za sortiranje', 'Condition of instruction')}</label><input id="f-ins" data-f="instruction" value="${esc(p.instruction)}"></div>
    <div class="two"><div class="field"><label for="f-l">${tr('Oznaka lijevog kraja', 'Left pole label')}</label><input id="f-l" data-f="leftLabel" value="${esc(p.leftLabel)}"></div>
    <div class="field"><label for="f-r">${tr('Oznaka desnog kraja', 'Right pole label')}</label><input id="f-r" data-f="rightLabel" value="${esc(p.rightLabel)}"></div></div>
  </section>
  <section class="sec"><h2>${tr('Piramida', 'Sorting grid')}</h2>
    <div class="seg2" role="radiogroup" aria-label="${tr('Raspodjela', 'Distribution')}"><label class="chk"><input type="radio" name="dist" data-dist="forced" ${isFree(p) ? '' : 'checked'} ${locked ? 'disabled' : ''}> <span><b>${tr('Forsirana raspodjela', 'Forced distribution')}</b><br><small class="muted">${tr('Učesnik popunjava tačno ova polja. Standard u Q metodologiji.', 'The participant fills exactly these slots. The standard in Q methodology.')}</small></span></label>
    <label class="chk"><input type="radio" name="dist" data-dist="free" ${isFree(p) ? 'checked' : ''} ${locked ? 'disabled' : ''}> <span><b>${tr('Slobodna raspodjela', 'Free distribution')}</b><br><small class="muted">${tr('Piramida je samo prijedlog: učesnik u kolonu može staviti više ili manje izjava.', 'The grid is only a suggestion: the participant may put more or fewer statements in a column.')}</small></span></label></div>
    ${isFree(p) ? `<p class="muted sm">${tr('Kod slobodne raspodjele piramida ispod služi i za faktorske nizove (kao argument distribution u qmethodu). Tumačite prvenstveno z-vrijednosti.', 'With free distribution, the grid below is also used for the factor arrays (as the distribution argument in qmethod). Interpret mainly the z-scores.')}${locked ? ' ' + tr('Oblik piramide možete mijenjati i nakon prikupljenih odgovora; to mijenja samo faktorske nizove.', 'You can change the grid shape even after responses are in; this only changes the factor arrays.') : ''}</p>` : ''}
    <div class="row"><div class="field"><label for="f-range">${tr('Raspon', 'Range')}</label><select id="f-range" data-act-change="range" ${locked ? 'disabled' : ''}>${[2, 3, 4, 5, 6].map(r => `<option value="${r}" ${p.range === r ? 'selected' : ''}>−${r} ${tr('do', 'to')} +${r}</option>`).join('')}</select></div>
    <button class="btn" data-act="suggest" ${locked && !isFree(p) ? 'disabled' : ''}></button></div>
    <div class="gedit">${v.map((x, c) => `<div class="gcol"><div class="gbar" style="height:${p.grid[c] * 12}px;background:${tint(x, p.range)}"></div><input type="number" min="1" max="20" aria-label="${tr('Broj polja u koloni', 'Slots in column')} ${sgn(x)}" data-g="${c}" value="${p.grid[c]}" ${locked && !isFree(p) ? 'disabled' : ''}><b>${sgn(x)}</b></div>`).join('')}</div>
    <p id="gstat" class="gstat"></p>
  </section>
  <section class="sec"><h2>${tr('Pitanja nakon sortiranja', 'Post-sort questions')}</h2>
    <p class="muted">${tr('Ovaj dio zamjenjuje kratki intervju nakon sortiranja.', 'This part stands in for the short post-sort interview.')}</p>
    <div class="field"><label for="f-ext">${tr('Komentari na izjave na krajevima piramide', 'Comments on statements at the ends of the grid')}</label><select id="f-ext" data-qf="ext">
      <option value="0" ${p.q.ext == 0 ? 'selected' : ''}>${tr('Bez komentara na izjave', 'No statement comments')}</option><option value="1" ${p.q.ext == 1 ? 'selected' : ''}>${tr('Krajnje kolone', 'Outermost columns')} (${sgn(-p.range)}, ${sgn(p.range)})</option><option value="2" ${p.q.ext == 2 ? 'selected' : ''}>${tr('Dvije krajnje kolone sa svake strane', 'Two outer columns on each side')}</option></select></div>
    ${qs}
    <h3>${tr('Demografija (neobavezna za učesnike)', 'Demographics (optional for participants)')}</h3>
    <label class="chk"><input type="checkbox" data-qf="age" ${p.q.age ? 'checked' : ''}> ${tr('Starosna grupa', 'Age group')}</label>
    <label class="chk"><input type="checkbox" data-qf="gender" ${p.q.gender ? 'checked' : ''}> ${tr('Spol', 'Gender')}</label>
    <h3>${tr('Vlastita pitanja', 'Your own questions')}</h3>${custom || `<p class="muted">${tr('Nema vlastitih pitanja.', 'No custom questions yet.')}</p>`}
    <button class="btn" data-act="addq">${tr('Dodaj pitanje', 'Add question')}</button>
  </section>
  ${accessSection(p)}
  <section class="sec savebar"><label class="chk"><input type="checkbox" data-f="open" ${p.open ? 'checked' : ''}> ${tr('Otvoreno za učesnike', 'Open to participants')}</label>
    <div class="row"><span id="savest" class="savest saved">${tr('Sve promjene su sačuvane', 'All changes saved')}</span>
    <button class="btn" data-act="dup">${tr('Kopiraj studiju', 'Copy study')}</button><button class="btn danger" data-act="del">${S.confirmDel ? tr('Potvrdi brisanje projekta', 'Confirm: delete study') : tr('Obriši projekat', 'Delete study')}</button></div></section>
    <p id="openwarn" class="warn-t"></p></div>`;
  updateSetupStatus();
}
let saveT = null, saving = false, saveAgain = false;
function setSaveStatus(st) { const el = $('#savest'); if (!el) return; el.className = 'savest ' + st;
  el.textContent = { pending: tr('Čuvam…', 'Saving…'), saved: tr('Sve promjene su sačuvane', 'All changes saved'), error: tr('Promjene nisu sačuvane. Provjerite vezu, pokušavam ponovo.', 'Changes not saved. Check your connection, retrying.'), locked: tr('Izjave i piramida se ne mogu mijenjati jer postoje odgovori.', 'Statements and grid cannot change because responses exist.') }[st]; }
function markDirty() { S.dirty = true; setSaveStatus('pending'); clearTimeout(saveT); saveT = setTimeout(autoSave, 800); }
async function autoSave() {
  saveT = null; if (!S.p || !S.dirty) return; if (saving) { saveAgain = true; return; }
  saving = true; S.dirty = false;
  try { await store.saveProject(S.p); setSaveStatus(S.dirty ? 'pending' : 'saved'); }
  catch (e) { S.dirty = true; setSaveStatus(e?.code === 'locked' ? 'locked' : 'error'); if (e?.code !== 'locked') saveT = setTimeout(autoSave, 5000); }
  saving = false; if (saveAgain) { saveAgain = false; autoSave(); }
}
function flushSave() { if (saveT) { clearTimeout(saveT); autoSave(); } }
window.addEventListener('beforeunload', e => { if (S.dirty) { flushSave(); e.preventDefault(); e.returnValue = ''; } });
function stEditor(p, locked) {
  if (!S.stEdit || S.stEdit.pid !== p.id) S.stEdit = { pid: p.id, list: p.statements.map(x => x.text) };
  if (!S.stEdit.list.length && !locked) S.stEdit.list = [''];
  if (locked) return `<ol class="stlist ro">${p.statements.map(x => `<li><span class="stn"></span><span class="sttx">${esc(x.text)}</span></li>`).join('')}</ol>`;
  return `<ol class="stlist" id="stlist">${stRows()}</ol>
    <div class="row stbar"><button class="btn sm" data-act="stadd">+ ${tr('Dodaj izjavu', 'Add statement')}</button><button class="btn sm ghost" data-act="stbulk">${tr('Zalijepi više odjednom', 'Paste several at once')}</button></div>
    <div class="stbulk" id="stbulk" hidden><textarea id="f-stbulk" rows="6" placeholder="${tr('Zalijepite izjave iz Worda ili Excela, svaku u novi red. Dodaju se na kraj liste.', 'Paste statements from Word or Excel, one per line. They are added to the end of the list.')}"></textarea>
    <div class="row"><button class="btn sm pri" data-act="stbulkadd">${tr('Dodaj na listu', 'Add to the list')}</button><button class="btn sm ghost" data-act="stbulk">${tr('Zatvori', 'Close')}</button></div></div>
    <small class="muted">${tr('Enter dodaje novu izjavu ispod, a Backspace u praznom polju je briše.', 'Enter adds a new statement below; Backspace in an empty field removes it.')}</small>`;
}
const stRows = () => S.stEdit.list.map((t, i) => `<li class="strow"><span class="stn">${i + 1}</span><textarea class="stin" rows="1" data-sti="${i}" placeholder="${tr('Upišite izjavu…', 'Type a statement…')}">${esc(t)}</textarea><button class="stdel" data-act="stdel" data-i="${i}" aria-label="${tr('Obriši izjavu', 'Delete statement')} ${i + 1}" title="${tr('Obriši', 'Delete')}">×</button></li>`).join('');
function stSync() { S.p.statements = S.stEdit.list.map(x => x.trim()).filter(Boolean).map((x, i) => ({ id: 's' + (i + 1), text: x })); updateSetupStatus(); markDirty(); }
function stRedraw(focus, caretEnd) { const ol = $('#stlist'); if (!ol) return; ol.innerHTML = stRows(); ol.querySelectorAll('.stin').forEach(stGrow);
  if (focus != null) { const el = ol.querySelector(`[data-sti="${focus}"]`); if (el) { el.focus(); const n = caretEnd ? el.value.length : 0; el.setSelectionRange(n, n); } } }
const stGrow = el => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; };
function updateSetupStatus() {
  const p = S.p, probs = projectProblems(p), el = $('#gstat'); if (!el) return;
  el.className = 'gstat ' + (probs.length ? 'bad' : 'good');
  el.textContent = probs.length ? probs.join(' ') : tr(`Piramida ima ${gridSum(p)} polja za ${p.statements.length} izjava.`, `The grid has ${gridSum(p)} slots for ${p.statements.length} statements.`);
  const c = $('#stcount'); if (c) c.textContent = `(${p.statements.length})`;
  const b = $('[data-act="suggest"]'); if (b) b.textContent = tr(`Predloži raspodjelu za ${p.statements.length} izjava`, `Suggest a distribution for ${p.statements.length} statements`);
  $$('.gbar').forEach((g, i) => (g.style.height = (p.grid[i] || 0) * 12 + 'px'));
  const ow = $('#openwarn'); if (ow) ow.textContent = p.open && probs.length ? tr('Projekat je označen kao otvoren, ali učesnici ga ne mogu popuniti dok ne riješite: ', 'The study is marked open, but participants cannot take it until you fix: ') + probs[0] : '';
}

function renderResponses() {
  const p = S.p, rs = S.responses, started = S.started || [];
  const steps = { presort: tr('razvrstavanje', 'pre-sort'), grid: tr('piramida', 'grid'), comments: tr('komentari', 'comments') };
  const realDone = rs.filter(r => !r.test && !r.imported).length, nImp = rs.filter(r => r.imported).length, impbar = `<div class="row between impbar"><span class="muted sm">${nImp ? tr(`Uvezenih sortova: ${nImp}`, `Imported sorts: ${nImp}`) : tr('Imate sortove s papira ili iz drugog programa?', 'Have sorts from paper or another program?')}</span><a class="btn sm" href="#import-${p.id}">${tr('Uvezi iz Excela ili CSV-a', 'Import from Excel or CSV')}</a></div>`, realStarted = started.filter(r => !r.test), total = realDone + realStarted.length;
  const byStep = Object.keys(steps).map(k => `${steps[k]}: ${realStarted.filter(r => r.step === k).length}`).join(' · ');
  const funnel = `<div class="stats"><div><b>${total}</b><span>${tr('započelo (dalo pristanak)', 'started (gave consent)')}</span></div><div><b>${realDone}</b><span>${tr('završilo', 'completed')}</span></div><div><b>${realStarted.length}</b><span>${tr('nije završilo', 'did not finish')}${realStarted.length ? `. ${tr('Zadnji korak', 'Last step')}: ${byStep}` : ''}</span></div><div><b>${total ? Math.round((100 * realDone) / total) : 0}%</b><span>${tr('stopa završavanja', 'completion rate')}</span></div></div>
  <p class="cap">${tr('Za nezavršene se bilježi samo vrijeme početka i zadnji dostignuti korak, bez odgovora. Ko ne da pristanak, ne bilježi se. Probni prolazi nisu uračunati.', 'For unfinished attempts only the start time and last step reached are stored, never answers. People who do not consent are not recorded. Test runs are not counted.')}</p>`;
  if (!rs.length) { $('#tabbody').innerHTML = funnel + impbar + `<p class="muted">${tr('Još nema predanih odgovora. Podijelite link ili kliknite „Probaj kao učesnik“ da prođete kroz cijeli tok.', 'No submitted responses yet. Share the link, or click “Try as participant” to walk through the whole flow.')}</p><button class="btn" data-act="refresh">${tr('Osvježi', 'Refresh')}</button>`; return; }
  const st = Object.fromEntries(p.statements.map(s => [s.id, s])), tests = rs.filter(r => r.test).length, bad = rs.filter(r => sortProblem(p, r));
  const rows = rs.map((r, i) => { const inc = isIncluded(p, r), prob = sortProblem(p, r), nc = Object.values(r.comments || {}).filter(x => x && x.trim()).length + Object.values(r.answers || {}).filter(x => x && String(x).trim()).length;
    return `<tr class="${r.test ? 'testrow' : ''}"><td>U${String(i + 1).padStart(2, '0')}</td><td><code>${esc(r.code)}</code>${r.access ? ` <span class="pill" title="${tr('Šifra za učešće', 'Participant code')}">${esc(r.access)}</span>` : ''}${r.test ? ` <span class="pill warnp">${tr('proba', 'test')}</span>` : ''}${r.imported ? ` <span class="pill" title="${esc(r.imported.file || '')}">${tr('uvezeno', 'imported')}</span>` : ''}${prob ? ` <span class="pill warnp">${tr('neispravan', 'invalid')}</span>` : ''}</td><td>${dt(r.submittedAt)}</td><td class="num">${r.imported ? '–' : Math.max(1, Math.round((r.submittedAt - r.startedAt) / 60000)) + ' min'}</td><td class="num">${nc}</td>
    <td>${prob ? `<span class="warn-t sm">${esc(prob)}</span>` : `<label class="chk sm"><input type="checkbox" data-act="excl" data-u="${esc(r.uid)}" data-test="${r.test ? 1 : ''}" ${inc ? 'checked' : ''}> ${tr('u analizi', 'in analysis')}</label>`}</td>
    <td><button class="btn ghost sm danger" data-act="delresp" data-u="${esc(r.uid)}">${S.confirmResp === r.uid ? tr('Potvrdi brisanje', 'Confirm delete') : tr('Obriši', 'Delete')}</button></td></tr>
    <tr class="det"><td colspan="7"><details><summary>${tr('Sort i komentari', 'Sort and comments')}</summary>${responseDetail(r, st)}</details></td></tr>`; }).join('');
  const oldest = rs.reduce((m, r) => Math.min(m, r.submittedAt), Infinity), m = +p.retentionMonths;
  $('#tabbody').innerHTML = funnel + impbar + (tests ? `<p class="note">${tr(`<b>${tests} probni odgovor(a)</b> (vaši vlastiti prolazi kroz anketu) automatski su isključeni iz analize i izvoza. Uključite ih samo ako ste sigurni da su pravi podaci.`, `<b>${tests} test response(s)</b> (your own runs through the survey) are automatically excluded from analysis and export. Include them only if you are sure they are real data.`)}</p>` : '')
  + (bad.length ? `<p class="note warnnote">${tr(`${bad.length} odgovor(a) ne odgovara piramidi projekta i ne ulazi u analizu: `, `${bad.length} response(s) do not match the study grid and are left out of the analysis: `)}${bad.map(r => 'U' + String(rs.indexOf(r) + 1).padStart(2, '0')).join(', ')}.</p>` : '')
  + `<div class="row between"><p class="muted">${tr('Isključeni odgovori ostaju sačuvani, ali ne ulaze u analizu ni izvoz. Brisanje je trajno. Koristite ga kad učesnik povuče pristanak (javi vam svoju šifru).', 'Excluded responses stay saved but are left out of analysis and export. Deleting is permanent. Use it when a participant withdraws consent (they send you their code).')}${m && isFinite(oldest) ? ' ' + tr(`Najstariji odgovor biće automatski obrisan ${dday(addMonths(oldest, m))}.`, `The oldest response will be deleted automatically on ${dday(addMonths(oldest, m))}.`) : ''}</p><button class="btn" data-act="refresh">${tr('Osvježi', 'Refresh')}</button></div>
  <table class="tbl stack resp"><thead><tr><th>${tr('Učesnik', 'Participant')}</th><th>${tr('Šifra', 'Code')}</th><th>${tr('Predano', 'Submitted')}</th><th class="num">${tr('Trajanje', 'Duration')}</th><th class="num">${tr('Odgovori na pitanja', 'Answers')}</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
}
function responseDetail(r, st) {
  const p = S.p, v = vals(p);
  const cols = v.map(x => `<div class="dcol"><b>${sgn(x)}</b>${p.statements.filter(s => r.sort[s.id] === x).map(s => `<span title="${esc(s.text)}">${s.id.slice(1)}</span>`).join('')}</div>`).join('');
  const com = Object.entries(r.comments || {}).filter(([, t]) => t && t.trim()).map(([sid, t]) => `<li><b>${sgn(r.sort[sid])} · ${esc(st[sid]?.text)}</b><br>${esc(t)}</li>`).join('');
  const ans = allQuestions(p).filter(q => r.answers?.[q.id]).map(q => `<li><b>${esc(q.text)}</b><br>${esc(r.answers[q.id])}</li>`).join('');
  const cons = r.consent ? `<p class="sm muted">${tr('Pristanak', 'Consent')}: ${dt(r.consent.at)}${r.consent.minAge ? ' · ' + tr('dob potvrđena', 'age confirmed') + ` (${r.consent.minAge}+)` : ''} · SHA-256 <code>${esc((r.consent.sha256 || '').slice(0, 12))}…</code></p>` : '';
  return `${cons}<div class="dgrid">${cols}</div><ul class="clist">${com}${ans}</ul>`;
}
function allQuestions(p) {
  const q = STD_Q().filter(x => p.q[x.key]).map(x => ({ id: x.key, text: x.text, type: 'long' }));
  if (p.q.age) q.push({ id: 'age', text: tr('Starosna grupa', 'Age group'), type: 'choice', opts: AGES() });
  if (p.q.gender) q.push({ id: 'gender', text: tr('Spol', 'Gender'), type: 'choice', opts: GENDERS() });
  for (const c of p.custom) if (c.text.trim()) q.push({ id: c.id, text: c.text, type: c.type, opts: c.type === 'choice' ? String(c.options || '').split(',').map(s => s.trim()).filter(Boolean) : null, req: c.req });
  return q;
}

/* ---------- analysis ---------- */
function seeded(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function simulate(p) {
  let h = 0; for (const c of p.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = seeded(h), g = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const N = p.statements.length, desc = gridDesc(p), vps = [0, 1, 2].map(() => Array.from({ length: N }, g));
  return Array.from({ length: 18 }, (_, i) => { const vp = vps[i % 3], sg = i === 16 ? -1 : 1, lat = vp.map(x => sg * 0.85 * x + 0.5 * g()), o = lat.map((_, k) => k).sort((a, b) => lat[b] - lat[a]), s = Array(N); o.forEach((k, r) => (s[k] = desc[r]));
    return { label: 'SIM' + String(i + 1).padStart(2, '0'), x: s, sim: true }; });
}
function dataset() {
  const p = S.p, out = [];
  S.responses.forEach((r, i) => { if (!isIncluded(p, r) || sortProblem(p, r)) return; const x = p.statements.map(s => r.sort[s.id]);
    out.push({ label: 'U' + String(i + 1).padStart(2, '0'), x, r }); });
  if (S.an.sim) out.push(...simulate(p));
  return out;
}
function compute() {
  const ds = dataset(), a = S.an;
  if (ds.length < 3) { S.res = null; return ds; }
  a.k = Math.max(1, Math.min(a.k, Math.min(7, ds.length - 1)));
  try { S.res = QS.run(ds.map(d => d.x), { method: a.method, k: a.k, rot: a.rot, manual: a.manual, flags: a.flags, bipolar: a.bipolar, orient: a.orient ? 'positive' : 'qmethod', gridDesc: gridDesc(S.p) }); S.res.ds = ds; a.flags = S.res.flags.map(r => r.slice()); }
  catch (e) { console.error(e); S.res = null; }
  return ds;
}
const STARS = ['', '*', '**', '***', '****'];
const pTxt = l => ['', 'p&lt;.05', 'p&lt;.01', 'p&lt;.001', 'p&lt;.000001'][l];
const aColor = A => FC[A.j % FC.length];
function resetAnalysis() { S.an.flags = null; S.an.manual = []; S.an.loaded = null; }
function renderAnalysis() {
  killCharts();
  const a = S.an; const ds = compute(), R = S.res;
  const controls = `<div class="controls">
    <div class="field"><label for="a-m">${tr('Ekstrakcija', 'Extraction')}</label><select id="a-m" data-an="method"><option value="pca" ${a.method === 'pca' ? 'selected' : ''}>${tr('Glavne komponente (PCA)', 'Principal components (PCA)')}</option><option value="centroid" ${a.method === 'centroid' ? 'selected' : ''}>${tr('Centroidna (Brown)', 'Centroid (Brown)')}</option></select></div>
    <div class="field"><label for="a-k">${tr('Broj faktora', 'Factors')}</label><select id="a-k" data-an="k">${Array.from({ length: Math.max(1, Math.min(7, ds.length - 1)) }, (_, i) => `<option ${a.k === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></div>
    <div class="field"><label for="a-r">${tr('Rotacija', 'Rotation')}</label><select id="a-r" data-an="rot"><option value="varimax" ${a.rot === 'varimax' ? 'selected' : ''}>Varimax</option><option value="none" ${a.rot === 'none' ? 'selected' : ''}>${tr('Bez (samo ručna)', 'None (manual only)')}</option></select></div>
    <div class="field"><label for="a-b">${tr('Negativna opterećenja', 'Negative loadings')}</label><select id="a-b" data-an="bipolar"><option value="merge" ${a.bipolar === 'merge' ? 'selected' : ''}>${tr('U istom nizu, obrnuto (kao qmethod)', 'Same array, reversed (as qmethod)')}</option><option value="split" ${a.bipolar === 'split' ? 'selected' : ''}>${tr('Poseban niz za negativni pol', 'Separate array for the negative pole')}</option></select></div>
    ${a.method === 'centroid' ? `<label class="chk"><input type="checkbox" data-an="orient" ${a.orient ? 'checked' : ''}> ${tr('Okreni faktore tako da većina opterećenja bude pozitivna (odstupa od qmethoda)', 'Orient factors so most loadings are positive (differs from qmethod)')}</label>` : ''}
    <label class="chk"><input type="checkbox" data-an="sim" ${a.sim ? 'checked' : ''}> ${tr('Dodaj 18 simuliranih učesnika', 'Add 18 simulated participants')}</label></div>`;
  if (!R) { $('#tabbody').innerHTML = controls + savedBox() + `<p class="lead">${tr(`Za analizu su potrebna barem 3 kompletna sorta (sada: ${ds.length}). Da vidite kako analiza izgleda, uključite simulirane učesnike.`, `Analysis needs at least 3 complete sorts (now: ${ds.length}). To see how it looks, switch on the simulated participants.`)}</p>`; return; }
  const k = R.k, A = R.A, saved = savedBox();
  const negInfo = a.bipolar === 'merge' ? A.filter(x => x.neg).map(x => `${x.key} (${x.neg})`) : [];
  const sumRow = `<div class="stats"><div><b>${R.n}</b><span>${tr('Q-sortova', 'Q-sorts')}${a.sim ? tr(' (uklj. simulirane)', ' (incl. simulated)') : ''}</span></div><div><b>${R.N}</b><span>${tr('izjava', 'statements')}</span></div><div><b>${fmt(R.expl.reduce((s, x) => s + x, 0), 0)}%</b><span>${tr('objašnjene varijanse', 'variance explained')}</span></div><div><b>±${fmt(R.crit, 2)}</b><span>${tr('prag značajnog opterećenja, p&lt;.05', 'significant loading, p&lt;.05')} (±${fmt(R.crit01, 2)} p&lt;.01)</span></div></div>`;
  const ftab = `<table class="tbl"><thead><tr><th>${tr('Faktor', 'Factor')}</th><th class="num">${tr('Svojstvena vr. (nerot.)', 'Eigenvalue (unrot.)')}</th><th>Humphrey</th><th class="num">${tr('Zbir kv. opterećenja', 'SS loadings')}</th><th class="num">${tr('Varijansa', 'Variance')}</th></tr></thead><tbody>
    ${R.unrot.map((u, j) => `<tr><td><span class="fdot" style="background:${FC[j]}"></span>F${j + 1}</td><td class="num">${fmt(u.ev)}${u.ev < 1 ? ' <span class="warn-t">&lt;1</span>' : ''}</td><td>${u.humphrey ? tr('zadovoljeno', 'met') : `<span class="warn-t">${tr('nije', 'not met')}</span>`}</td><td class="num">${fmt(R.ss[j])}</td><td class="num">${fmt(R.expl[j], 1)}%</td></tr>`).join('')}</tbody></table>
    <table class="tbl"><thead><tr><th>${tr('Faktorski niz', 'Factor array')}</th><th class="num">${tr('Označenih sortova', 'Defining sorts')}</th><th class="num">${tr('Kompozitna pouzdanost', 'Composite reliability')}</th><th class="num">${tr('SE z-vrijednosti', 'SE of z-scores')}</th></tr></thead><tbody>
    ${A.map(x => `<tr><td><span class="fdot" style="background:${aColor(x)}"></span>${x.key}</td><td class="num">${x.n}</td><td class="num">${fmt(x.rel)}</td><td class="num">${fmt(x.se)}</td></tr>`).join('') || `<tr><td colspan="4" class="muted">${tr('Nijedan faktor nema označenih sortova.', 'No factor has flagged sorts.')}</td></tr>`}</tbody></table>
    <p class="cap">${tr('Svojstvena vrijednost i Humphreyjevo pravilo odnose se na nerotirane faktore; zbir kvadrata opterećenja i varijansa na konačne. Pouzdanost: 0,8·p / (1 + (p−1)·0,8).', 'Eigenvalue and Humphrey’s rule refer to unrotated factors; SS loadings and variance to the final solution. Reliability: 0.8·p / (1 + (p−1)·0.8).')}</p>`;
  const ltab = `<table class="tbl load"><thead><tr><th>Sort</th>${Array.from({ length: k }, (_, j) => `<th class="num">F${j + 1}</th>`).join('')}<th class="num">h²</th></tr></thead><tbody>
    ${R.ds.map((d, i) => `<tr><td>${d.label}</td>${R.L[i].map((x, j) => `<td class="num lc ${a.flags[i][j] ? 'fl' : ''}" data-act="flag" data-i="${i}" data-j="${j}" style="background:${Math.abs(x) >= R.crit ? `color-mix(in srgb, ${x > 0 ? 'var(--pos)' : 'var(--neg)'} ${Math.round(Math.abs(x) * 42)}%, transparent)` : 'transparent'}" title="${tr('Klikni za označavanje', 'Click to flag')}">${fmt(x)}</td>`).join('')}<td class="num muted">${fmt(R.h2[i])}</td></tr>`).join('')}</tbody></table>`;
  const opts = Array.from({ length: k }, (_, j) => j), fx = Math.min(a.fx, k - 1), fy = Math.min(a.fy, k - 1);
  const rotUI = k < 2 ? '' : `<div class="rotbox"><h3>${tr('Ručna (judgmental) rotacija', 'Manual (judgmental) rotation')}</h3>
    <p class="muted sm">${tr(`Okreće par osi F${fx + 1}-F${fy + 1} prikazan na grafikonu. Pozitivan ugao okreće osi suprotno od kazaljke na satu, pa se tačke pomjeraju u smjeru kazaljke. Primjenjuje se nakon odabrane rotacije; označavanje se nakon svake rotacije vraća na automatsko.`, `Rotates the F${fx + 1}-F${fy + 1} axis pair shown in the plot. A positive angle turns the axes counter-clockwise, so points move clockwise. Applied after the selected rotation; flags reset to automatic after each turn.`)}</p>
    ${fx === fy ? `<p class="warn-t sm">${tr('Odaberite dva različita faktora.', 'Choose two different factors.')}</p>` : `<div class="row rot">${[-10, -5, -1, 1, 5, 10].map(d => `<button class="btn sm" data-act="rot" data-d="${d}">${d > 0 ? '+' : '−'}${Math.abs(d)}°</button>`).join('')}
    <input type="number" step="0.5" id="rotdeg" aria-label="${tr('Ugao u stepenima', 'Angle in degrees')}" value="" placeholder="°"><button class="btn sm" data-act="rotin">${tr('Rotiraj', 'Rotate')}</button></div>`}
    ${a.manual.length ? `<p class="sm">${tr('Primijenjeno', 'Applied')}: ${a.manual.map(m => `F${m.p + 1}-F${m.q + 1} ${m.deg > 0 ? '+' : ''}${m.deg}°`).join(', ')}</p><div class="row"><button class="btn sm" data-act="rotundo">${tr('Poništi zadnju', 'Undo last')}</button><button class="btn sm ghost" data-act="rotclear">${tr('Poništi sve', 'Clear all')}</button></div>` : ''}</div>`;
  const ai = Math.min(a.arr, Math.max(0, A.length - 1)), ci = Math.min(a.crib || 0, Math.max(0, A.length - 1));
  $('#tabbody').innerHTML = controls + saved + sumRow + (negInfo.length ? `<p class="note">${tr(`Sortovi s negativnim opterećenjem ulaze u niz obrnuto: ${negInfo.join(', ')}. Ako predstavljaju suprotno gledište, odaberite „Poseban niz za negativni pol“.`, `Negatively loading sorts enter the array reversed: ${negInfo.join(', ')}. If they represent an opposite viewpoint, choose “Separate array for the negative pole”.`)}</p>` : '') + `
  <section class="sec"><h2>${tr('Broj faktora', 'How many factors')}</h2><div class="split"><div><div class="fig" id="scree"></div><p class="cap">${tr('Svojstvene vrijednosti korelacione matrice. Isprekidana linija: Kaiserov kriterij (1,0).', 'Eigenvalues of the correlation matrix. Dashed line: Kaiser criterion (1.0).')}</p></div><div class="scroll">${ftab}</div></div></section>
  <section class="sec"><h2>${tr('Faktorska opterećenja', 'Factor loadings')}</h2><p class="muted">${tr(`Označena polja ulaze u faktorski niz. Automatsko označavanje (kao qmethod): |opterećenje| &gt; ${fmt(R.crit)} i kvadrat opterećenja veći od zbira kvadrata ostalih. Kliknite polje za ručnu promjenu.`, `Flagged cells define the factor arrays. Automatic rule (as qmethod): |loading| &gt; ${fmt(R.crit)} and its square larger than the sum of the other squares. Click a cell to change it.`)}</p>
    <div class="row"><button class="btn sm" data-act="autoflag">${tr('Vrati automatsko označavanje', 'Reset to automatic flags')}</button></div>
    <div class="split"><div class="scroll">${ltab}</div><div><div class="row"><label class="sm">X <select data-an="fx">${opts.map(j => `<option value="${j}" ${fx === j ? 'selected' : ''}>F${j + 1}</option>`).join('')}</select></label><label class="sm">Y <select data-an="fy">${opts.map(j => `<option value="${j}" ${fy === j ? 'selected' : ''}>F${j + 1}</option>`).join('')}</select></label></div><div class="fig sq" id="scatter"></div><p class="cap">${tr('Boja tačke: faktor na kojem je sort označen; siva znači da nije označen. Isprekidano: prag p&lt;.05.', 'Dot colour: factor the sort is flagged on; grey means not flagged. Dashed: p&lt;.05 threshold.')}</p>${rotUI}</div></div></section>
  <section class="sec"><h2>${tr('Faktorski nizovi', 'Factor arrays')}</h2>${A.length ? `<nav class="tabs sm">${A.map((x, i) => `<button aria-selected="${ai === i}" data-act="arr" data-j="${i}"><span class="fdot" style="background:${aColor(x)}"></span>${x.key}</button>`).join('')}</nav>${arrayView(ai)}` : `<p class="lead">${tr('Nijedan faktor nema označenih sortova.', 'No factor has flagged sorts.')}</p>`}</section>
  ${A.length ? `<section class="sec"><h2>${tr('Kartica za tumačenje (crib sheet)', 'Crib sheet')}</h2><nav class="tabs sm">${A.map((x, i) => `<button aria-selected="${ci === i}" data-act="crib" data-j="${i}"><span class="fdot" style="background:${aColor(x)}"></span>${x.key}</button>`).join('')}</nav>${cribView(ci)}</section>` : ''}
  <section class="sec"><h2>${tr('Konsenzus izjave', 'Consensus statements')}</h2>${consensusView()}</section>
  <section class="sec"><h2>${tr('Sve izjave', 'All statements')}</h2>${allTables()}</section>
  <section class="sec"><h2>${tr('Korelacije', 'Correlations')}</h2><div class="split"><div class="scroll">${fcorrView()}</div><div><div class="fig sq" id="heat"></div><p class="cap">${tr('Korelacije između Q-sortova, poredanih po faktoru na kojem su označeni. Plavo je pozitivno, narandžasto negativno.', 'Correlations between Q-sorts, ordered by the factor they are flagged on. Blue is positive, orange negative.')}</p></div></div></section>
  <p class="muted sm">${tr('Grafikoni i faktorski nizovi kao slike (PNG ili SVG) nalaze se u kartici Izvoz.', 'Charts and factor arrays as images (PNG or SVG) are in the Export tab.')}</p>`;
  drawCharts();
}
const dataKeys = () => (S.res?.ds || []).map(d => (d.r ? d.r.uid : d.label));
function savedBox() {
  const p = S.p, list = p.analyses || [], a = S.an;
  const desc = x => `${x.settings.method === 'centroid' ? tr('centroid', 'centroid') : 'PCA'}, ${x.settings.k} ${tr('fakt.', 'fact.')}, ${x.settings.rot === 'varimax' ? 'varimax' : tr('bez rot.', 'no rot.')}${x.settings.manual?.length ? `, ${x.settings.manual.length} ${tr('ručne rot.', 'manual rot.')}` : ''}${x.settings.bipolar === 'split' ? tr(', bipolarno', ', bipolar') : ''} · ${x.n} ${tr('sortova', 'sorts')}${x.settings.sim ? tr(' (simulirani)', ' (simulated)') : ''}`;
  return `<details class="saved" ${list.length || a.loaded ? 'open' : ''}><summary>${tr('Sačuvane analize', 'Saved analyses')} (${list.length})${a.loaded ? `, ${tr('učitana', 'loaded')}: <b>${esc(a.loaded)}</b>` : ''}</summary>
    <div class="row"><input id="anname" placeholder="${tr('Naziv, npr. „3 faktora, varimax, finalno“', 'Name, e.g. “3 factors, varimax, final”')}" style="max-width:360px"><button class="btn sm pri" data-act="ansave" ${S.res ? '' : 'disabled'}>${tr('Sačuvaj trenutnu analizu', 'Save current analysis')}</button></div>
    <p class="cap">${tr('Čuvaju se sve postavke, ručne rotacije i ručno označavanje, kao i spisak sortova na kojima je analiza rađena. Tako je možete kasnije tačno ponoviti.', 'All settings, manual rotations and manual flags are saved, together with the list of sorts used, so the analysis can be reproduced exactly later.')}</p>
    ${list.map(x => `<div class="exp"><div><b>${esc(x.name)}</b><p class="muted">${dt(x.at)} · ${desc(x)}</p></div><div class="row nowrap"><button class="btn sm" data-act="anload" data-id="${x.id}">${tr('Učitaj', 'Load')}</button><button class="btn sm ghost danger" data-act="andel" data-id="${x.id}">${S.confirmAn === x.id ? tr('Potvrdi', 'Confirm') : tr('Obriši', 'Delete')}</button></div></div>`).join('')}</details>`;
}
/* crib sheet (Watts & Stenner 2012): extremes, items ranked higher / lower than in every other array, with defining sorts' comments */
function cribData(ai) {
  const p = S.p, R = S.res, f = R.A[ai], v = vals(p), hi = Math.max(...v), lo = Math.min(...v), others = R.A.filter((_, k) => k !== ai);
  const item = i => ({ i, s: p.statements[i], val: f.arr[i], z: f.z[i], oth: others.map(g => ({ key: g.key, val: g.arr[i] })),
    com: f.idx.map(d => R.ds[d]).filter(d => d.r && d.r.comments && String(d.r.comments[p.statements[i].id] || '').trim()).map(d => ({ who: d.label, val: d.r.sort[p.statements[i].id], t: String(d.r.comments[p.statements[i].id]).trim() })) });
  const all = p.statements.map((_, i) => i), ext = new Set(all.filter(i => f.arr[i] === hi || f.arr[i] === lo));
  const byZ = (a, b) => f.z[b] - f.z[a];
  return [
    ['top', tr(`Rangirano na ${sgn(hi)}`, `Ranked at ${sgn(hi)}`), all.filter(i => f.arr[i] === hi).sort(byZ)],
    ['higher', tr('Rangirano više nego u svim drugim nizovima', 'Ranked higher than in all other arrays'), others.length ? all.filter(i => !ext.has(i) && others.every(g => f.arr[i] > g.arr[i])).sort((a, b) => f.arr[b] - f.arr[a] || byZ(a, b)) : []],
    ['lower', tr('Rangirano niže nego u svim drugim nizovima', 'Ranked lower than in all other arrays'), others.length ? all.filter(i => !ext.has(i) && others.every(g => f.arr[i] < g.arr[i])).sort((a, b) => f.arr[a] - f.arr[b] || byZ(b, a)) : []],
    ['bottom', tr(`Rangirano na ${sgn(lo)}`, `Ranked at ${sgn(lo)}`), all.filter(i => f.arr[i] === lo).sort((a, b) => byZ(b, a))]].map(([k, t, ids]) => ({ k, t, items: ids.map(item) }));
}
function cribView(ai) {
  const p = S.p, R = S.res, f = R.A[ai];
  return `<p class="muted">${tr('Pomoć za tumačenje faktora po Watts i Stenner (2012): izjave na krajevima niza i izjave koje ovaj faktor rangira više ili niže od svih ostalih, uz komentare učesnika koji definišu faktor.', 'An aid to interpreting the factor, after Watts and Stenner (2012): statements at the ends of the array and statements this factor ranks higher or lower than all others, with comments from the participants who define the factor.')} ${tr(`Definišući sortovi: ${f.idx.map(d => R.ds[d].label).join(', ')}.`, `Defining sorts: ${f.idx.map(d => R.ds[d].label).join(', ')}.`)}</p>
  <div class="crib">${cribData(ai).map(g => `<div class="crib-g crib-${g.k}"><h3>${g.t} <span class="muted sm">(${g.items.length})</span></h3>${g.items.length ? `<ul>${g.items.map(o => `<li><span class="vb" style="background:${tint(o.val, p.range)};color:${tintInk(o.val, p.range)}">${sgn(o.val)}</span><div><p><b>${o.i + 1}</b> ${esc(o.s.text)}</p>${o.oth.length ? `<p class="muted sm">${o.oth.map(x => `${x.key} ${sgn(x.val)}`).join(' · ')}</p>` : ''}${o.com.map(c => `<blockquote class="sm"><b>${c.who}</b> (${sgn(c.val)}): ${esc(c.t)}</blockquote>`).join('')}</div></li>`).join('')}</ul>` : `<p class="muted sm">${tr('Nema takvih izjava.', 'No such statements.')}</p>`}</div>`).join('')}</div>`;
}
function arrayView(ai) {
  const p = S.p, R = S.res, f = R.A[ai], v = vals(p);
  const distS = new Map(R.D.distOf[ai].map(d => [d.s, d.lev])), cons = new Set(R.D.consensus);
  const cols = v.map(x => { const items = p.statements.map((s, i) => ({ s, i })).filter(o => f.arr[o.i] === x).sort((a, b) => f.z[b.i] - f.z[a.i]);
    return `<div class="col"><div class="col-h" style="background:${tint(x, p.range)};color:${tintInk(x, p.range)}">${sgn(x)}</div>${items.map(o => `<div class="cell ro ${distS.has(o.i) ? 'dist' : ''} ${cons.has(o.i) ? 'cons' : ''}" title="${esc(o.s.text)} (z = ${fmt(f.z[o.i])})"><span class="sid">${o.i + 1}${distS.has(o.i) ? ' ' + STARS[distS.get(o.i)] : ''}</span>${esc(o.s.text)}</div>`).join('')}</div>`; }).join('');
  const others = R.A.map((g, k) => (k !== ai ? k : -1)).filter(k => k >= 0);
  const drows = R.D.distOf[ai].slice().sort((a, b) => f.z[b.s] - f.z[a.s]).map(d => `<tr><td>${d.s + 1}</td><td>${esc(p.statements[d.s].text)}</td><td class="num"><b>${sgn(f.arr[d.s])}</b></td><td class="num">${fmt(f.z[d.s])}</td>${others.map(k => `<td class="num">${sgn(R.A[k].arr[d.s])} <span class="muted">(${fmt(R.A[k].z[d.s])})</span></td>`).join('')}<td>${pTxt(d.lev)}</td></tr>`).join('');
  const members = f.idx.map(i => R.ds[i]);
  const ext = p.statements.map((s, i) => ({ s, i })).filter(o => Math.abs(f.arr[o.i]) >= p.range - 1 || distS.has(o.i)).sort((a, b) => f.arr[b.i] - f.arr[a.i]);
  const coms = ext.map(o => { const cs = members.filter(d => d.r).map(d => ({ d, t: d.r.comments?.[o.s.id] })).filter(c => c.t && c.t.trim()); if (!cs.length) return '';
    return `<li><b>${sgn(f.arr[o.i])} · ${o.i + 1}. ${esc(o.s.text)}</b>${cs.map(c => `<p><span class="muted">${c.d.label} (${sgn(c.d.r.sort[o.s.id])}):</span> ${esc(c.t)}</p>`).join('')}</li>`; }).join('');
  return `<p class="muted">${f.key}: ${f.n} ${tr('označenih sortova', 'defining sorts')} (${members.map(d => d.label).join(', ')})${f.n < 2 ? tr('. Niz definiše samo jedan sort, pa ga tumačite oprezno', '. Defined by a single sort, so interpret it with caution') : ''}${f.pole < 0 ? tr('. Ovo je negativni pol bipolarnog faktora, a niz prikazuje gledište ovih učesnika.', '. This is the negative pole of a bipolar factor, and the array shows these participants’ own view.') : '.'} ${tr('Zvjezdice: razlikovna izjava (* p&lt;.05, ** p&lt;.01, *** p&lt;.001); isprekidan okvir označava konsenzus. Zadržite pokazivač za z-vrijednost.', 'Stars: distinguishing statement (* p&lt;.05, ** p&lt;.01, *** p&lt;.001); dashed outline marks consensus. Hover for the z-score.')}</p>
  <div class="scroll"><div class="qgrid ro">${cols}</div></div><div class="poles"><span>${esc(p.leftLabel)}</span><span>${esc(p.rightLabel)}</span></div>
  <h3>${tr('Razlikovne izjave', 'Distinguishing statements')}: ${f.key}</h3>${drows ? `<div class="scroll"><table class="tbl"><thead><tr><th>#</th><th>${tr('Izjava', 'Statement')}</th><th class="num">${f.key}</th><th class="num">z</th>${others.map(k => `<th class="num">${R.A[k].key} (z)</th>`).join('')}<th>p</th></tr></thead><tbody>${drows}</tbody></table></div><p class="cap">${tr('Izjava je razlikovna ako se z-vrijednost ovog niza značajno razlikuje od svakog drugog niza: |z₁ − z₂| &gt; 1,96·SED, SED = √(SE₁² + SE₂²). Prikazan je najslabiji nivo značajnosti među poređenjima.', 'A statement is distinguishing if this array’s z-score differs significantly from every other array: |z₁ − z₂| &gt; 1.96·SED, SED = √(SE₁² + SE₂²). The weakest level across comparisons is shown.')}</p>` : `<p class="muted">${tr('Nema razlikovnih izjava (ili postoji samo jedan niz).', 'No distinguishing statements (or only one array).')}</p>`}
  <h3>${tr('Komentari učesnika ovog niza', 'Comments from this array’s participants')}</h3>${coms ? `<ul class="clist">${coms}</ul>` : `<p class="muted">${tr('Nema komentara na izjave na krajevima ovog niza.', 'No comments on the statements at the ends of this array.')}</p>`}`;
}
function consensusView() {
  const p = S.p, R = S.res, A = R.A;
  if (A.length < 2) return `<p class="muted">${tr('Potrebna su barem dva faktorska niza.', 'At least two factor arrays are needed.')}</p>`;
  if (!R.D.consensus.length) return `<p class="muted">${tr('Nema izjava oko kojih se nijedan par nizova ne razlikuje značajno (p&lt;.05).', 'No statement on which no pair of arrays differs significantly (p&lt;.05).')}</p>`;
  return `<div class="scroll"><table class="tbl"><thead><tr><th>#</th><th>${tr('Izjava', 'Statement')}</th>${A.map(x => `<th class="num">${x.key}</th>`).join('')}</tr></thead><tbody>${R.D.consensus.map(s => `<tr><td>${s + 1}</td><td>${esc(p.statements[s].text)}</td>${A.map(x => `<td class="num">${sgn(x.arr[s])} <span class="muted">(${fmt(x.z[s])})</span></td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="cap">${tr('Konsenzus (kao qmethod): nijedna parna razlika nije značajna na p&lt;.05. PQMethod koristi blaži kriterij p&gt;.01.', 'Consensus (as qmethod): no pairwise difference significant at p&lt;.05. PQMethod uses the looser p&gt;.01 criterion.')}</p>`;
}
const LABEL = r => { const A = S.res.A; if (r.label === 'consensus') return tr('konsenzus', 'consensus'); if (r.label === 'all') return tr('razlikuje sve', 'distinguishes all'); if (r.label === 'distinguishing') return tr('razlikovna', 'distinguishing'); if (r.dist.length) return tr('razlikuje ', 'distinguishes ') + r.dist.map(i => A[i].key).join(', '); return ''; };
function allTables() {
  const p = S.p, R = S.res, A = R.A; if (!A.length) return '';
  const zt = `<details><summary>${tr('z-vrijednosti i vrijednosti u nizu za sve izjave', 'z-scores and array values for all statements')}</summary><div class="scroll"><table class="tbl"><thead><tr><th>#</th><th>${tr('Izjava', 'Statement')}</th>${A.map(x => `<th class="num">${x.key} z</th><th class="num">${x.key}</th>`).join('')}</tr></thead><tbody>${p.statements.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.text)}</td>${A.map(x => `<td class="num">${fmt(x.z[i], 3)}</td><td class="num"><b>${sgn(x.arr[i])}</b></td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
  const qt = A.length < 2 ? '' : `<details><summary>${tr('Sve parne razlike z-vrijednosti (kao qmethod qdc)', 'All pairwise z-score differences (as qmethod qdc)')}</summary><div class="scroll"><table class="tbl"><thead><tr><th>#</th>${R.D.pairs.map(([a, b]) => `<th class="num">${A[a].key}−${A[b].key}</th>`).join('')}<th>${tr('Oznaka', 'Label')}</th></tr></thead><tbody>${R.D.rows.map(r => `<tr><td>${r.s + 1}</td>${r.cmp.map(c => `<td class="num">${fmt(c.d)} ${STARS[c.lev]}</td>`).join('')}<td>${LABEL(r)}</td></tr>`).join('')}</tbody></table></div><p class="cap">* p&lt;.05 (1,96·SED), ** p&lt;.01 (2,576·SED), *** p&lt;.001 (3,291·SED), **** p&lt;.000001 (4,8916·SED).</p></details>`;
  return zt + qt;
}
function fcorrView() {
  const R = S.res, A = R.A;
  if (A.length < 2) return `<p class="muted">${tr('Korelacije između nizova zahtijevaju barem dva niza.', 'Array correlations need at least two arrays.')}</p>`;
  return `<table class="tbl"><thead><tr><th>${tr('Korelacija z-vrijednosti', 'Correlation of z-scores')}</th>${A.map(x => `<th class="num">${x.key}</th>`).join('')}</tr></thead><tbody>${A.map((x, i) => `<tr><td>${x.key}</td>${A.map((_, j) => `<td class="num">${fmt(R.acorr[i][j])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

/* ---------- charts (one builder for screen and for image export) ---------- */
const PAL = {
  dark: { bg: '#33101a', ink: '#f7ebe6', muted: '#cfaba7', line: '#5a2230', pos: '#8fcff2', neg: '#f3a865', neu: '#9b8185', fc: FC, font: 'Plus Jakarta Sans, Arial, sans-serif' },
  light: { bg: '#ffffff', ink: '#161616', muted: '#5a5a5a', line: '#d4d4d4', pos: '#1f5fbf', neg: '#d0661f', neu: '#9a9a9a', fc: ['#1f5fbf', '#d0661f', '#2a9d5c', '#7b4fc9', '#b08900', '#c2417f', '#2f8aa8'], font: 'Arial, Helvetica, sans-serif' }
};
function mix(a, b, t) { const h = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), A = h(a), B = h(b); return '#' + A.map((x, i) => Math.round(x * t + B[i] * (1 - t)).toString(16).padStart(2, '0')).join(''); }
const tx = (x, y, s, P, o = {}) => `<text x="${x}" y="${y}" fill="${o.fill || P.muted}" font-size="${o.size || 13}" font-family="${P.font}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.weight ? ` font-weight="${o.weight}"` : ''}>${s}</text>`;
function screeSVG(W, H, P, title) {
  const R = S.res, ev = R.eig.slice(0, Math.min(12, R.eig.length)), m = { l: 40, r: 14, t: title ? 40 : 12, b: title ? 44 : 28 }, mx = Math.max(2, Math.ceil(ev[0]));
  const x = i => m.l + (i * (W - m.l - m.r)) / Math.max(1, ev.length - 1), y = v => m.t + (1 - Math.max(0, v) / mx) * (H - m.t - m.b);
  let g = title ? tx(m.l, 22, title, P, { fill: P.ink, size: 15, weight: 700 }) : '';
  for (let v = 0; v <= mx; v += mx > 6 ? 2 : 1) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${P.line}"/>` + tx(m.l - 8, y(v) + 4, v, P, { anchor: 'end' });
  g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(1)}" y2="${y(1)}" stroke="${P.muted}" stroke-dasharray="4 4"/>`;
  g += `<polyline points="${ev.map((v, i) => x(i) + ',' + y(v)).join(' ')}" fill="none" stroke="${P.ink}" stroke-width="2"/>`;
  g += ev.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="${i < R.k ? 5.5 : 3.5}" fill="${i < R.k ? P.ink : P.bg}" stroke="${P.ink}" stroke-width="2"><title>${i + 1}: ${fmt(v)}</title></circle>${W > 420 || i % 2 === 0 ? tx(x(i), H - (title ? 24 : 8), i + 1, P, { anchor: 'middle' }) : ''}`).join('');
  if (title) g += tx((W) / 2, H - 6, tr('Faktor', 'Factor'), P, { anchor: 'middle' });
  return g;
}
function scatterSVG(W, H, P, title) {
  const R = S.res, a = S.an, k = R.k, fx = Math.min(a.fx, k - 1), fy = Math.min(a.fy, k - 1);
  const top = title ? 34 : 0, m = 30, sz = Math.min(W, H - top) - 2 * m, ox = (W - sz) / 2, oy = top + (H - top - sz) / 2, sc = v => (Math.max(-1, Math.min(1, v)) + 1) / 2 * sz;
  let g = title ? tx(16, 22, title, P, { fill: P.ink, size: 15, weight: 700 }) : '';
  g += `<rect x="${ox}" y="${oy}" width="${sz}" height="${sz}" fill="none" stroke="${P.line}"/><line x1="${ox + sz / 2}" x2="${ox + sz / 2}" y1="${oy}" y2="${oy + sz}" stroke="${P.line}"/><line y1="${oy + sz / 2}" y2="${oy + sz / 2}" x1="${ox}" x2="${ox + sz}" stroke="${P.line}"/>`;
  for (const c of [-R.crit, R.crit]) g += `<line x1="${ox + sc(c)}" x2="${ox + sc(c)}" y1="${oy}" y2="${oy + sz}" stroke="${P.muted}" stroke-dasharray="4 4" opacity=".7"/><line y1="${oy + sz - sc(c)}" y2="${oy + sz - sc(c)}" x1="${ox}" x2="${ox + sz}" stroke="${P.muted}" stroke-dasharray="4 4" opacity=".7"/>`;
  g += tx(ox + sz - 4, oy + sz / 2 - 6, 'F' + (fx + 1), P, { anchor: 'end' }) + tx(ox + sz / 2 + 6, oy + 14, 'F' + (fy + 1), P);
  g += tx(ox, oy + sz + 18, '−1', P) + tx(ox + sz, oy + sz + 18, '+1', P, { anchor: 'end' });
  const lab = (W > 360 && R.n <= 15) || title;
  g += R.L.map((r, i) => { const fj = a.flags[i].findIndex(b => b), cx = ox + sc(r[fx]), cy = oy + sz - sc(r[fy]);
    return `<circle cx="${cx}" cy="${cy}" r="6" fill="${fj >= 0 ? P.fc[fj % P.fc.length] : P.neu}" stroke="${P.bg}" stroke-width="1.5"><title>${R.ds[i].label}: F${fx + 1} ${fmt(r[fx])}, F${fy + 1} ${fmt(r[fy])}</title></circle>${lab ? tx(cx + 8, cy + 4, R.ds[i].label, P, { size: 11 }) : ''}`; }).join('');
  return g;
}
function heatSVG(W, H, P, title) {
  const R = S.res, a = S.an, n = R.n, top = title ? 34 : 0;
  const ord = R.ds.map((_, i) => i).sort((p, q) => { const fp = a.flags[p].findIndex(b => b), fq = a.flags[q].findIndex(b => b); return (fp < 0 ? 99 : fp) - (fq < 0 ? 99 : fq) || p - q; });
  const lab = (n <= 40 && W > 380) ? 50 : 6, sz = Math.min(W, H - top) - lab - 4, c = sz / n;
  let g = title ? tx(16, 22, title, P, { fill: P.ink, size: 15, weight: 700 }) : '';
  ord.forEach((i, r) => { ord.forEach((j, col) => { const v = R.R[i][j]; g += `<rect x="${(lab + col * c).toFixed(2)}" y="${(top + lab + r * c).toFixed(2)}" width="${(c + 0.4).toFixed(2)}" height="${(c + 0.4).toFixed(2)}" fill="${v >= 0 ? mix(P.pos, P.bg, Math.min(1, v * 0.9)) : mix(P.neg, P.bg, Math.min(1, -v * 0.9))}"><title>${R.ds[i].label} × ${R.ds[j].label}: ${fmt(v)}</title></rect>`; });
    if (lab > 6) g += tx(lab - 4, top + lab + r * c + c / 2 + 4, R.ds[i].label, P, { anchor: 'end', size: Math.min(12, Math.max(8, c * 0.8)) }); });
  return g;
}
function wrap(text, maxChars) { const words = String(text).split(/\s+/), lines = []; let cur = ''; for (const w of words) { if ((cur + ' ' + w).trim().length > maxChars && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } if (cur) lines.push(cur); return lines; }
function arraySVG(ai, P, withText) {
  const p = S.p, R = S.res, f = R.A[ai], v = vals(p), distS = new Map(R.D.distOf[ai].map(d => [d.s, d.lev])), cons = new Set(R.D.consensus);
  const cw = withText ? 150 : 58, fs = 11, mc = Math.floor((cw - 12) / (fs * 0.52));
  const cols = v.map(x => p.statements.map((s, i) => ({ s, i })).filter(o => f.arr[o.i] === x).sort((a, b) => f.z[b.i] - f.z[a.i]));
  const lines = withText ? Math.max(...cols.flat().map(o => wrap(o.s.text, mc).length)) : 0;
  const ch = withText ? 22 + lines * (fs + 3) + 6 : 34, gap = 6, top = 52, hh = 28;
  const W = v.length * (cw + gap) - gap + 32, maxRows = Math.max(...cols.map(c => c.length)), H = top + hh + gap + maxRows * (ch + gap) + 40;
  let g = tx(16, 26, `${esc(p.title)}: ${tr('faktorski niz', 'factor array')} ${f.key}`, P, { fill: P.ink, size: 15, weight: 700 });
  v.forEach((x, c) => {
    const X = 16 + c * (cw + gap), r = p.range, t = Math.abs(x) / r, hc = x === 0 ? mix(P.neu, P.bg, 0.35) : mix(x > 0 ? P.pos : P.neg, P.bg, 0.25 + t * 0.6);
    g += `<rect x="${X}" y="${top}" width="${cw}" height="${hh}" rx="5" fill="${hc}"/>` + tx(X + cw / 2, top + 19, sgn(x), P, { fill: t > 0.55 && P === PAL.dark ? '#2a0b12' : P.ink, anchor: 'middle', size: 13, weight: 700 });
    cols[c].forEach((o, k) => { const Y = top + hh + gap + k * (ch + gap), d = distS.get(o.i);
      g += `<rect x="${X}" y="${Y}" width="${cw}" height="${ch}" rx="5" fill="${P.bg}" stroke="${d ? P.ink : cons.has(o.i) ? P.muted : P.line}" stroke-width="${d ? 1.6 : 1}"${cons.has(o.i) ? ' stroke-dasharray="4 3"' : ''}/>`;
      if (withText) { g += tx(X + 7, Y + 16, `${o.i + 1}${d ? ' ' + STARS[d] : ''}`, P, { fill: P.ink, size: 11, weight: 700 }); wrap(o.s.text, mc).forEach((ln, li) => (g += tx(X + 7, Y + 30 + li * (fs + 3), esc(ln), P, { fill: P.ink, size: fs }))); }
      else g += tx(X + cw / 2, Y + 21, `${o.i + 1}${d ? STARS[d] : ''}`, P, { fill: P.ink, size: 13, anchor: 'middle', weight: d ? 700 : 400 });
    });
  });
  g += tx(16, H - 14, esc(p.leftLabel), P) + tx(W - 16, H - 14, esc(p.rightLabel), P, { anchor: 'end' });
  g += tx(W / 2, H - 14, tr('* p&lt;.05  ** p&lt;.01  *** p&lt;.001 razlikovna · isprekidano: konsenzus', '* p&lt;.05  ** p&lt;.01  *** p&lt;.001 distinguishing · dashed: consensus'), P, { anchor: 'middle', size: 11 });
  return { W, H, g };
}
function fig(id, draw) { const el = document.getElementById(id); if (!el) return; el.innerHTML = '<svg></svg>'; const s = el.firstChild; const d = () => { const W = el.clientWidth, H = el.clientHeight; s.setAttribute('viewBox', `0 0 ${W} ${H}`); s.innerHTML = draw(W, H, PAL.dark); }; const ro = new ResizeObserver(d); ro.observe(el); observers.push(ro); }
function drawCharts() { fig('scree', (W, H, P) => screeSVG(W, H, P)); fig('scatter', (W, H, P) => scatterSVG(W, H, P)); fig('heat', (W, H, P) => heatSVG(W, H, P)); }
function buildImage(kind, P) {
  const R = S.res, a = S.an;
  if (kind === 'scree') return { W: 760, H: 480, g: screeSVG(760, 480, P, tr('Svojstvene vrijednosti (scree)', 'Eigenvalues (scree plot)')) };
  if (kind === 'scatter') { const fx = Math.min(a.fx, R.k - 1), fy = Math.min(a.fy, R.k - 1); return { W: 640, H: 680, g: scatterSVG(640, 680, P, tr(`Faktorska opterećenja F${fx + 1} × F${fy + 1}`, `Factor loadings F${fx + 1} × F${fy + 1}`)) }; }
  if (kind === 'heat') return { W: 720, H: 760, g: heatSVG(720, 760, P, tr('Korelacije između Q-sortova', 'Correlations between Q-sorts')) };
  const m = kind.match(/^arr(\d+)(t?)$/); if (m) return arraySVG(+m[1], P, !!m[2]);
}
function svgDoc({ W, H, g }, P) { return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="${P.bg}"/>${g}</svg>`; }
async function exportImage(kind, fmtx) {
  if (!S.res) return;
  const P = S.imgLight ? PAL.light : PAL.dark, img = buildImage(kind, P); if (!img) return;
  const svg = svgDoc(img, P), base = `${slug(S.p.title)}_${kind}`;
  if (fmtx === 'svg') return saveFile(base + '.svg', svg, 'svg');
  try {
    const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await im.decode();
    const c = document.createElement('canvas'), sc = 3; c.width = img.W * sc; c.height = img.H * sc; const ctx = c.getContext('2d'); ctx.scale(sc, sc); ctx.drawImage(im, 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    if (API) return saveFile(base + '.png', blob);
    if (DL) { try { await DL.save({ filename: base + '.png', data: blob }); toast(tr('Preuzeto: ', 'Downloaded: ') + base + '.png'); return; } catch (e) { if (e?.code === 'declined') return; } }
    modal(`<h2>${esc(base)}.png</h2><p class="muted">${tr('Preuzimanje ovdje nije dostupno. Desni klik na sliku → „Sačuvaj sliku kao…“.', 'Downloads are not available here. Right-click the image → “Save image as…”.')}</p><img class="preview" alt="" src="${c.toDataURL('image/png')}"><div class="row"><button class="btn" data-close>${tr('Zatvori', 'Close')}</button></div>`);
  } catch (e) { toast(tr('Slika nije napravljena', 'Could not create the image')); }
}
const slug = s => String(s || 'qonsort').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'qonsort';

/* ---------- export ---------- */
function csv(rows) { const sep = S.sep, dec = sep === ';';
  return '﻿' + rows.map(r => r.map(v => { let s = typeof v === 'number' ? (Number.isInteger(v) ? String(v) : dec ? v.toFixed(4).replace('.', ',') : v.toFixed(4)) : String(v ?? ''); return /[";,\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(sep)).join('\r\n'); }
async function saveFile(name, content) {
  if (API) { const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type: /\.json$/.test(name) ? 'application/json' : /\.svg$/.test(name) ? 'image/svg+xml' : 'text/plain;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); return; }
  if (DL) { try { await DL.save({ filename: name, data: content }); toast(tr('Preuzeto: ', 'Downloaded: ') + name); return; } catch (e) { if (e?.code === 'declined') return; } }
  if (content instanceof Blob) { try { const url = URL.createObjectURL(content), a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); } catch (e) { toast(tr('Preuzimanje ovdje nije dostupno', 'Downloads are not available here')); } return; }
  modal(`<h2>${esc(name)}</h2><p class="muted">${tr('Preuzimanje ovdje nije dostupno. Kopirajte sadržaj i sačuvajte ga kao datoteku s ovim nazivom.', 'Downloads are not available here. Copy the content and save it as a file with this name.')}</p><textarea readonly rows="12">${esc(content)}</textarea><div class="row"><button class="btn pri" data-copytext autofocus>${tr('Kopiraj', 'Copy')}</button><button class="btn" data-close>${tr('Zatvori', 'Close')}</button></div>`);
}
function realSet() { const p = S.p; return S.responses.map((r, i) => ({ r, label: 'U' + String(i + 1).padStart(2, '0') })).filter(o => isIncluded(p, o.r) && !sortProblem(p, o.r)); }
const H = (bs, en) => tr(bs, en);
const iso = t => (t ? new Date(t).toISOString() : '');
function settingsText() {
  const a = S.an, R = S.res, p = S.p;
  return [`Qonsort Lab: ${tr('postavke analize', 'analysis settings')}`, `${tr('Projekat', 'Study')}: ${p.title}`, `${tr('Datum', 'Date')}: ${new Date().toISOString()}`,
    `${tr('Q-sortova', 'Q-sorts')}: ${R.n}${a.sim ? tr(' (uključeni simulirani)', ' (simulated included)') : ''}; ${tr('izjava', 'statements')}: ${R.N}`,
    ...(a.loaded ? [`${tr('Sačuvana analiza', 'Saved analysis')}: ${a.loaded}`] : []), `${tr('Korelacija', 'Correlation')}: Pearson`, `${tr('Ekstrakcija', 'Extraction')}: ${a.method === 'centroid' ? tr('centroidna (Brown 1980, kao qmethod::centroid, prag 1e-5)', 'centroid (Brown 1980, as qmethod::centroid, threshold 1e-5)') : tr('glavne komponente (kao psych::principal)', 'principal components (as psych::principal)')}`,
    `${tr('Broj faktora', 'Factors')}: ${R.k}`, `${tr('Rotacija', 'Rotation')}: ${a.rot === 'varimax' ? 'varimax (Kaiser, stats::varimax eps 1e-5)' : tr('bez', 'none')}`,
    `${tr('Ručne rotacije', 'Manual rotations')}: ${a.manual.length ? a.manual.map(m => `F${m.p + 1}-F${m.q + 1} ${m.deg > 0 ? '+' : ''}${m.deg}°`).join(', ') : tr('nema', 'none')}`,
    `${tr('Negativna opterećenja', 'Negative loadings')}: ${a.bipolar === 'split' ? tr('poseban niz za negativni pol', 'separate array for negative pole') : tr('u istom nizu, obrnuto', 'same array, reversed')}`,
    `${tr('Označavanje', 'Flagging')}: |a| > 1.96/sqrt(N) = ${R.crit.toFixed(4)} ${tr('i', 'and')} a² > h² − a²`,
    `${tr('Označeni sortovi', 'Flagged sorts')}: ` + R.A.map(x => `${x.key}: ${x.idx.map(i => R.ds[i].label).join(', ')}`).join('; '),
    `${tr('Težine', 'Weights')}: w = a/(1−a²); z ${tr('sa standardnom devijacijom uzorka (n−1)', 'with sample standard deviation (n−1)')}`,
    `${tr('Razlikovne/konsenzus', 'Distinguishing/consensus')}: SED = sqrt(SE1² + SE2²), SE = sqrt(1 − rel), rel = 0.8p/(1+(p−1)0.8); ${tr('pragovi', 'thresholds')} 1.96 / 2.576 / 3.291`].join('\r\n');
}
const EXPORTS = {
  matrix() { const p = S.p, rs = realSet(); return [H('q_sortovi_matrica.csv', 'q_sorts_matrix.csv'), csv([[H('izjava', 'statement'), ...rs.map(o => o.label)], ...p.statements.map((s, i) => [sCode(s, i), ...rs.map(o => o.r.sort[s.id])])])]; },
  statements() { return [H('izjave.csv', 'statements.csv'), csv([[H('sifra', 'code'), H('tekst', 'text')], ...S.p.statements.map((s, i) => [sCode(s, i), s.text])])]; },
  long() { const p = S.p, pile = { '+': H('slazem se', 'agree'), '0': H('neutralno', 'neutral'), '-': H('ne slazem se', 'disagree') };
    return [H('odgovori_detaljno.csv', 'responses_long.csv'), csv([H('ucesnik,sifra,pocetak,pristanak,predano,izjava,tekst,pred_sortiranje,vrijednost', 'participant,code,started,consent,submitted,statement,text,presort,value').split(','), ...realSet().flatMap(o => p.statements.map((s, i) => [o.label, o.r.code, iso(o.r.startedAt), iso(o.r.consentAt), iso(o.r.submittedAt), sCode(s, i), s.text, pile[o.r.presort?.[s.id]] || '', o.r.sort[s.id]]))])]; },
  comments() { const p = S.p, qs = allQuestions(p), rows = [H('ucesnik,vrsta,sifra_stavke,izjava_ili_pitanje,vrijednost_u_piramidi,odgovor', 'participant,type,item_code,statement_or_question,grid_value,answer').split(',')];
    for (const o of realSet()) { p.statements.forEach((s, i) => { const t = o.r.comments?.[s.id]; if (t && t.trim()) rows.push([o.label, H('izjava', 'statement'), sCode(s, i), s.text, o.r.sort[s.id], t]); });
      for (const q of qs) { const t = o.r.answers?.[q.id]; if (t && String(t).trim()) rows.push([o.label, H('pitanje', 'question'), q.id, q.text, '', t]); } }
    return [H('komentari.csv', 'comments.csv'), csv(rows)]; },
  consents() { return [H('pristanci.csv', 'consents.csv'), csv([H('ucesnik,sifra,vrijeme_pristanka,potvrda_dobi,minimalna_dob,jezik,sha256_teksta,tekst_pristanka', 'participant,code,consent_time,age_confirmed,minimum_age,language,text_sha256,consent_text').split(','),
    ...realSet().map(o => { const c = o.r.consent || {}; return [o.label, o.r.code, iso(c.at || o.r.consentAt), c.ageConfirmed ? H('da', 'yes') : c.minAge ? H('ne', 'no') : '', c.minAge || '', c.lang || o.r.lang || '', c.sha256 || '', o.r.imported ? H(`(uvezeno iz ${o.r.imported.file || 'datoteke'}; pristanak prikupio istraživač, potvrđeno ${iso(o.r.imported.at)})`, `(imported from ${o.r.imported.file || 'a file'}; consent collected by the researcher, confirmed ${iso(o.r.imported.at)})`) : c.text || H('(nije sačuvan, odgovor iz starije verzije)', '(not stored, response from an older version)')]; })])]; },
  loadings() { const R = S.res; if (!R) return null; const k = R.k;
    return [H('faktorska_opterecenja.csv', 'factor_loadings.csv'), csv([['sort', ...Array.from({ length: k }, (_, j) => 'F' + (j + 1)), 'h2', H('oznacen_na', 'flagged_on')], ...R.ds.map((d, i) => [d.label, ...R.L[i], R.h2[i], S.an.flags[i].map((b, j) => (b ? 'F' + (j + 1) : '')).filter(Boolean).join(' ')])])]; },
  crib() { const R = S.res, p = S.p; if (!R || !R.A.length) return null; const rows = [[H('faktor', 'factor'), H('kategorija', 'category'), H('izjava', 'statement'), H('tekst', 'text'), H('vrijednost', 'value'), 'z', H('ostali_nizovi', 'other_arrays'), H('komentari_definisucih_sortova', 'defining_sorts_comments')]];
    R.A.forEach((f, ai) => cribData(ai).forEach(g => g.items.forEach(o => rows.push([f.key, { top: H('najvise', 'top'), higher: H('vise_nego_drugi', 'higher_than_others'), lower: H('nize_nego_drugi', 'lower_than_others'), bottom: H('najnize', 'bottom') }[g.k], sCode(o.s, o.i), o.s.text, o.val, (+o.z).toFixed(3), o.oth.map(x => `${x.key} ${x.val}`).join('; '), o.com.map(c => `${c.who} (${c.val}): ${c.t}`).join(' | ')]))));
    return [H('crib_sheet.csv', 'crib_sheet.csv'), csv(rows)]; },
  arrays() { const R = S.res, p = S.p; if (!R) return null; const A = R.A, cons = new Set(R.D.consensus), dist = A.map((_, i) => new Map(R.D.distOf[i].map(d => [d.s, d.lev])));
    return [H('faktorski_nizovi.csv', 'factor_arrays.csv'), csv([[H('izjava', 'statement'), H('tekst', 'text'), ...A.flatMap(x => ['z_' + x.key, H('niz_', 'array_') + x.key, H('razlikovna_', 'distinguishing_') + x.key]), H('konsenzus', 'consensus')], ...p.statements.map((s, i) => [sCode(s, i), s.text, ...A.flatMap((x, n) => [x.z[i], x.arr[i], dist[n].has(i) ? STARS[dist[n].get(i)] : '']), cons.has(i) ? H('da', 'yes') : ''])])]; },
  qdc() { const R = S.res, p = S.p; if (!R || R.A.length < 2) return null; const A = R.A;
    return [H('razlike_qdc.csv', 'differences_qdc.csv'), csv([[H('izjava', 'statement'), H('tekst', 'text'), ...R.D.pairs.flatMap(([a, b]) => [`${A[a].key}-${A[b].key}`, 'sig']), H('oznaka', 'label')], ...R.D.rows.map(r => [sCode(null, r.s), p.statements[r.s].text, ...r.cmp.flatMap(c => [c.d, STARS[c.lev]]), LABEL(r)])])]; },
  characteristics() { const R = S.res; if (!R) return null;
    return [H('karakteristike_faktora.csv', 'factor_characteristics.csv'), csv([[H('niz', 'array'), H('oznacenih', 'defining_sorts'), H('pouzdanost', 'reliability'), 'SE', H('svojstvena_nerot', 'eigenvalue_unrot'), H('zbir_kv_opterecenja', 'ss_loadings'), H('varijansa_pct', 'variance_pct')], ...R.A.map(x => [x.key, x.n, x.rel, x.se, R.unrot[x.j].ev, R.ss[x.j], R.expl[x.j]])])]; },
  settings() { if (!S.res) return null; return [H('postavke_analize.txt', 'analysis_settings.txt'), settingsText() + '\n\n' + CREDIT()]; },
  json() { const p = S.p; return [H('q_projekat_kopija.json', 'q_study_backup.json'), JSON.stringify({ project: p, responses: realSet().map(o => ({ participant: o.label, ...o.r, uid: undefined })) }, null, 2)]; }
};
const CREDIT = () => tr(`Izrađeno u Qonsort Labu, besplatnom alatu za Q metodologiju · https://qonsortlab.com · © ${new Date().getFullYear()} Qonsort Lab`, `Created with Qonsort Lab, the free tool for Q methodology · https://qonsortlab.com · © ${new Date().getFullYear()} Qonsort Lab`);
function exportRows(k) { const keep = S.sep; S.sep = ','; let r; try { r = EXPORTS[k](); } finally { S.sep = keep; } if (!r) return null;
  return csvRead(r[1])[0].rows.map(row => row.map(c => { const t = String(c ?? ''); return /^-?\d+(\.\d+)?$/.test(t) && !/^0\d/.test(t) ? +t : t; })); }
function exportWorkbook() {
  const R = S.res, n = realSet().length;
  const parts = [['matrix', tr('Matrica', 'Q-sort matrix')], ['statements', tr('Izjave', 'Statements')], ['comments', tr('Komentari', 'Comments')], ['characteristics', tr('Karakteristike', 'Characteristics')], ['loadings', tr('Opterecenja', 'Loadings')], ['arrays', tr('Faktorski nizovi', 'Factor arrays')], ['crib', 'Crib sheet'], ['qdc', tr('Razlike', 'Differences')]];
  const sheets = [];
  for (const [k, name] of parts) { if (['matrix', 'comments'].includes(k) && !n) continue; const rows = exportRows(k); if (!rows) continue;
    const w = rows[0].map((_, c) => Math.min(60, Math.max(8, ...rows.slice(0, 200).map(r => String(r[c] ?? '').length + 2))));
    sheets.push({ name, rows: [...rows, [], [CREDIT()]], cols: w, bold: true, freeze: [0, 1] }); }
  const about = [[tr('O ovoj datoteci', 'About this file')], [''], [tr('Studija', 'Study') + ': ' + (S.p.title || '')], [tr('Preuzeto', 'Exported') + ': ' + new Date().toISOString().slice(0, 16).replace('T', ' ')],
    [tr('Q-sortova', 'Q-sorts') + ': ' + n + (S.an?.sim ? tr(' (uključeni simulirani)', ' (simulated included)') : '')], [''], [CREDIT()], [tr('Kako citirati', 'How to cite') + ': ' + citeTexts().apa], [''],
    [tr('Za R i druge programe koristite CSV datoteke iz kartice Izvoz.', 'For R and other software, use the CSV files from the Export tab.')]];
  sheets.push({ name: 'Qonsort Lab', rows: about, cols: [120], bold: true });
  const base = 'qonsortlab_' + ((S.p.title || 'study').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'study');
  saveFile(base + '.xlsx', xlsxWrite(sheets));
}
/* R script that reproduces the current analysis with qmethod and checks the results */
function rScript() {
  const R = S.res, a = S.an, p = S.p; if (!R) return null;
  const ds = R.ds, k = R.k, N = R.N, num = v => Number.isInteger(v) ? String(v) : (+v).toPrecision(15);
  const rv = arr => 'c(' + arr.map(num).join(', ') + ')';
  const codes = ds.map(d => d.label), sid = p.statements.map((s, i) => sCode(s, i));
  const auto = QS.autoFlags(R.L, N), manualFlags = R.flags.some((f, i) => f.some((v, j) => !!v !== auto[i][j]));
  const rot = a.manual || [];
  let flips = [];
  if (a.method === 'centroid' && a.orient) { const o = { method: 'centroid', k, rot: a.rot, bipolar: 'merge', gridDesc: gridDesc(p) }, X = ds.map(d => d.x), L0 = QS.run(X, { ...o, orient: 'qmethod' }).L, L1 = QS.run(X, { ...o, orient: 'positive' }).L; flips = L0[0].map((_, j) => j).filter(j => L0.reduce((s, r, i) => s + r[j] * L1[i][j], 0) < 0); }
  const merged = a.bipolar === 'split' ? QS.run(ds.map(d => d.x), { method: a.method, k, rot: a.rot, manual: rot, flags: R.flags, bipolar: 'merge', orient: a.orient ? 'positive' : 'qmethod', gridDesc: gridDesc(p) }) : R;
  const L = [];
  L.push(`# Qonsort Lab ${VERSION}: reproduction script for qmethod`, `# Study: ${(p.title || '').replace(/[\r\n]+/g, ' ')}`, `# Exported: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, `# ${ds.length} Q-sorts, ${N} statements${a.sim ? ' (includes simulated Q-sorts)' : ''}`, '#',
    '# Run in R or RStudio. Needs the qmethod package (tested with version 1.8.4):', '#   install.packages("qmethod")', '# The script stops with an error if any result differs from Qonsort Lab.', '', 'library(qmethod)', '',
    '# ---- data: statements in rows, Q-sorts in columns ----', 'd <- data.frame(');
  ds.forEach((d, i) => L.push(`  \`${d.label}\` = ${rv(d.x)}${i < ds.length - 1 ? ',' : ''}`));
  L.push(`  , check.names = FALSE)`, `rownames(d) <- ${'c(' + sid.map(x => JSON.stringify(x)).join(', ') + ')'}`, '', `nf <- ${k}`);
  const ext = a.method === 'centroid' ? 'centroid' : 'PCA', rr = a.rot === 'varimax' ? 'varimax' : 'none';
  const FA = isFree(p) ? 'forced = FALSE, distribution = distr' : 'forced = TRUE';
  if (isFree(p)) L.push('# free distribution: the grid of the study is used for the factor arrays', `distr <- ${rv(gridDesc(p).slice().sort((x, y) => x - y))}`);
  L.push(`res <- qmethod(d, nfactors = nf, extraction = "${ext}", rotation = "${rr}", ${FA}, silent = TRUE)`);
  const custom = rot.length || manualFlags || flips.length;
  if (custom) {
    L.push('', '# ---- settings made in Qonsort Lab on top of the qmethod defaults ----', 'loa <- as.matrix(unclass(res$loa))');
    if (flips.length) L.push(`# factor orientation chosen in Qonsort Lab (most loadings positive)`, `loa[, ${rv(flips.map(j => j + 1))}] <- -loa[, ${rv(flips.map(j => j + 1))}]`);
    if (rot.length) { L.push('rotate_pair <- function(L, p, q, deg) { t <- deg * pi / 180; x <- L[, p]; y <- L[, q]', '  L[, p] <- cos(t) * x + sin(t) * y; L[, q] <- -sin(t) * x + cos(t) * y; L }');
      rot.forEach(m => L.push(`loa <- rotate_pair(loa, ${m.p + 1}, ${m.q + 1}, ${num(m.deg)})   # manual rotation F${m.p + 1} x F${m.q + 1}`)); }
    L.push('colnames(loa) <- paste0("f", 1:nf)');
    if (manualFlags) { L.push('# flags set by hand in Qonsort Lab (rows = Q-sorts, columns = factors)', `flagged <- matrix(${'c(' + R.flags.map(f => f.map(v => v ? 'TRUE' : 'FALSE').join(', ')).join(',\n                     ') + ')'}, ncol = nf, byrow = TRUE)`); }
    else L.push('flagged <- qflag(loa, nrow(d))');
    L.push('rownames(flagged) <- colnames(d); colnames(flagged) <- colnames(loa)', `res <- qzscores(d, nf, loa = loa, flagged = flagged, ${FA})`, 'res$qdc <- qdc(d, nf, zsc = res$zsc, sed = res$f_char$sd_dif)');
  }
  if (a.bipolar === 'split') L.push('', '# Note: in Qonsort Lab negative loadings were shown as separate arrays (F1−, ...).', '# qmethod has no such option, so this script checks the arrays with negative loadings merged, as qmethod does.');
  L.push('', '# ---- results shown in Qonsort Lab ----');
  const Aj = j => merged.A.find(x => x.j === j);
  const zs = [], fs = [];
  for (let j = 0; j < k; j++) { const A = Aj(j); zs.push(A ? rv(A.z.map(v => +v.toFixed(10))) : 'NULL'); fs.push(A ? rv(A.arr) : 'NULL'); }
  L.push(`qonsort_zsc <- list(${zs.map((z, j) => `f${j + 1} = ${z}`).join(',\n                    ')})`, `qonsort_fsc <- list(${fs.map((z, j) => `f${j + 1} = ${z}`).join(',\n                    ')})`, '',
    'for (j in seq_len(nf)) {', '  if (is.null(qonsort_zsc[[j]])) next', '  z <- as.numeric(res$zsc[, j]); f <- as.numeric(res$zsc_n[, j])',
    '  if (max(abs(z - qonsort_zsc[[j]])) > 1e-6) stop(sprintf("z-scores of factor %d differ from Qonsort Lab", j))',
    '  if (any(f != qonsort_fsc[[j]])) stop(sprintf("factor scores of factor %d differ from Qonsort Lab", j))', '}',
    'cat("OK: z-scores and factor scores are identical to Qonsort Lab.\\n")', '', 'summary(res)', '# Full results: res$loa, res$flagged, res$zsc, res$zsc_n, res$qdc', '', '# Created with Qonsort Lab, the free tool for Q methodology: https://qonsortlab.com');
  const base = 'qonsortlab_' + ((p.title || 'study').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'study');
  return [base + '_qmethod.R', L.join('\n') + '\n'];
}
function renderExport() {
  killCharts();
  const n = realSet().length; compute(); const R = S.res;
  const item = (k, t, d, dis) => `<div class="exp"><div><b>${t}</b><p class="muted">${d}</p></div><button class="btn" data-act="exp" data-k="${k}" ${dis ? 'disabled' : ''}>${tr('Preuzmi', 'Download')}</button></div>`;
  const imgItem = (k, t, d) => `<div class="exp"><div><b>${t}</b><p class="muted">${d}</p></div><div class="row nowrap"><button class="btn sm" data-act="img" data-k="${k}" data-f="png" ${R ? '' : 'disabled'}>PNG</button><button class="btn sm" data-act="img" data-k="${k}" data-f="svg" ${R ? '' : 'disabled'}>SVG</button></div></div>`;
  $('#tabbody').innerHTML = `<div class="row"><div class="field"><label for="sep">${tr('Separator kolona', 'Column separator')}</label><select id="sep" data-act-change="sep"><option value=";" ${S.sep === ';' ? 'selected' : ''}>${tr('Tačka-zarez, decimalni zarez (Excel na našem jeziku)', 'Semicolon, decimal comma (European Excel)')}</option><option value="," ${S.sep === ',' ? 'selected' : ''}>${tr('Zarez, decimalna tačka (R, SPSS, engleski Excel)', 'Comma, decimal point (R, SPSS, English Excel)')}</option></select></div></div>
  <div class="exp xl"><div><b>${tr('Sve u jednoj Excel datoteci (.xlsx)', 'Everything in one Excel file (.xlsx)')}</b><p class="muted">${tr('Matrica, izjave, komentari i svi rezultati analize, svaki na svom listu. Za čitanje i tabele u radu.', 'Matrix, statements, comments and all analysis results, each on its own sheet. For reading and tables in your paper.')}</p></div><button class="btn pri" data-act="expxlsx" ${n || R ? '' : 'disabled'}>${tr('Preuzmi Excel', 'Download Excel')}</button></div>
  <h2>${tr('Sirovi podaci', 'Raw data')} <span class="muted">(${n} ${tr('odgovora', 'responses')})</span></h2>
  ${item('matrix', tr('Matrica Q-sortova', 'Q-sort matrix'), tr('Izjave u redovima, učesnici u kolonama. Format koji direktno čita R paket qmethod, a lako se prenosi u KADE ili Ken-Q.', 'Statements in rows, participants in columns. Read directly by the R package qmethod; easy to move into KADE or Ken-Q.'), !n)}
  ${item('statements', tr('Izjave', 'Statements'), tr('Šifre i tekst izjava, za povezivanje s matricom.', 'Codes and text, to join with the matrix.'), false)}
  ${item('long', tr('Detaljni odgovori', 'Responses, long format'), tr('Jedan red po učesniku i izjavi: pred-sortiranje, vrijednost u piramidi, vremena.', 'One row per participant and statement: pre-sort pile, grid value, times.'), !n)}
  ${item('comments', tr('Komentari i odgovori na pitanja', 'Comments and answers'), tr('Za kvalitativnu analizu i citiranje.', 'For qualitative analysis and quoting.'), !n)}
  ${item('consents', tr('Evidencija pristanaka', 'Consent records'), tr('Za svakog učesnika: šifra, vrijeme, potvrda dobi, tačan tekst pristanka koji je vidio i njegov SHA-256 otisak.', 'Per participant: code, time, age confirmation, the exact consent text they saw and its SHA-256 fingerprint.'), !n)}
  ${item('json', tr('Rezervna kopija projekta (JSON)', 'Study backup (JSON)'), tr('Sve postavke i odgovori u jednoj datoteci.', 'All settings and responses in one file.'), false)}
  <h2>${tr('Rezultati analize', 'Analysis results')}</h2><p class="muted">${tr('Prate postavke iz kartice Analiza', 'Follow the settings in the Analysis tab')}${S.an.sim ? tr('. <b>Uključeni su i simulirani učesnici</b>', '. <b>Simulated participants are included</b>') : ''}.</p>
  ${item('characteristics', tr('Karakteristike faktora', 'Factor characteristics'), tr('Označeni sortovi, pouzdanost, SE, svojstvene vrijednosti, varijansa.', 'Defining sorts, reliability, SE, eigenvalues, variance.'), !R)}
  ${item('loadings', tr('Faktorska opterećenja', 'Factor loadings'), tr('Opterećenja, komunaliteti i označeni sortovi.', 'Loadings, communalities and flags.'), !R)}
  ${item('arrays', tr('Faktorski nizovi', 'Factor arrays'), tr('z-vrijednosti, vrijednosti u nizu, razlikovne i konsenzus izjave.', 'z-scores, array values, distinguishing and consensus statements.'), !R)}
  ${item('crib', tr('Kartica za tumačenje (crib sheet)', 'Crib sheet'), tr('Po faktoru: izjave na krajevima i one rangirane više ili niže nego u svim drugim nizovima, s komentarima definišućih sortova.', 'Per factor: statements at the ends and those ranked higher or lower than in all other arrays, with comments from the defining sorts.'), !R || !R.A.length)}
  ${item('qdc', tr('Sve parne razlike', 'All pairwise differences'), tr('Razlike z-vrijednosti za svaki par nizova sa značajnošću (kao qmethod qdc).', 'z-score differences for each pair of arrays with significance (as qmethod qdc).'), !R || R.A.length < 2)}
  ${item('settings', tr('Postavke analize (za poglavlje o metodi)', 'Analysis settings (for your methods section)'), tr('Metoda, rotacije, pravila označavanja i formule u tekstualnoj datoteci.', 'Method, rotations, flagging rules and formulas as plain text.'), !R)}
  <h2>${tr('Slike za rad', 'Figures')}</h2>
  <label class="chk"><input type="checkbox" data-act="imglight" ${S.imgLight ? 'checked' : ''}> ${tr('Svijetla pozadina (za štampu i rad)', 'Light background (for print and papers)')}</label>
  ${R ? imgItem('scree', tr('Scree grafikon', 'Scree plot'), tr('Svojstvene vrijednosti s Kaiserovim kriterijem.', 'Eigenvalues with the Kaiser criterion.')) + imgItem('scatter', tr('Mapa opterećenja', 'Loadings map'), tr(`Par faktora odabran u Analizi (F${Math.min(S.an.fx, R.k - 1) + 1} × F${Math.min(S.an.fy, R.k - 1) + 1}).`, `Factor pair chosen in Analysis (F${Math.min(S.an.fx, R.k - 1) + 1} × F${Math.min(S.an.fy, R.k - 1) + 1}).`)) + imgItem('heat', tr('Toplotna mapa korelacija', 'Correlation heatmap'), tr('Korelacije između sortova.', 'Correlations between sorts.')) + R.A.map((x, i) => imgItem('arr' + i, `${tr('Faktorski niz', 'Factor array')} ${x.key}, ${tr('brojevi', 'numbers')}`, tr('Kompozitni sort s brojevima izjava, kakav se objavljuje u radovima.', 'Composite sort with statement numbers, as published in papers.')) + imgItem('arr' + i + 't', `${tr('Faktorski niz', 'Factor array')} ${x.key}, ${tr('s tekstom', 'with text')}`, tr('Isti niz s punim tekstom izjava.', 'The same array with full statement text.'))).join('') : `<p class="muted">${tr('Slike su dostupne kada postoji analiza.', 'Figures are available once there is an analysis.')}</p>`}
  <h2>${tr('Citiranje u radu', 'Citing in your paper')}</h2>${citeBox(true)}
  <h2>${tr('Reprodukcija u R-u', 'Reproduce in R')}</h2>
  <div class="exp xl"><div><b>${tr('R skripta za qmethod (.R)', 'R script for qmethod (.R)')}</b><p class="muted">${tr('Jedna datoteka s vašim podacima i tačnim postavkama ove analize (ekstrakcija, rotacija, ručne rotacije, označavanje). Pokreće R paket qmethod i sama provjerava da su faktorski nizovi i z-vrijednosti isti kao u Qonsort Labu. Možete je priložiti uz rad za recenzente.', 'One file with your data and the exact settings of this analysis (extraction, rotation, manual rotations, flags). It runs the R package qmethod and checks by itself that the factor arrays and z-scores match Qonsort Lab. You can attach it to your paper for reviewers.')}</p></div><button class="btn pri" data-act="rscript" ${R ? '' : 'disabled'}>${tr('Preuzmi R skriptu', 'Download R script')}</button></div>
  <p class="cap">${tr('Postavke koje qmethod nema (poseban niz za negativni pol, pozitivna orijentacija centroidnih faktora) skripta navodi u komentaru. Detalji su na stranici', 'Settings qmethod does not have (a separate array for the negative pole, positive orientation of centroid factors) are noted in the script. Details are on the')} <a href="${pl('methods')}">${tr('Metoda i provjera', 'Methods and validation')}</a>.</p>`;
}

/* ---------- participant ---------- */
const draftKey = pid => 'qonsort-draft-' + pid;
function saveDraft() { const v = S.sv; if (!v || ['done', 'declined', 'consent'].includes(v.step)) return; const { p, ...rest } = v; ls.set(draftKey(p.id), JSON.stringify({ ...rest, savedAt: Date.now(), pv: p.updatedAt })); }
async function openSurvey(pid, codeIn) {
  loading();
  let p, mine = null;
  try { p = await store.getPublicProject(pid); } catch (e) { return errView(); }
  if (!p) return msgView(tr('Istraživanje nije pronađeno', 'Study not found'), tr('Provjerite da li ste otvorili tačan link.', 'Please check that you opened the correct link.'));
  const own = API ? !!p?.isOwner : IS_OWNER;
  if (!ls.get('qonsort-lang') && p.lang && p.lang !== LANG) setLang(p.lang, false);
  if (!p.open && !own) return msgView(p.title, tr('Ovo istraživanje trenutno ne prima odgovore. Hvala na interesovanju.', 'This study is not accepting responses at the moment. Thank you for your interest.'));
  const probs = projectProblems(p);
  if (probs.length) return msgView(p.title, own ? tr('Projekat još nije spreman: ', 'The study is not ready yet: ') + esc(probs[0]) : tr('Istraživanje još nije spremno.', 'The study is not ready yet.'), own ? `<a class="btn" href="#p-${p.id}">${tr('Nazad na postavke', 'Back to setup')}</a>` : '');
  if (MODE === 'db' && !MY_ID) return msgView(p.title, tr('Da biste učestvovali, prijavite se na claude.ai i ponovo otvorite link.', 'To take part, sign in to claude.ai and open the link again.'));
  try { mine = await store.getMine(pid); } catch (e) {}
  if (mine && !own) return msgView(tr('Hvala!', 'Thank you!'), tr(`Vaš odgovor je već zabilježen (šifra <code>${esc(mine.code)}</code>).`, `Your response has already been recorded (code <code>${esc(mine.code)}</code>).`));
  const ids = p.statements.map(s => s.id), r = seeded(Date.now() % 1e9);
  if (mine && !own && API) ls.del('qonsort-code-' + pid);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  S.sv = { p, step: 'consent', agree: false, order: ids, i: 0, pre: {}, cells: p.grid.map(n => Array(+n).fill(null)), comments: {}, answers: {}, startedAt: Date.now(), consentAt: null, sel: null, err: '', redo: !!mine, own, access: normCode(codeIn || ls.get('qonsort-code-' + pid) || '') };
  let d = null; try { d = JSON.parse(ls.get(draftKey(pid)) || 'null'); } catch (e) {}
  if (d && d.pv === p.updatedAt && d.order?.length === ids.length && Date.now() - d.savedAt < 7 * 864e5) S.sv.draft = d;
  renderSurvey();
}
const STEPS = () => [['consent', tr('Pristanak', 'Consent')], ['presort', tr('Razvrstavanje', 'Pre-sort')], ['grid', tr('Piramida', 'Grid')], ['comments', tr('Komentari', 'Comments')]];
function renderSurvey() {
  S.view = 'survey';
  const v = S.sv, p = v.p, steps = STEPS(), si = steps.findIndex(s => s[0] === v.step);
  const banner = v.own ? `<div class="test">${tr('Probni prolaz: vi ste autor. Vaš odgovor se čuva označen kao proba i ne ulazi u analizu osim ako ga sami uključite.', 'Test run: you are the author. Your response is saved marked as a test and is excluded from analysis unless you include it.')}${v.redo ? tr(' Prethodni probni odgovor će biti zamijenjen.', ' Your previous test response will be replaced.') : ''} <a href="#p-${p.id}">${tr('Nazad na projekat', 'Back to study')}</a></div>` : '';
  const stepper = si >= 0 ? `<ol class="stepper" aria-label="${tr('Koraci', 'Steps')}">${steps.map(([k, l], i) => `<li class="${i < si ? 'done' : i === si ? 'cur' : ''}"${i === si ? ' aria-current="step"' : ''}><span class="sdot">${i < si ? '✓' : i + 1}</span><span class="slab">${l}</span></li>`).join('')}</ol>` : '';
  const body = { consent: svConsent, presort: svPresort, grid: svGrid, comments: svComments, done: svDone, declined: svDeclined }[v.step]();
  app.innerHTML = banner + `<div class="wrap band sv ${v.step === 'grid' ? 'wide' : 'narrow'}"><p class="eyebrow">${esc(p.title)}</p>${stepper}${body}</div>`;
  if (v.step === 'presort') $('.pcard')?.focus();
  saveDraft();
}
function svConsent() { const v = S.sv, p = v.p;
  return `<h1>${tr('Dobrodošli', 'Welcome')}</h1>${p.intro ? `<p class="lead">${esc(p.intro)}</p>` : ''}
  ${v.draft ? `<div class="resume"><p>${tr('Imate nezavršen odgovor sačuvan u ovom pregledniku.', 'You have an unfinished response saved in this browser.')}</p><div class="row"><button class="btn pri" data-act="resume">${tr('Nastavi gdje sam stao/la', 'Continue where I left off')}</button><button class="btn ghost" data-act="discard">${tr('Počni ispočetka', 'Start over')}</button></div></div>` : ''}
  ${svTimeline()}
  <h2 class="ctitle">${tr('Informacije o istraživanju', 'About this study')}</h2>
  <div class="consent">${esc(p.consent)}</div>
  ${needCode(p) && !v.own ? `<div class="field codefield"><label for="sv-code">${tr('Vaša šifra za učešće', 'Your participant code')}</label><input id="sv-code" data-svcode autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(v.access)}" placeholder="${tr('npr. K7M2QX', 'e.g. K7M2QX')}"><small class="muted">${tr('Šifru ste dobili od istraživača, obično u pozivnom e-mailu ili poruci.', 'The researcher gave you this code, usually in the invitation e-mail or message.')}</small></div>` : ''}
  ${v.err && v.step === 'consent' ? `<p class="warn-t">${esc(v.err)}</p>` : ''}
  <label class="chk big"><input type="checkbox" data-act="agree" ${v.agree ? 'checked' : ''}> ${tr('Pročitao/la sam informacije i dobrovoljno pristajem da učestvujem.', 'I have read the information and voluntarily agree to take part.')}</label>
  ${minAge(p) ? `<label class="chk big"><input type="checkbox" data-act="adult" ${v.adult ? 'checked' : ''}> ${tr(`Potvrđujem da imam ${minAge(p)} ili više godina.`, `I confirm that I am ${minAge(p)} years of age or older.`)}</label>` : ''}
  <div class="row"><button class="btn pri" data-act="start" ${canStart() ? '' : 'disabled'}>${tr('Pristajem i počinjem', 'I agree, start')}</button><button class="btn ghost" data-act="decline">${tr('Ne želim učestvovati', 'I do not want to take part')}</button></div>
  ${PHONE_MQ.matches ? `<p class="muted sm">${tr('Studiju možete uraditi i na telefonu ili tabletu: izjave se slažu dodirom.', 'You can take part on a phone or tablet too: statements are placed by tapping.')}</p>` : ''}`; }
function svTimeline() {
  const I = { doc: '<rect x="13" y="8" width="30" height="40" rx="4"/><path d="M20 18h16M20 25h16M20 32h10"/><path d="M36 42l5 5 9-10"/>',
    piles: '<rect x="6" y="20" width="14" height="20" rx="3"/><rect x="23" y="20" width="14" height="20" rx="3"/><rect x="40" y="20" width="14" height="20" rx="3"/><path d="M13 14v-4M30 14v-4M47 14v-4"/>',
    grid: HIW_ICONS.sort, chat: '<path d="M10 14h40v24H28l-10 9v-9h-8z"/><path d="M18 23h24M18 30h16"/>' };
  const st = [['doc', tr('Pristanak', 'Consent'), tr('Pročitajte informacije ispod i potvrdite da želite učestvovati.', 'Read the information below and confirm that you want to take part.')],
    ['piles', tr('Razvrstavanje', 'Pre-sort'), tr('Svaku izjavu stavite u jednu od tri grupe: ne slažem se, neutralno ili slažem se.', 'Put each statement into one of three piles: disagree, neutral or agree.')],
    ['grid', tr('Piramida', 'Grid'), tr('Rasporedite izjave u piramidu, od najmanjeg do najvećeg slaganja.', 'Arrange the statements in the grid, from most disagree to most agree.')],
    ['chat', tr('Komentari', 'Comments'), tr('Kratko objasnite izjave na krajevima piramide i odgovorite na nekoliko pitanja.', 'Briefly explain the statements at the ends of the grid and answer a few questions.')]];
  return `<section class="tline"><h2>${tr('Šta vas očekuje', 'What to expect')}</h2><ol>${st.map(([ic, t, d], i) => `<li><span class="tl-ico"><svg viewBox="0 0 60 60" aria-hidden="true">${I[ic]}</svg></span><div><b><span class="tl-n">${i + 1}</span>${t}</b><p>${d}</p></div></li>`).join('')}</ol>
    <p class="tl-note">${tr('Ovdje nema tačnih ni pogrešnih odgovora, važno je samo vaše mišljenje. Napredak se čuva u ovom pregledniku, pa možete nastaviti kasnije.', 'There are no right or wrong answers, only your view matters. Your progress is saved in this browser, so you can continue later.')}</p></section>`;
}
const minAge = p => (p.minAge ?? 18);
const canStart = () => { const v = S.sv; return !!v.agree && (!minAge(v.p) || !!v.adult) && (!needCode(v.p) || v.own || normCode(v.access).length >= 4); };
const codeErr = c => c === 'bad_code' ? tr('Ova šifra nije ispravna. Provjerite je i pokušajte ponovo.', 'This code is not valid. Please check it and try again.') : c === 'code_used' ? tr('S ovom šifrom je odgovor već predat. Svaka šifra vrijedi za jedan odgovor; javite se istraživaču ako mislite da je greška.', 'A response has already been submitted with this code. Each code is valid for one response; contact the researcher if you think this is a mistake.') : '';
async function sha256(t) { try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); } catch (e) { return ''; } }
function svDeclined() { return `<h1>${tr('Hvala', 'Thank you')}</h1><p class="lead">${tr('Odlučili ste da ne učestvujete. Ništa nije sačuvano. Možete zatvoriti ovu stranicu.', 'You chose not to take part. Nothing has been saved. You can close this page.')}</p>`; }
const PILES = () => [['-', tr('Ne slažem se', 'Disagree')], ['0', tr('Neutralno', 'Neutral')], ['+', tr('Slažem se', 'Agree')]];
const pk = k => (k === '+' ? 'pos' : k === '-' ? 'neg' : 'neu');
function svPresort() {
  const v = S.sv, p = v.p, N = v.order.length, st = Object.fromEntries(p.statements.map(s => [s.id, s]));
  const piles = PILES().map(([k, l]) => `<div class="pile p${pk(k)}"><b>${l}</b><span>${Object.values(v.pre).filter(x => x === k).length}</span></div>`).join('');
  if (v.i >= N) return `<h1>${tr('Sve izjave su razvrstane', 'All statements are sorted')}</h1><p class="lead">${tr(`U sljedećem koraku izjave iz ove tri grupe slažete u piramidu, od „${esc(p.leftLabel)}“ do „${esc(p.rightLabel)}“.`, `Next you will arrange the statements from these three piles in the grid, from “${esc(p.leftLabel)}” to “${esc(p.rightLabel)}”.`)}</p><div class="piles">${piles}</div>
    <div class="row"><button class="btn" data-act="undo">${tr('Nazad', 'Back')}</button><button class="btn pri" data-act="togrid">${tr('Dalje na piramidu', 'Continue to the grid')}</button></div>`;
  const s = st[v.order[v.i]];
  return `<h1>${tr('Prvo razvrstajte izjave u tri grupe', 'First, sort the statements into three piles')}</h1><p class="muted">${esc(p.instruction)} ${tr('Ne razmišljajte predugo, jer u sljedećem koraku sve možete preraspodijeliti.', 'Don’t overthink it. You can rearrange everything in the next step.') + (TOUCH ? '' : tr(' Tipke: 1, 2, 3; Backspace za nazad.', ' Keys: 1, 2, 3; Backspace to go back.'))}</p>
  <div class="prog"><span style="width:${(v.i / N) * 100}%"></span></div><p class="muted sm">${tr('Izjava', 'Statement')} ${v.i + 1} ${tr('od', 'of')} ${N}</p>
  <div class="pcard" tabindex="-1"><span class="sid">${s.id.slice(1)}</span>${esc(s.text)}</div>
  <div class="pbtns">${PILES().map(([k, l], i) => `<button class="btn ${pk(k)}" data-act="pre" data-v="${k}">${TOUCH ? '' : `<kbd>${i + 1}</kbd> `}${l}</button>`).join('')}</div>
  <div class="piles">${piles}</div>${v.i > 0 ? `<button class="btn ghost" data-act="undo">← ${tr('Nazad na prethodnu izjavu', 'Back to the previous statement')}</button>` : ''}`;
}
function placedSet() { const s = new Set(); for (const c of S.sv.cells) for (const x of c) if (x) s.add(x); return s; }
const PHONE_MQ = matchMedia('(max-width: 700px), (max-height: 500px) and (pointer: coarse), (max-width: 900px) and (pointer: coarse)');
PHONE_MQ.addEventListener?.('change', () => { if (S.view === 'survey' && S.sv?.step === 'grid') renderSurvey(); });
const TOUCH = matchMedia('(pointer: coarse)').matches;
function mActive() {
  const v = S.sv, placed = placedSet();
  if (v.sel && placed.has(v.sel)) return { sid: v.sel, move: true };
  const free = k => v.order.filter(sid => v.pre[sid] === k && !placed.has(sid));
  if (v.mcur && !placed.has(v.mcur)) return { sid: v.mcur };
  for (const k of [v.mpile, '+', '-', '0']) { if (!k) continue; const f = free(k); if (f.length) { v.mcur = f[0]; v.mpile = k; return { sid: f[0] }; } }
  return { sid: null };
}
/* free distribution: each column keeps the suggested slots plus one open slot once it is full */
function normCells() { const v = S.sv, p = v.p; if (!isFree(p)) return;
  v.cells = v.cells.map((col, c) => { const it = col.filter(Boolean), g = +p.grid[c] || 1, n = it.length >= g ? it.length + 1 : g; return [...it, ...Array(n - it.length).fill(null)]; }); }
const FREE_HINT = () => tr('Raspodjela je slobodna: piramida je samo prijedlog, pa u kolonu možete staviti više ili manje izjava.', 'Distribution is free: the grid is only a suggestion, so you can put more or fewer statements in a column.');
function svGridPhone() {
  normCells();
  const v = S.sv, p = v.p, vs = vals(p), st = Object.fromEntries(p.statements.map(s => [s.id, s])), placed = placedSet(), N = p.statements.length;
  const a = mActive(), cur = a.sid, freeN = c => v.cells[c].filter(x => !x).length;
  const posC = sid => v.cells.findIndex(col => col.includes(sid));
  const left = k => v.order.filter(sid => v.pre[sid] === k && !placed.has(sid)).length;
  const bands = vs.map((x, c) => c).reverse().map(c => { const x = vs[c];
    const pole = c === vs.length - 1 ? p.rightLabel : c === 0 ? p.leftLabel : '';
    return `<div class="mband"><div class="mbh" style="background:${tint(x, p.range)};color:${tintInk(x, p.range)}"><b>${sgn(x)}</b>${pole ? `<span>${esc(pole)}</span>` : ''}<em>${v.cells[c].filter(Boolean).length}${isFree(p) ? '' : '/' + v.cells[c].length}</em></div>
      <div class="mbs">${v.cells[c].map(sid => sid ? `<button class="mitem k${pk(v.pre[sid])} ${v.sel === sid ? 'sel' : ''}" data-act="mpick" data-sid="${sid}"><span class="sid">${sid.slice(1)}</span>${esc(st[sid].text)}</button>` : `<span class="mempty"></span>`).join('')}</div></div>`; }).join('');
  const chips = PILES().map(([k, l]) => `<button class="mchip t${pk(k)} ${!a.move && st[cur] && v.pre[cur] === k ? 'on' : ''}" data-act="mpile" data-k="${k}" ${left(k) ? '' : 'disabled'}>${l} <b>${left(k)}</b></button>`).join('');
  const cols = vs.map((x, c) => { const here = a.move && posC(cur) === c, ok = cur && !here && freeN(c) > 0;
    return `<button class="mcol" data-act="mput" data-c="${c}" style="background:${tint(x, p.range)};color:${tintInk(x, p.range)}" ${ok ? '' : 'disabled'} ${here ? 'aria-current="true"' : ''}><b>${sgn(x)}</b><span>${here ? '●' : freeN(c)}</span></button>`; }).join('');
  const panel = cur ? `<div class="mcard k${pk(v.pre[cur])}"><span class="sid">${cur.slice(1)}</span>${esc(st[cur].text)}</div>
      ${a.move ? `<p class="mhint">${tr('Dodirnite kolonu sa slobodnim mjestom ili drugu izjavu u piramidi da ih zamijenite.', 'Tap a column with a free slot, or another statement in the grid to swap them.')}</p>` : ''}
      <div class="mcols" style="--n:${vs.length}">${cols}</div>
      <div class="poles"><span>← ${esc(p.leftLabel)}</span><span>${esc(p.rightLabel)} →</span></div>
      <div class="row nowrap mrow">${a.move ? `<button class="btn sm" data-act="unplace">${tr('Vrati u grupu', 'Return to pile')}</button><button class="btn sm ghost" data-act="mcancel">${tr('Odustani', 'Cancel')}</button>` : `<div class="mchips">${chips}</div>${left(v.pre[cur]) > 1 ? `<button class="btn sm ghost" data-act="mskip">${tr('Sljedeća', 'Next')} ›</button>` : ''}`}</div>`
    : `<p class="mhint">${tr('Sve izjave su na mjestu. Pregledajte piramidu iznad i dodirnite izjavu ako je želite premjestiti.', 'All statements are placed. Look over the grid above and tap a statement if you want to move it.')}</p>`;
  const land = matchMedia('(max-height: 500px)').matches;
  const mp = `<div class="mpanel ${land ? 'static' : ''}">${panel}<div class="mbar"><div class="prog"><span style="width:${(placed.size / N) * 100}%"></span></div><span class="muted sm">${placed.size} / ${N}</span><button class="btn pri sm" data-act="tocomments" ${placed.size === N ? '' : 'disabled'}>${tr('Dalje', 'Continue')}</button></div></div>`;
  return `<h1>${tr('Složite izjave u piramidu', 'Arrange the statements in the grid')}</h1>${isFree(p) ? `<p class="note sm">${FREE_HINT()}</p>` : ''}
  <p class="muted">${esc(p.instruction)}</p>
  <details class="mhow"><summary>${tr('Kako se slaže dodirom', 'How tap sorting works')}</summary><p class="muted sm">${tr('Dodirnite kolonu u koju pripada prikazana izjava. Krenite od izjava s kojima se najviše i najmanje slažete. Postavljenu izjavu dodirnite da je premjestite, zamijenite s drugom ili vratite u grupu.', 'Tap the column where the statement shown belongs. Start with the statements you agree and disagree with most. Tap a placed statement to move it, swap it with another or return it to its pile.')}</p></details>
  ${land ? mp : ''}<div class="mgrid">${bands}</div>${land ? '' : mp}`;
}
function svGrid() {
  if (PHONE_MQ.matches) return svGridPhone();
  normCells();
  const v = S.sv, p = v.p, vs = vals(p), st = Object.fromEntries(p.statements.map(s => [s.id, s])), placed = placedSet(), N = p.statements.length;
  const card = sid => `<div class="qcard k${pk(v.pre[sid])} ${v.sel === sid ? 'sel' : ''}" draggable="true" data-sid="${sid}" data-act="pick" tabindex="0" title="${esc(st[sid].text)}"><span class="sid">${sid.slice(1)}</span>${esc(st[sid].text)}</div>`;
  const cols = vs.map((x, c) => `<div class="col"><div class="col-h" style="background:${tint(x, p.range)};color:${tintInk(x, p.range)}">${sgn(x)}</div>${v.cells[c].map((sid, r) => `<div class="cell ${sid ? 'full' : ''} ${isFree(p) && r >= p.grid[c] ? 'extra' : ''}" data-act="cell" data-c="${c}" data-r="${r}">${sid ? card(sid) : ''}</div>`).join('')}</div>`).join('');
  const trays = PILES().map(([k, l]) => { const items = v.order.filter(sid => v.pre[sid] === k && !placed.has(sid));
    return `<div class="tray t${pk(k)}" data-act="tray"><h3>${l} <span class="muted">(${items.length})</span></h3>${items.map(card).join('') || `<p class="muted sm">${tr('Prazno', 'Empty')}</p>`}</div>`; }).join('');
  const sel = v.sel ? st[v.sel] : null;
  return `<h1>${tr('Složite izjave u piramidu', 'Arrange the statements in the grid')}</h1>${isFree(p) ? `<p class="note sm">${FREE_HINT()}</p>` : ''}<p class="muted">${esc(p.instruction)} ${tr('Prevucite izjavu u polje ili je kliknite pa kliknite polje. Krenite od krajeva: najprije izjave s kojima se najviše i najmanje slažete. Postavljenu izjavu možete premjestiti ili vratiti u grupu.', 'Drag a statement into a slot, or click it and then click a slot. Start from the ends: the statements you agree and disagree with most. Placed statements can be moved or returned to their pile.')}</p>
  <div class="scroll"><div class="qgrid">${cols}</div></div><div class="poles"><span>← ${esc(p.leftLabel)}</span><span>${esc(p.rightLabel)} →</span></div>
  <div class="insp" aria-live="polite"><div id="insp-t">${sel ? `<b>${sel.id.slice(1)}.</b> ${esc(sel.text)}` : `<span class="muted">${tr('Odaberite ili zadržite pokazivač na izjavi da vidite cijeli tekst.', 'Select or hover a statement to read it in full.')}</span>`}</div>
  <div class="row nowrap">${sel && placed.has(v.sel) ? `<button class="btn sm" data-act="unplace">${tr('Vrati u grupu', 'Return to pile')}</button>` : ''}<span class="muted sm">${placed.size} / ${N}</span><button class="btn pri" data-act="tocomments" ${placed.size === N ? '' : 'disabled'}>${tr('Dalje', 'Continue')}</button></div></div>
  <div class="trays">${trays}</div>`;
}
function place(sid, c, r) {
  const v = S.sv; let from = null;
  v.cells.forEach((col, ci) => col.forEach((x, ri) => { if (x === sid) { from = [ci, ri]; col[ri] = null; } }));
  const prev = v.cells[c][r]; v.cells[c][r] = sid;
  if (prev && prev !== sid && from) v.cells[from[0]][from[1]] = prev;
  v.sel = null; renderSurvey();
}
function unplace(sid) { for (const col of S.sv.cells) col.forEach((x, i) => { if (x === sid) col[i] = null; }); S.sv.sel = null; renderSurvey(); }
function extremeSids() { const v = S.sv, p = v.p, e = +p.q.ext, vs = vals(p); if (!e) return [];
  const out = []; for (let c = vs.length - 1; c >= 0; c--) if (Math.abs(vs[c]) > p.range - e && vs[c] > 0) out.push(...v.cells[c]);
  for (let c = 0; c < vs.length; c++) if (Math.abs(vs[c]) > p.range - e && vs[c] < 0) out.push(...v.cells[c]); return out.filter(Boolean); }
function sortMap() { const m = {}, vs = vals(S.sv.p); S.sv.cells.forEach((col, c) => col.forEach(sid => { if (sid) m[sid] = vs[c]; })); return m; }
function sortOverlay() {
  const v = S.sv, p = v.p, vs = vals(p), st = Object.fromEntries(p.statements.map(s => [s.id, s]));
  const bands = vs.map((x, c) => c).reverse().map(c => { const x = vs[c], pole = c === vs.length - 1 ? p.rightLabel : c === 0 ? p.leftLabel : '';
    return `<div class="mband"><div class="mbh" style="background:${tint(x, p.range)};color:${tintInk(x, p.range)}"><b>${sgn(x)}</b>${pole ? `<span>${esc(pole)}</span>` : ''}</div><div class="mbs">${v.cells[c].filter(Boolean).map(sid => `<div class="mitem k${pk(v.pre[sid])}"><span class="sid">${sid.slice(1)}</span>${esc(st[sid].text)}</div>`).join('')}</div></div>`; }).join('');
  return `<div class="sortov" id="sortov" role="dialog" aria-modal="true" aria-label="${tr('Moj sort', 'My sort')}"><div class="sov-bg" data-act="hidesort"></div><div class="sov-box">
    <div class="sov-h"><div><h2>${tr('Vaš sort', 'Your sort')}</h2><p class="muted sm">${tr('Ovdje samo pregledate svoj sort. Ako želite nešto promijeniti, vratite se na piramidu. Komentari koje ste već napisali ostaju sačuvani.', 'Here you can only view your sort. To change something, go back to the grid. Comments you have already written are kept.')}</p></div><button class="btn sm sov-x" data-act="hidesort" aria-label="${tr('Zatvori', 'Close')}">✕</button></div>
    <div class="mgrid">${bands}</div>
    <div class="sov-f"><button class="btn" data-act="backgrid">← ${tr('Nazad na piramidu', 'Back to the grid')}</button><button class="btn pri" data-act="hidesort">${tr('Nastavi s komentarima', 'Continue with comments')}</button></div></div></div>`;
}
function svComments() {
  const v = S.sv, p = v.p, st = Object.fromEntries(p.statements.map(s => [s.id, s])), sm = sortMap(), ex = extremeSids();
  const exHtml = ex.map(sid => `<div class="field ccard"><label for="c-${sid}"><span class="vb" style="background:${tint(sm[sid], p.range)};color:${tintInk(sm[sid], p.range)}">${sgn(sm[sid])}</span> ${esc(st[sid].text)}</label><textarea id="c-${sid}" rows="2" data-c="${sid}" placeholder="${tr('Zašto ste ovu izjavu stavili ovdje?', 'Why did you place this statement here?')}">${esc(v.comments[sid] || '')}</textarea></div>`).join('');
  const qs = allQuestions(p).map(q => { const val = v.answers[q.id] || '', lab = `<label for="q-${q.id}">${esc(q.text)}${q.req ? ' <span class="req">*</span>' : ''}</label>`;
    if (q.type === 'choice') return `<div class="field">${lab}<select id="q-${q.id}" data-q="${q.id}"><option value="">${tr('Odaberite…', 'Choose…')}</option>${q.opts.map(o => `<option ${val === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;
    if (q.type === 'short') return `<div class="field">${lab}<input id="q-${q.id}" data-q="${q.id}" value="${esc(val)}"></div>`;
    return `<div class="field">${lab}<textarea id="q-${q.id}" rows="3" data-q="${q.id}">${esc(val)}</textarea></div>`; }).join('');
  return `${sortOverlay()}<button class="btn sortfab" data-act="showsort"><svg viewBox="0 0 60 60" aria-hidden="true">${HIW_ICONS.sort}</svg>${tr('Moj sort', 'My sort')}</button><h1>${tr('Objasnite svoj izbor', 'Explain your choices')}</h1><p class="muted">${tr('Vaši komentari pomažu da razumijemo zašto ste izjave poredali baš ovako. Pišite slobodno, kratko i svojim riječima.', 'Your comments help us understand why you arranged the statements this way. Write freely, briefly and in your own words.')}</p>
  ${exHtml ? `<h2>${tr('Izjave na krajevima piramide', 'Statements at the ends of the grid')}</h2><p class="muted sm">${tr('Želite se podsjetiti kako ste složili izjave? Kliknite „Moj sort“.', 'Want to see how you arranged the statements? Click “My sort”.')}</p>${exHtml}` : ''}${qs ? `<h2>${tr('Još nekoliko pitanja', 'A few more questions')}</h2>${qs}` : ''}
  ${v.err ? `<p class="warn-t">${esc(v.err)}</p>` : ''}<div class="row"><button class="btn" data-act="backgrid">← ${tr('Nazad na piramidu', 'Back to the grid')}</button><button class="btn pri" data-act="submit">${tr('Predaj odgovore', 'Submit')}</button></div>`;
}
function svDone() { return `<h1>${tr('Hvala na učešću!', 'Thank you for taking part!')}</h1><p class="lead">${tr('Vaši odgovori su sačuvani.', 'Your responses have been saved.')}</p><div class="consent">${tr('Šifra vašeg odgovora', 'Your response code')}: <b>${esc(S.sv.code)}</b>\n${tr('Ako kasnije poželite povući svoje učešće, pošaljite ovu šifru istraživaču.', 'If you later wish to withdraw, send this code to the researcher.')}</div>${S.sv.own ? `<a class="btn" href="#p-${S.sv.p.id}">${tr('Nazad na projekat', 'Back to study')}</a>` : ''}`; }
async function submit(btn) {
  const v = S.sv, p = v.p, miss = allQuestions(p).filter(q => q.req && !String(v.answers[q.id] || '').trim());
  if (miss.length) { v.err = tr('Odgovorite na obavezna pitanja: ', 'Please answer the required questions: ') + miss.map(q => q.text).join('; '); return renderSurvey(); }
  btn.disabled = true; btn.textContent = tr('Čuvam…', 'Saving…');
  const code = rid(6).toUpperCase();
  const r = { code, startedAt: v.startedAt, consentAt: v.consentAt, submittedAt: Date.now(), presort: v.pre, sort: sortMap(), comments: Object.fromEntries(Object.entries(v.comments).filter(([, t]) => t.trim())), answers: v.answers, consent: v.consent || null, test: !!v.own, lang: LANG, projectVersion: p.updatedAt || 0 };
  if (needCode(p) && !v.own && !API) r.access = normCode(v.access);
  try { await store.submit(p.id, r); v.code = code; v.step = 'done'; ls.del(draftKey(p.id)); ls.del('qonsort-code-' + p.id); if (S.p && S.p.id === p.id) S.p = null; renderSurvey(); }
  catch (e) { v.err = codeErr(e?.code) || (e?.code === 'quota_exceeded' ? tr('Baza je puna. Javite se istraživaču.', 'The database is full. Please contact the researcher.') : tr('Spremanje nije uspjelo. Provjerite vezu i pokušajte ponovo. Vaši odgovori su još na ekranu.', 'Saving failed. Check your connection and try again. Your answers are still on screen.')); renderSurvey(); }
}

/* ---------- own-server mode: researcher accounts & legal pages ---------- */
const LEGAL_VERSION = '2026-11-20';
const DOCS = { terms: () => tr('Uslovi korištenja', 'Terms of use'), dpa: () => tr('Ugovor o obradi podataka', 'Data processing agreement'), privacy: () => tr('Politika privatnosti', 'Privacy policy') };
let CONF = null;
async function legalHtml(doc) {
  if (!CONF) { try { CONF = (await api('config')).config; } catch (e) { CONF = {}; } }
  const r = await fetch(`legal/${doc}.${LANG === 'en' ? 'en' : 'bs'}.html`); let h = await r.text();
  for (const [k, v] of Object.entries(CONF || {})) h = h.split(`{{${k}}}`).join(esc(v));
  return h;
}
async function legalView(doc) {
  S.view = 'legal'; loading();
  let h = ''; try { h = await legalHtml(doc); } catch (e) { h = `<p>${tr('Dokument nije dostupan.', 'Document not available.')}</p>`; }
  app.innerHTML = `<div class="wrap band narrow legal"><a class="back" href="#">← ${tr('Nazad', 'Back')}</a>${h}<p class="muted sm">${tr('Verzija', 'Version')} ${LEGAL_VERSION}</p></div>`;
}
async function openLegalModal(doc) { let h = ''; try { h = await legalHtml(doc); } catch (e) {} modal(`<div class="legal">${h}</div><div class="row"><button class="btn pri" data-close>${tr('Zatvori', 'Close')}</button></div>`); }
function authView(mode = S.authMode || 'login') {
  S.view = 'auth'; S.authMode = mode;
  const reset = new URLSearchParams(location.search).get('reset');
  if (reset) mode = 'reset';
  const ACC = { terms: tr('Uslove korištenja', 'Terms of use'), dpa: tr('Ugovor o obradi podataka', 'Data processing agreement'), privacy: tr('Politiku privatnosti', 'Privacy policy') };
  const docLink = d => `<a href="#legal-${d}" data-doc="${d}">${ACC[d]}</a>`;
  const forms = {
    login: `<h2>${tr('Prijava', 'Sign in')}</h2><form data-form="login"><div class="field"><label for="a-email">E-mail</label><input id="a-email" name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="a-pass">${tr('Lozinka', 'Password')}</label><input id="a-pass" name="password" type="password" autocomplete="current-password" required></div>
      <div class="row"><button class="btn pri">${tr('Prijavi se', 'Sign in')}</button><button type="button" class="btn ghost" data-act="authmode" data-m="forgot">${tr('Zaboravljena lozinka?', 'Forgot password?')}</button></div></form>
      <p>${tr('Nemate nalog?', 'No account yet?')} <button class="linkbtn" data-act="authmode" data-m="register">${tr('Registrujte se besplatno', 'Register for free')}</button></p>`,
    register: `<h2>${tr('Registracija istraživača', 'Researcher registration')}</h2>
      <p class="muted">${tr('Nalog je samo za istraživače. Učesnici se ne registruju, nego dobijaju link do vaše studije.', 'Accounts are for researchers only. Participants never register. They receive a link to your study.')}</p>
      <form data-form="register"><div class="field"><label for="r-name">${tr('Ime i prezime', 'Full name')}</label><input id="r-name" name="name" autocomplete="name" required></div>
      <div class="field"><label for="r-inst">${tr('Institucija (neobavezno)', 'Institution (optional)')}</label><input id="r-inst" name="institution" autocomplete="organization"></div>
      <div class="field"><label for="r-email">E-mail</label><input id="r-email" name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="r-pass">${tr('Lozinka (najmanje 10 znakova)', 'Password (at least 10 characters)')}</label><input id="r-pass" name="password" type="password" minlength="10" autocomplete="new-password" required></div>
      <div class="field"><label for="r-pass2">${tr('Ponovite lozinku', 'Repeat password')}</label><input id="r-pass2" name="password2" type="password" minlength="10" autocomplete="new-password" required></div>
      <div class="consentbox"><p><b>${tr('Prije registracije pročitajte i prihvatite:', 'Before registering, read and accept:')}</b></p>
      <label class="chk"><input type="checkbox" name="terms" required> <span>${tr('Prihvatam', 'I accept the')} ${docLink('terms')}.</span></label>
      <label class="chk"><input type="checkbox" name="dpa" required> <span>${tr('Prihvatam', 'I accept the')} ${docLink('dpa')}. ${tr('Razumijem da sam za podatke svojih učesnika ja kontrolor podataka, a platforma obrađivač koji ih obrađuje samo po mojim uputama.', 'I understand that I am the controller of my participants’ data and the platform is a processor acting only on my instructions.')}</span></label>
      <label class="chk"><input type="checkbox" name="privacy" required> <span>${tr('Pročitao/la sam', 'I have read the')} ${docLink('privacy')}.</span></label>
      <label class="chk"><input type="checkbox" name="resp" required> <span>${tr('Razumijem da sam odgovoran/na za pravni osnov obrade, odobrenje etičke komisije, tekst pristanka, zahtjeve učesnika i za podatke koje preuzmem s platforme.', 'I understand that I am responsible for the legal basis of processing, ethics approval, the consent text, participant requests and any data I download from the platform.')}</span></label></div>
      <div class="row"><button class="btn pri">${tr('Napravi nalog', 'Create account')}</button></div></form>
      <p>${tr('Već imate nalog?', 'Already registered?')} <button class="linkbtn" data-act="authmode" data-m="login">${tr('Prijavite se', 'Sign in')}</button></p>`,
    checkmail: `<div class="mailok"><svg viewBox="0 0 48 48" aria-hidden="true"><rect x="6" y="11" width="36" height="26" rx="4"/><path d="M7 13l17 13 17-13"/></svg></div><h2>${tr('Provjerite e-mail', 'Check your e-mail')}</h2>
      <p>${tr(`Poslali smo link za potvrdu na <b>${esc(S.verifyEmail || '')}</b>. Otvorite ga da aktivirate nalog, pa se prijavite.`, `We sent a confirmation link to <b>${esc(S.verifyEmail || '')}</b>. Open it to activate your account, then sign in.`)}</p>
      <p class="muted sm">${tr('Ne vidite e-mail za par minuta? Pogledajte i folder za neželjenu poštu (spam).', 'No e-mail after a few minutes? Check your spam folder too.')}</p>
      <div class="row"><button class="btn" data-act="resendverify">${tr('Pošalji link ponovo', 'Send the link again')}</button><button class="btn ghost" data-act="authmode" data-m="login">${tr('Na prijavu', 'To sign in')}</button></div>`,
    forgot: `<h2>${tr('Nova lozinka', 'Reset password')}</h2><form data-form="forgot"><div class="field"><label for="f-email">E-mail</label><input id="f-email" name="email" type="email" required></div><div class="row"><button class="btn pri">${tr('Pošalji link', 'Send link')}</button><button type="button" class="btn ghost" data-act="authmode" data-m="login">${tr('Nazad', 'Back')}</button></div></form>`,
    reset: `<h2>${tr('Postavite novu lozinku', 'Set a new password')}</h2><form data-form="reset"><div class="field"><label for="n-pass">${tr('Nova lozinka (najmanje 10 znakova)', 'New password (at least 10 characters)')}</label><input id="n-pass" name="password" type="password" minlength="10" autocomplete="new-password" required></div><div class="row"><button class="btn pri">${tr('Sačuvaj', 'Save')}</button></div></form>`
  };
  app.innerHTML = `<section class="hero band"><div class="wrap hero-in auth-in"><div class="authcard">${forms[mode]}<p id="autherr" class="warn-t" role="alert"></p></div>
    <div class="authside">${freePill()}<h2>${tr('Od izjava do gledišta', 'From statements to viewpoints')}<span class="dot">.</span></h2>${heroArt()}</div></div></section>`;
}
async function authSubmit(form) {
  const f = Object.fromEntries(new FormData(form)), kind = form.dataset.form, err = $('#autherr'), btn = form.querySelector('button:not([type=button])');
  err.textContent = ''; btn.disabled = true;
  const msg = { bad_login: tr('Pogrešan e-mail ili lozinka.', 'Wrong e-mail or password.'), exists: tr('Nalog s ovim e-mailom već postoji.', 'An account with this e-mail already exists.'), weak: tr('Lozinka mora imati najmanje 10 znakova.', 'The password must be at least 10 characters.'), rate: tr('Previše pokušaja. Pokušajte ponovo za 15 minuta.', 'Too many attempts. Try again in 15 minutes.'), bad_token: tr('Link je istekao ili nije ispravan.', 'The link has expired or is invalid.'), terms: tr('Potrebno je prihvatiti sve dokumente.', 'All documents must be accepted.') };
  try {
    if (kind === 'login') { ME = (await api('login', { email: f.email, password: f.password })).user; }
    if (kind === 'register') { if (f.password !== f.password2) throw { code: 'mismatch' }; const r = await api('register', { name: f.name, institution: f.institution, email: f.email, password: f.password, accepted: { terms: !!f.terms, dpa: !!f.dpa, privacy: !!f.privacy, responsibility: !!f.resp, version: LEGAL_VERSION, lang: LANG } }); if (r.verify) { S.verifyEmail = f.email; return authView('checkmail'); } ME = r.user; }
    if (kind === 'forgot') { await api('reset_request', { email: f.email, lang: LANG }); err.className = 'good-t'; err.textContent = tr('Ako nalog postoji, poslali smo link za novu lozinku. Provjerite i spam.', 'If the account exists, we sent a reset link. Check your spam folder too.'); btn.disabled = false; return; }
    if (kind === 'reset') { await api('reset', { token: new URLSearchParams(location.search).get('reset'), password: f.password }); history.replaceState(null, '', location.pathname); toast(tr('Lozinka je promijenjena. Prijavite se.', 'Password changed. Please sign in.')); location.hash = 'signin'; return; }
    IS_OWNER = true; paintAccount(); location.hash = ''; route();
  } catch (e) { if (e.code === 'unverified') { S.verifyEmail = f.email; return authView('checkmail'); } err.className = 'warn-t'; err.textContent = e.code === 'mismatch' ? tr('Lozinke se ne podudaraju.', 'Passwords do not match.') : msg[e.code] || tr('Nešto nije uspjelo. Pokušajte ponovo.', 'Something went wrong. Please try again.'); btn.disabled = false; }
}
function paintAccount() { const ft = $('#foot'); if (ft) ft.innerHTML = `<div class="wrap"><span>© ${new Date().getFullYear()} Qonsort Lab ${VERSION} · ${tr('besplatno, bez skrivenih troškova', 'free, no hidden fees')}</span><a href="${pl('methods')}">${tr('Metoda i provjera', 'Methods and validation')}</a>${API ? Object.keys(DOCS).map(d => `<a href="#legal-${d}">${DOCS[d]()}</a>`).join('') : ''}<span class="socs">${socialLinks()}</span></div>`; const el = $('#acct'); if (!el) return; el.innerHTML = !API ? '' : ME ? `<a href="#account" class="acct">${esc(ME.name || ME.email)}</a>` : `<a href="#signin" class="acct">${tr('Prijava', 'Sign in')}</a><a href="#register" class="acct signin">${tr('Registracija', 'Register')}</a>`; }
function accountView() {
  S.view = 'account';
  app.innerHTML = `<div class="wrap band narrow"><a class="back" href="#">← ${tr('Svi projekti', 'All studies')}</a><h1>${tr('Vaš nalog', 'Your account')}</h1>
  <table class="tbl"><tbody><tr><td>${tr('Ime', 'Name')}</td><td>${esc(ME.name)}</td></tr><tr><td>E-mail</td><td>${esc(ME.email)}</td></tr><tr><td>${tr('Institucija', 'Institution')}</td><td>${esc(ME.institution || '-')}</td></tr>
  <tr><td>${tr('Prihvaćeni dokumenti', 'Accepted documents')}</td><td>${tr('verzija', 'version')} ${esc(ME.termsVersion)} · ${dt(ME.termsAt)}</td></tr></tbody></table>
  <p>${Object.keys(DOCS).map(d => `<a href="#legal-${d}">${DOCS[d]()}</a>`).join(' · ')}</p>
  <div class="row"><button class="btn" data-act="exportall">${tr('Preuzmi sve moje podatke (JSON)', 'Download all my data (JSON)')}</button><button class="btn" data-act="logout">${tr('Odjava', 'Sign out')}</button></div>
  <section class="sec"><h2>${tr('Brisanje naloga', 'Delete account')}</h2><p class="muted">${tr('Trajno briše vaš nalog, sve projekte i sve odgovore učesnika. Ovo se ne može poništiti. Prije brisanja preuzmite podatke koji su vam potrebni.', 'Permanently deletes your account, all studies and all participant responses. This cannot be undone. Download anything you need first.')}</p>
  <div class="field"><label for="delpw">${tr('Potvrdite lozinkom', 'Confirm with your password')}</label><input id="delpw" type="password" autocomplete="current-password" style="max-width:320px"></div>
  <button class="btn danger" data-act="delaccount">${tr('Trajno obriši nalog', 'Delete account permanently')}</button></section></div>`;
}

/* ---------- events ---------- */
const ACT = {
  reload: () => route(),
  authmode: t => { const h = { login: 'signin', register: 'register', forgot: 'forgot' }[t.dataset.m]; if (location.hash.slice(1) === h) authView(t.dataset.m); else location.hash = h; },
  async logout() { try { await api('logout', {}); } catch (e) {} ME = null; IS_OWNER = false; S.p = null; paintAccount(); location.hash = ''; route(); },
  async exportall() { try { const j = await api('export_all'); saveFile('qonsort_moji_podaci.json', JSON.stringify(j, null, 2)); } catch (e) { toast(tr('Izvoz nije uspio', 'Export failed')); } },
  async delaccount(t) { const pw = $('#delpw').value; if (!pw) return toast(tr('Upišite lozinku', 'Enter your password')); if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = tr('Sigurno? Kliknite ponovo za trajno brisanje', 'Are you sure? Click again to delete permanently'); return; }
    try { await api('delete_account', { password: pw }); ME = null; IS_OWNER = false; paintAccount(); location.hash = ''; toast(tr('Nalog i svi podaci su obrisani', 'Account and all data deleted')); route(); } catch (e) { toast(e.code === 'bad_login' ? tr('Pogrešna lozinka', 'Wrong password') : tr('Brisanje nije uspjelo', 'Delete failed')); } },
  imptpl: t => downloadTemplate(t.dataset.k),
  impgo: t => importGo(t),
  hfilter: t => { S.hf.f = t.dataset.k; document.querySelectorAll('[data-act=hfilter]').forEach(b => b.setAttribute('aria-pressed', b === t)); $('#scards').innerHTML = studyCards(); },
  async new() { const p = newProject(); try { await store.saveProject(p); } catch (e) { return toast(tr('Spremanje nije uspjelo', 'Saving failed')); } S.p = null; location.hash = 'p-' + p.id; },
  async sample() { const p = sampleProject(); try { await store.saveProject(p); } catch (e) { return toast(tr('Spremanje nije uspjelo', 'Saving failed')); } S.p = null; S.an.sim = true; location.hash = 'p-' + p.id; toast(tr('Probna studija je spremna. Kliknite „Probaj kao učesnik“ ili otvorite Analizu.', 'Demo study ready. Click “Try as participant” or open Analysis.')); },
  tab: t => { flushSave(); S.tab = t.dataset.t; killCharts(); renderProject(); },
  copylink() { const i = $('#lnk'); navigator.clipboard?.writeText(i.value).then(() => toast(tr('Link kopiran', 'Link copied')), () => { i.select(); toast(tr('Označeno. Kopirajte s Ctrl+C', 'Selected. Copy with Ctrl+C')); }); },
  tpl: t => { S.p.consent = consentTpl(t.dataset.l, S.p.retentionMonths || 24); $('#f-cons').value = S.p.consent; markDirty(); },
  suggest() { S.p.grid = suggestGrid(Math.max(S.p.statements.length, 2 * S.p.range + 1), S.p.range); renderSetup(); markDirty(); },
  addq() { S.p.custom.push({ id: 'c' + rid(5), text: '', type: 'long', options: '', req: false }); renderSetup(); markDirty(); },
  delq: t => { S.p.custom.splice(+t.dataset.i, 1); renderSetup(); markDirty(); },
  async save(t) { const p = S.p; if (p.open && projectProblems(p).length) { toast(tr('Projekat ne može biti otvoren: ', 'Cannot open the study: ') + projectProblems(p)[0]); return; }
    t.disabled = true; try { await store.saveProject(p); toast(tr('Projekat sačuvan', 'Study saved')); renderProject(); } catch (e) { toast(tr('Spremanje nije uspjelo', 'Saving failed')); t.disabled = false; } },
  async del() { if (!S.confirmDel) { S.confirmDel = true; return renderSetup(); } clearTimeout(saveT); saveT = null; S.dirty = false; try { await store.deleteProject(S.p.id); } catch (e) { return toast(tr('Brisanje nije uspjelo', 'Delete failed')); } S.p = null; S.confirmDel = false; location.hash = ''; toast(tr('Projekat obrisan', 'Study deleted')); },
  async refresh() { try { await loadResponses(); S.an.flags = null; renderProject(); toast(tr('Osvježeno', 'Refreshed')); } catch (e) { toast(tr('Podaci nisu dostupni', 'Data not available')); } },
  async excl(t) { const p = S.p, u = t.dataset.u; if (t.dataset.test) p.includedTests = t.checked ? [...new Set([...p.includedTests, u])] : p.includedTests.filter(x => x !== u); else p.excluded = t.checked ? p.excluded.filter(x => x !== u) : [...new Set([...p.excluded, u])]; S.an.flags = null;
    try { await store.saveProject(p); } catch (e) { toast(tr('Promjena nije sačuvana', 'Change not saved')); } },
  async delresp(t) { const u = t.dataset.u; if (S.confirmResp !== u) { S.confirmResp = u; return renderResponses(); }
    try { await store.deleteResponse(u, S.p.id); S.responses = S.responses.filter(r => r.uid !== u); S.confirmResp = null; S.an.flags = null; renderProject(); toast(tr('Odgovor obrisan', 'Response deleted')); } catch (e) { toast(tr('Brisanje nije uspjelo', 'Delete failed')); } },
  flag: t => { S.an.loaded = null; const i = +t.dataset.i, j = +t.dataset.j; S.an.flags[i][j] = !S.an.flags[i][j]; if (S.an.flags[i][j]) S.an.flags[i] = S.an.flags[i].map((b, k) => k === j); renderAnalysis(); },
  autoflag() { S.an.flags = null; renderAnalysis(); },
  rot: t => doRotate(+t.dataset.d),
  rotin() { const d = parseFloat($('#rotdeg').value); if (Number.isFinite(d) && d !== 0) doRotate(d); },
  rotundo() { S.an.manual.pop(); S.an.flags = null; renderAnalysis(); },
  async ansave() { const p = S.p, a = S.an, name = ($('#anname').value || '').trim() || `${tr('Analiza', 'Analysis')} ${p.analyses.length + 1}`;
    const x = { id: rid(8), name, at: Date.now(), n: S.res.n, settings: { method: a.method, k: a.k, rot: a.rot, bipolar: a.bipolar, sim: a.sim, manual: clone(a.manual), fx: a.fx, fy: a.fy }, flags: clone(a.flags), data: dataKeys() };
    p.analyses.push(x); try { await store.saveProject(p); a.loaded = name; toast(tr('Analiza sačuvana', 'Analysis saved')); } catch (e) { p.analyses.pop(); toast(tr('Spremanje nije uspjelo', 'Saving failed')); } renderAnalysis(); },
  anload: t => { const x = S.p.analyses.find(y => y.id === t.dataset.id); if (!x) return; Object.assign(S.an, clone(x.settings), { flags: null, loaded: x.name }); compute(); if (!S.res) { renderAnalysis(); return toast(tr('Analizu nije moguće ponoviti: premalo valjanih sortova', 'Cannot reproduce: too few valid sorts')); }
    const same = JSON.stringify(dataKeys()) === JSON.stringify(x.data); if (same) S.an.flags = clone(x.flags); renderAnalysis();
    toast(same ? tr('Analiza učitana', 'Analysis loaded') : tr('Učitano, ali skup odgovora se promijenio, pa je označavanje vraćeno na automatsko', 'Loaded, but the set of responses has changed, so flags were reset to automatic')); },
  async andel(t) { const id = t.dataset.id; if (S.confirmAn !== id) { S.confirmAn = id; return renderAnalysis(); } S.p.analyses = S.p.analyses.filter(x => x.id !== id); S.confirmAn = null; try { await store.saveProject(S.p); } catch (e) { toast(tr('Brisanje nije sačuvano', 'Delete not saved')); } renderAnalysis(); },
  rotclear() { S.an.manual = []; S.an.flags = null; renderAnalysis(); },
  img: t => exportImage(t.dataset.k, t.dataset.f),
  imglight: t => { S.imgLight = t.checked; },
  arr: t => { S.an.arr = +t.dataset.j; renderAnalysis(); },
  crib: t => { const y = window.scrollY; S.an.crib = +t.dataset.j; renderAnalysis(); window.scrollTo(0, y); },
  exp: t => { const r = EXPORTS[t.dataset.k](); if (r) saveFile(/^qonsortlab_/.test(r[0]) ? r[0] : 'qonsortlab_' + r[0], r[1]); },
  expxlsx() { exportWorkbook(); },
  copycite: t => { const { apa, bib } = citeTexts(); const txt = t.dataset.k === 'bib' ? bib : apa.replace(/<\/?i>/g, '');
    navigator.clipboard?.writeText(txt).then(() => toast(tr('Kopirano', 'Copied')), () => { const el = $(t.dataset.k === 'bib' ? '#cite-bib' : '#cite-apa'); if (el) { el.hidden = false; toast(tr('Označite i kopirajte ručno', 'Select and copy manually')); } }); },
  rscript() { const r = rScript(); if (r) saveFile(r[0], new Blob([r[1]], { type: 'text/plain;charset=utf-8' })); },
  gencodes() { const n = Math.max(1, Math.min(500, parseInt($('#f-ncodes').value) || 0)); S.p.codes = [...(S.p.codes || []), ...makeCodes(n, S.p.codes || [])]; renderSetup(); markDirty(); toast(tr(`Napravljeno ${n} šifri`, `${n} codes created`)); },
  copycodes() { navigator.clipboard?.writeText((S.p.codes || []).join('\n')).then(() => toast(tr('Kopirano', 'Copied')), () => {}); },
  codescsv() { const p = S.p, used = new Set(S.responses.filter(r => r.submittedAt && r.access).map(r => r.access)); saveFile('qonsortlab_' + H('sifre', 'codes') + '.csv', new Blob([csv([[H('sifra', 'code'), H('licni_link', 'personal_link'), H('iskoristena', 'used')], ...(p.codes || []).map(c => [c, codeLink(p, c), used.has(c) ? H('da', 'yes') : H('ne', 'no')])])], { type: 'text/csv;charset=utf-8' })); },
  delcodes() { if (!S.confirmCodes) { S.confirmCodes = true; return renderSetup(); } S.confirmCodes = false; const used = new Set(S.responses.filter(r => r.submittedAt && r.access).map(r => r.access)); S.p.codes = (S.p.codes || []).filter(c => used.has(c)); renderSetup(); markDirty(); },
  async dup(btn) { const p = S.p, c = clone(p), n = newProject();
    Object.assign(c, { id: n.id, title: (p.title || '') + tr(' (kopija)', ' (copy)'), open: false, codes: [], excluded: [], includedTests: [], analyses: [], createdAt: Date.now(), updatedAt: Date.now() }); delete c.counts; delete c.isOwner;
    btn.disabled = true; try { await flushSave(); await store.saveProject(c); } catch (e) { btn.disabled = false; return toast(tr('Kopiranje nije uspjelo', 'Copy failed')); }
    S.p = null; S.tab = 'setup'; location.hash = 'p-' + c.id; toast(tr('Kopija je napravljena, bez odgovora. Zatvorena je dok je ne otvorite.', 'Copy created, without responses. It stays closed until you open it.')); },
  copymeth() { navigator.clipboard?.writeText($('#methpara').textContent).then(() => toast(tr('Kopirano', 'Copied')), () => {}); },
  copyr() { navigator.clipboard?.writeText($('#rcode').textContent).then(() => toast(tr('Kopirano', 'Copied')), () => toast(tr('Označite kod i kopirajte ručno', 'Select the code and copy it manually'))); },
  agree: t => { S.sv.agree = t.checked; $('[data-act="start"]').disabled = !canStart(); },
  adult: t => { S.sv.adult = t.checked; $('[data-act="start"]').disabled = !canStart(); },
  async start(btn) { const v = S.sv, p = v.p; if (!canStart()) return;
    if (needCode(p) && !v.own) { v.access = normCode(v.access); v.err = '';
      if (API) { btn.disabled = true; try { await store.progress(p.id, 'presort', v.startedAt, v.access); } catch (e) { v.err = codeErr(e?.code) || tr('Provjera šifre nije uspjela. Provjerite vezu i pokušajte ponovo.', 'Could not check the code. Check your connection and try again.'); return renderSurvey(); } }
      else if (!(p.codes || []).includes(v.access)) { v.err = codeErr('bad_code'); return renderSurvey(); }
      ls.set('qonsort-code-' + p.id, v.access); }
    v.consentAt = Date.now();
    v.consent = { text: p.consent, sha256: await sha256(p.consent), at: v.consentAt, minAge: minAge(p), ageConfirmed: !!minAge(p) && !!v.adult, lang: LANG, projectVersion: p.updatedAt || 0 };
    v.step = 'presort'; track('presort'); renderSurvey(); },
  resume() { const v = S.sv, d = v.draft; Object.assign(v, { order: d.order, i: d.i, pre: d.pre, cells: d.cells, comments: d.comments || {}, answers: d.answers || {}, startedAt: d.startedAt, consentAt: d.consentAt, consent: d.consent, adult: d.adult, step: d.step === 'consent' ? 'presort' : d.step, sel: null, draft: null }); renderSurvey(); },
  discard() { ls.del(draftKey(S.sv.p.id)); S.sv.draft = null; renderSurvey(); },
  decline() { S.sv.step = 'declined'; ls.del(draftKey(S.sv.p.id)); renderSurvey(); },
  pre: t => presort(t.dataset.v),
  undo() { const v = S.sv; if (v.i > 0) { v.i--; delete v.pre[v.order[v.i]]; renderSurvey(); } },
  togrid() { S.sv.step = 'grid'; track('grid'); renderSurvey(); },
  pick: (t, e) => { e.stopPropagation(); const v = S.sv, sid = t.dataset.sid;
    if (v.sel && v.sel !== sid) { const cell = t.closest('.cell'); if (cell) return place(v.sel, +cell.dataset.c, +cell.dataset.r); }
    v.sel = v.sel === sid ? null : sid; renderSurvey(); },
  cell: t => { if (S.sv.sel) place(S.sv.sel, +t.dataset.c, +t.dataset.r); },
  tray: () => { const v = S.sv; if (v.sel && placedSet().has(v.sel)) unplace(v.sel); },
  mput: t => { const v = S.sv, a = mActive(); if (!a.sid) return; const c = +t.dataset.c; let r = v.cells[c].indexOf(null); if (r < 0 && isFree(v.p)) { v.cells[c].push(null); r = v.cells[c].length - 1; } if (r < 0) return; if (!a.move) v.mpile = v.pre[a.sid]; v.mcur = null; place(a.sid, c, r); },
  mpick: t => { const v = S.sv, sid = t.dataset.sid, placed = placedSet();
    if (v.sel && v.sel !== sid && placed.has(v.sel)) { const c = v.cells.findIndex(col => col.includes(sid)); return place(v.sel, c, v.cells[c].indexOf(sid)); }
    v.sel = v.sel === sid ? null : sid; renderSurvey(); },
  mcancel() { S.sv.sel = null; renderSurvey(); },
  mpile: t => { const v = S.sv, placed = placedSet(), f = v.order.filter(sid => v.pre[sid] === t.dataset.k && !placed.has(sid)); if (f.length) { v.mcur = f[0]; v.mpile = t.dataset.k; v.sel = null; renderSurvey(); } },
  mskip() { const v = S.sv, placed = placedSet(), k = v.pre[v.mcur], f = v.order.filter(sid => v.pre[sid] === k && !placed.has(sid)); if (f.length > 1) { v.mcur = f[(f.indexOf(v.mcur) + 1) % f.length]; renderSurvey(); } },
  unplace() { unplace(S.sv.sel); },
  tocomments() { if (isFree(S.sv.p) && S.sv.cells.filter(c => c.some(Boolean)).length < 2) return toast(tr('Rasporedite izjave u barem dvije kolone.', 'Spread the statements over at least two columns.'));
    S.sv.step = 'comments'; S.sv.sel = null; track('comments'); renderSurvey(); },
  async resendverify(t) { t.disabled = true; try { await api('resend_verify', { email: S.verifyEmail, lang: LANG }); toast(tr('Link je poslan ponovo.', 'The link was sent again.')); } catch (e) { toast(e.code === 'rate' ? tr('Previše pokušaja. Pokušajte kasnije.', 'Too many attempts. Try again later.') : tr('Nije uspjelo. Pokušajte ponovo.', 'That did not work. Please try again.')); } setTimeout(() => { t.disabled = false; }, 20000); },
  stadd() { S.stEdit.list.push(''); stRedraw(S.stEdit.list.length - 1); },
  stdel: t => { const i = +t.dataset.i; S.stEdit.list.splice(i, 1); if (!S.stEdit.list.length) S.stEdit.list.push(''); stRedraw(Math.max(0, i - 1), true); stSync(); },
  stbulk() { const b = $('#stbulk'); b.hidden = !b.hidden; if (!b.hidden) $('#f-stbulk').focus(); },
  stbulkadd() { const lines = $('#f-stbulk').value.split('\n').map(x => x.replace(/^\s*(\d+[.)]|[-•*])\s+/, '').trim()).filter(Boolean); if (!lines.length) return;
    const L = S.stEdit.list; while (L.length && !L[L.length - 1].trim()) L.pop(); L.push(...lines); $('#f-stbulk').value = ''; $('#stbulk').hidden = true; stRedraw(); stSync(); toast(tr(`Dodano izjava: ${lines.length}`, `Statements added: ${lines.length}`)); },
  showsort() { $('#sortov')?.classList.add('on'); $('#sortov .sov-x')?.focus(); },
  hidesort() { $('#sortov')?.classList.remove('on'); },
  backgrid() { S.sv.step = 'grid'; S.sv.err = ''; renderSurvey(); },
  submit: t => submit(t)
};
function doRotate(d) { const a = S.an; a.loaded = null; const k = S.res?.k || 0, p = Math.min(a.fx, k - 1), q = Math.min(a.fy, k - 1); if (p === q) return; const last = a.manual[a.manual.length - 1];
  if (last && last.p === p && last.q === q) { last.deg = Math.round((last.deg + d) * 100) / 100; if (!last.deg) a.manual.pop(); } else a.manual.push({ p, q, deg: d }); a.flags = null; renderAnalysis(); }
function track(step) { const v = S.sv; if (!v || (MODE === 'db' && !MY_ID)) return; store.progress(v.p.id, step, v.startedAt, v.access).catch(() => {}); }
function presort(k) { const v = S.sv; if (v.i >= v.order.length) return; v.pre[v.order[v.i]] = k; v.i++; renderSurvey(); }
let draftT;
document.addEventListener('click', e => { const a = e.target.closest('a[href="#"]'); if (a && pageFromPath()) { e.preventDefault(); location.href = '/'; } });
app.addEventListener('click', e => { const t = e.target.closest('[data-act]'); if (!t || t.tagName === 'SELECT') return; const f = ACT[t.dataset.act]; if (f) f(t, e); });
app.addEventListener('submit', e => { const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault(); authSubmit(f); });
app.addEventListener('click', e => { const a = e.target.closest('a[data-doc]'); if (a && S.view === 'auth') { e.preventDefault(); openLegalModal(a.dataset.doc); } });
app.addEventListener('change', e => { const t = e.target;
  if (t.dataset.actChange === 'range') { const r = +t.value; S.p.range = r; S.p.grid = suggestGrid(Math.max(S.p.statements.length, 2 * r + 1), r); renderSetup(); return markDirty(); }
  if (t.dataset.actChange === 'sep') { S.sep = t.value; return renderExport(); }
  if (t.dataset.an) { const k = t.dataset.an; S.an[k] = t.type === 'checkbox' ? t.checked : ['k', 'fx', 'fy'].includes(k) ? +t.value : t.value; S.an.loaded = null; if (['method', 'k', 'rot', 'sim', 'orient'].includes(k)) resetAnalysis(); else if (k === 'bipolar') S.an.flags = null; return renderAnalysis(); }
  if (t.dataset.acc) { S.p.access = t.dataset.acc; renderSetup(); markDirty(); }
  if (t.dataset.dist) { S.p.dist = t.dataset.dist; renderSetup(); markDirty(); }
  if (t.dataset.f === 'lang') { S.p.lang = t.value; markDirty(); }
  if (t.dataset.f === 'retentionMonths') { S.p.retentionMonths = +t.value; renderSetup(); markDirty(); }
  if (t.dataset.qf === 'ext') { S.p.q.ext = +t.value; markDirty(); }
  if (t.dataset.cf === 'type') { S.p.custom[+t.dataset.cq].type = t.value; renderSetup(); markDirty(); }
  if (t.dataset.q !== undefined && t.tagName === 'SELECT') { S.sv.answers[t.dataset.q] = t.value; saveDraft(); }
});
app.addEventListener('input', e => { const t = e.target;
  if (t.dataset.f && !['lang', 'retentionMonths'].includes(t.dataset.f)) { const f = t.dataset.f;
    if (f === 'open' || f === 'notify') S.p[f] = t.checked; else if (f === 'minAge') S.p.minAge = Math.max(0, parseInt(t.value) || 0); else if (f === 'retentionMonths') S.p.retentionMonths = +t.value; else S.p[f] = t.value;
    if (f === 'title') $('#ptitle').textContent = t.value;
    if (f === 'open') { const pl = $('.phead .pill'); if (pl) { pl.className = 'pill' + (t.checked ? ' on' : ''); pl.textContent = t.checked ? tr('Otvoreno za učesnike', 'Open to participants') : tr('Zatvoreno', 'Closed'); } }
    updateSetupStatus(); markDirty(); }
  if (t.dataset.sti !== undefined) { const v = t.value; if (v.includes('\n')) { const parts = v.split('\n').map(x => x.trim()).filter(Boolean); S.stEdit.list.splice(+t.dataset.sti, 1, ...(parts.length ? parts : [''])); stRedraw(+t.dataset.sti + Math.max(0, parts.length - 1), true); } else { S.stEdit.list[+t.dataset.sti] = v; stGrow(t); } stSync(); }
  if (t.dataset.g !== undefined) { S.p.grid[+t.dataset.g] = Math.max(0, parseInt(t.value) || 0); updateSetupStatus(); markDirty(); }
  if (t.dataset.qf && t.type === 'checkbox') { S.p.q[t.dataset.qf] = t.checked; markDirty(); }
  if (t.dataset.cq !== undefined && t.dataset.cf !== 'type') { const c = S.p.custom[+t.dataset.cq]; c[t.dataset.cf] = t.type === 'checkbox' ? t.checked : t.value; markDirty(); }
  if (t.dataset.c) S.sv.comments[t.dataset.c] = t.value;
  if (t.dataset.svcode !== undefined) { S.sv.access = t.value; const b = $('[data-act="start"]'); if (b) b.disabled = !canStart(); }
  if (t.dataset.q !== undefined && t.tagName !== 'SELECT') S.sv.answers[t.dataset.q] = t.value;
  if (S.view === 'survey') { clearTimeout(draftT); draftT = setTimeout(saveDraft, 600); }
});
app.addEventListener('keydown', e => { const t = e.target; if (t.dataset?.sti === undefined) return; const i = +t.dataset.sti;
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const a = t.value.slice(0, t.selectionStart), b = t.value.slice(t.selectionEnd); S.stEdit.list[i] = a; S.stEdit.list.splice(i + 1, 0, b); stRedraw(i + 1); stSync(); }
  else if (e.key === 'Backspace' && t.value === '' && S.stEdit.list.length > 1) { e.preventDefault(); S.stEdit.list.splice(i, 1); stRedraw(Math.max(0, i - 1), true); stSync(); }
  else if (e.key === 'ArrowUp' && t.selectionStart === 0 && i > 0) { e.preventDefault(); stRedraw(i - 1, true); }
  else if (e.key === 'ArrowDown' && t.selectionStart === t.value.length && i < S.stEdit.list.length - 1) { e.preventDefault(); stRedraw(i + 1, true); } });
app.addEventListener('dragstart', e => { const c = e.target.closest?.('.qcard'); if (!c) return; e.dataTransfer.setData('text/plain', c.dataset.sid); e.dataTransfer.effectAllowed = 'move'; c.classList.add('drag'); });
app.addEventListener('dragend', e => e.target.closest?.('.qcard')?.classList.remove('drag'));
app.addEventListener('dragover', e => { const z = e.target.closest('.cell:not(.ro), .tray'); if (z) { e.preventDefault(); z.classList.add('over'); } });
app.addEventListener('dragleave', e => e.target.closest?.('.cell, .tray')?.classList.remove('over'));
app.addEventListener('drop', e => { const z = e.target.closest('.cell:not(.ro), .tray'); if (!z || !S.sv) return; e.preventDefault(); const sid = e.dataTransfer.getData('text/plain'); if (!sid) return;
  if (z.classList.contains('cell')) place(sid, +z.dataset.c, +z.dataset.r); else unplace(sid); });
app.addEventListener('mouseover', e => { const c = e.target.closest?.('.qcard'); const el = $('#insp-t'); if (!c || !el || S.sv?.sel) return; const s = S.sv.p.statements.find(x => x.id === c.dataset.sid); if (s) el.innerHTML = `<b>${s.id.slice(1)}.</b> ${esc(s.text)}`; });
document.addEventListener('keydown', e => { const v = S.sv; if (!v || S.view !== 'survey') return; if (e.key === 'Escape' && $('#sortov.on')) { $('#sortov').classList.remove('on'); return; }
  if (v.step === 'presort' && !e.target.closest('input,textarea,select')) { if (e.key === '1') presort('-'); else if (e.key === '2') presort('0'); else if (e.key === '3') presort('+'); else if (e.key === 'Backspace') { e.preventDefault(); ACT.undo(); } }
  if (v.step === 'grid' && e.key === 'Enter' && e.target.classList?.contains('qcard')) ACT.pick(e.target, e);
  if (v.step === 'grid' && e.key === 'Escape' && v.sel) { v.sel = null; renderSurvey(); } });

/* ---------- init ---------- */
(async () => {
  setLang(LANG, false); loading();
  if (API) { const vt = new URLSearchParams(location.search).get('verify'); if (vt) { history.replaceState(null, '', location.pathname + location.hash); try { ME = (await api('verify', { token: vt })).user; S.toastAfter = tr('E-mail je potvrđen. Dobro došli!', 'E-mail confirmed. Welcome!'); } catch (e) { S.toastAfter = tr('Link za potvrdu nije važeći ili je već iskorišten. Prijavite se ili zatražite novi link.', 'The confirmation link is invalid or already used. Sign in or ask for a new link.'); } }
    if (!ME) { try { ME = (await api('me')).user; } catch (e) { ME = null; } } try { CONF = (await api('config')).config; } catch (e) {} IS_OWNER = !!ME; paintChrome(); paintAccount(); if (S.toastAfter) { setTimeout(() => toast(S.toastAfter), 300); } return route(); }
  if (window.claude?.use) {
    try {
      const [db, u, dl] = await Promise.all([claude.use('db'), claude.use('user'), claude.use('downloads')]);
      DL = dl; USER = u;
      if (db) { DB = db; MODE = 'db'; MY_ID = u ? await u.id() : null; IS_OWNER = u ? !!(await u.isOwner()) : false; }
    } catch (e) { DB = null; MODE = 'local'; }
  }
  paintChrome(); paintAccount(); route();
})();
}
