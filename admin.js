'use strict';

const status = document.getElementById('status');
const login = document.getElementById('login');
const editor = document.getElementById('editor');
const list = document.getElementById('players');
const search = document.getElementById('search');
const team = document.getElementById('team');
const logout = document.getElementById('logout');
const refreshIndicator = document.getElementById('refresh-indicator');
const cambiList = document.getElementById('cambi-list');
const teamSummary = document.getElementById('team-summary');
const limitAll = document.getElementById('limit-all');
const limitAllValue = document.getElementById('limit-all-value');
const resetAll = document.getElementById('reset-all');
let players = [];
let teams = new Map();
let cambi = new Map();
let cambiCards = new Map();
let pending = 0;
let busy = false;
let refreshing = false;

async function api(path, options = {}) {
    if (!navigator.onLine) throw new Error('Sei offline. Connettiti a Internet per continuare.');
    let response;
    try {
        response = await fetch(`./api/${path}`, {
            cache: 'no-store', credentials: 'same-origin', ...options,
            headers: { 'Content-Type': 'application/json', ...options.headers }
        });
    } catch { throw new Error('Connessione non disponibile. Riprova tra poco.'); }
    let body;
    try { body = await response.json(); } catch {
        throw new Error(response.status === 429 ? 'Troppi tentativi. Riprova tra un minuto.' : 'Servizio non disponibile. Riprova tra poco.');
    }
    if (response.status === 401 && path !== 'admin-session') showLogin();
    if (!response.ok) {
        const error = new Error(body.error || 'Impossibile completare la richiesta.');
        error.body = body;
        throw error;
    }
    return body;
}

// Same rule as the server: on loan, a player belongs to the borrowing team's list.
const rosaTeamId = player => player.prestito_a_fantasquadra_id ?? player.fantasquadra_id;
const teamName = id => (teams.get(id)?.nome ?? '').trim();
const formatDate = value => new Date(value).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' });

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function showLogin() {
    login.hidden = false;
    editor.hidden = true;
    logout.hidden = true;
    players = [];
    cambi = new Map();
    list.replaceChildren();
    cambiList.replaceChildren();
    cambiCards = new Map();
}

function controlsLocked() {
    return busy || refreshing || !navigator.onLine;
}

function moveOf(player) {
    const state = cambi.get(rosaTeamId(player));
    if (state?.uscite.includes(player.nome)) return 'Esce';
    if (state?.entrate.includes(player.nome)) return 'Entra';
    return '';
}

function counterText(state) {
    return state ? `Cambi ${state.usati}/${state.limite}` : '';
}

function movesText(state) {
    const parts = [];
    if (state.uscite.length) parts.push(`Escono: ${state.uscite.join(', ')}`);
    if (state.entrate.length) parts.push(`Entrano: ${state.entrate.join(', ')}`);
    return parts.length ? parts.join(' · ') : 'Nessun cambio dall’ultimo azzeramento.';
}

function decorate(card) {
    const player = players.find(candidate => candidate.nome === card.dataset.playerName);
    if (!player) return;
    const state = cambi.get(rosaTeamId(player));
    card.querySelector('.player-team').textContent = [teamName(rosaTeamId(player)) || player.squadra, counterText(state)]
        .filter(Boolean).join(' · ');
    const tag = card.querySelector('.move-tag');
    const move = moveOf(player);
    tag.textContent = move;
    tag.hidden = !move;
    tag.classList.toggle('in', move === 'Entra');
}

function renderTeamSummary() {
    const state = cambi.get(Number(team.value));
    teamSummary.hidden = !state;
    if (!state) return;
    teamSummary.classList.toggle('full', state.usati >= state.limite);
    teamSummary.replaceChildren(
        element('strong', '', `Cambi usati: ${state.usati} di ${state.limite}`),
        element('div', '', movesText(state))
    );
}

function buildCambiCards() {
    cambiCards = new Map();
    cambiList.replaceChildren();
    for (const [id, info] of teams) {
        const root = element('div', 'cambi-card');
        const head = element('div', 'cambi-head');
        const counter = element('span', 'cambi-counter');
        head.append(element('strong', '', info.nome.trim()), counter);
        const moves = element('div', 'cambi-moves');
        const resetAt = element('div', 'cambi-reset-at');
        const form = element('form', 'inline-form');
        const inputId = `limit-${id}`;
        const label = element('label', '', 'Limite cambi');
        label.htmlFor = inputId;
        const row = element('div', 'inline-row');
        const input = element('input');
        Object.assign(input, { id: inputId, type: 'number', min: '0', max: '99', step: '1', required: true, inputMode: 'numeric' });
        const save = element('button', '', 'Salva');
        save.type = 'submit';
        save.setAttribute('aria-label', `Salva limite di ${info.nome.trim()}`);
        const reset = element('button', 'secondary', 'Azzera');
        reset.type = 'button';
        reset.setAttribute('aria-label', `Azzera contatore cambi di ${info.nome.trim()}`);
        row.append(input, save, reset);
        form.append(label, row);
        form.addEventListener('submit', event => {
            event.preventDefault();
            void cambiAction({ azione: 'limite', limite: Number(input.value), fantasquadra_id: id },
                `Limite di ${info.nome.trim()} impostato a ${input.value}.`);
        });
        reset.addEventListener('click', () => {
            if (!confirm(`Azzerare il contatore dei cambi di ${info.nome.trim()}? Le convocazioni restano invariate.`)) return;
            void cambiAction({ azione: 'reset', fantasquadra_id: id }, `Contatore di ${info.nome.trim()} azzerato.`);
        });
        root.append(head, moves, resetAt, form);
        cambiList.append(root);
        cambiCards.set(id, { root, counter, moves, resetAt, input, buttons: [save, reset] });
    }
}

function renderCambi() {
    for (const [id, card] of cambiCards) {
        const state = cambi.get(id);
        if (!state) continue;
        card.root.classList.toggle('full', state.usati >= state.limite);
        card.counter.textContent = `${state.usati}/${state.limite}`;
        card.moves.textContent = movesText(state);
        card.resetAt.textContent = state.azzerato_il ? `Ultimo azzeramento: ${formatDate(state.azzerato_il)}` : '';
        if (document.activeElement !== card.input) card.input.value = String(state.limite);
        for (const button of card.buttons) button.disabled = controlsLocked();
        card.input.disabled = controlsLocked();
    }
    for (const control of [limitAllValue, limitAll.querySelector('button'), resetAll]) control.disabled = controlsLocked();
    renderTeamSummary();
    for (const card of list.querySelectorAll('.player')) decorate(card);
}

function updateCambi(states) {
    for (const state of states) cambi.set(state.fantasquadra_id, state);
    renderCambi();
}

function render() {
    const query = search.value.toLocaleLowerCase('it');
    const selectedTeam = Number(team.value);
    const visible = players.filter(player => !player.deleted &&
        player.nome.toLocaleLowerCase('it').includes(query) && (!selectedTeam || rosaTeamId(player) === selectedTeam));
    list.replaceChildren();
    if (!visible.length) list.append(element('p', '', 'Nessun giocatore trovato.'));
    for (const player of visible) {
        const card = element('div', 'player');
        card.dataset.playerName = player.nome;
        const info = element('div', 'player-info');
        const name = element('div', 'player-name', player.nome);
        name.append(' ', element('span', 'move-tag'));
        info.append(name, element('div', 'player-team'));
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.dataset.playerName = player.nome;
        checkbox.setAttribute('role', 'switch');
        checkbox.setAttribute('aria-label', `Convocato: ${player.nome}`);
        checkbox.checked = player.saving ? player.requested : player.convocato;
        checkbox.disabled = !!player.saving || controlsLocked();
        label.append(checkbox, document.createTextNode('Convocato'));
        checkbox.addEventListener('change', () => save(player, checkbox));
        card.append(info, label);
        list.append(card);
        decorate(card);
    }
    renderTeamSummary();
}

async function loadPlayers() {
    const [result, counters] = await Promise.all([api('players'), api('cambi')]);
    players = result.giocatori;
    teams = new Map(result.fantasquadre.filter(t => !t.deleted).map(t => [t.id, t]));
    cambi = new Map(counters.fantasquadre.map(state => [state.fantasquadra_id, state]));
    const selected = team.value;
    team.replaceChildren(new Option('Tutte le squadre', ''));
    for (const [id, info] of [...teams].sort((a, b) => a[1].nome.trim().localeCompare(b[1].nome.trim(), 'it'))) {
        team.append(new Option(info.nome.trim(), String(id)));
    }
    team.value = teams.has(Number(selected)) ? selected : '';
    login.hidden = true;
    editor.hidden = false;
    logout.hidden = false;
    buildCambiCards();
    render();
    renderCambi();
    status.textContent = '';
}

async function save(player, checkbox) {
    const requested = checkbox.checked;
    player.saving = true;
    player.requested = requested;
    pending++;
    checkbox.disabled = true;
    logout.disabled = true;
    status.textContent = `Salvataggio di ${player.nome}…`;
    try {
        const saved = await api('players', { method: 'PATCH', body: JSON.stringify({ nome: player.nome, convocato: requested }) });
        player.convocato = saved.convocato;
        if (saved.cambi) updateCambi([saved.cambi]);
        status.textContent = `Convocato salvato per ${player.nome}.`;
    } catch (error) {
        if (error.body?.cambi) {
            updateCambi([error.body.cambi]);
            status.textContent = error.message;
        } else {
            status.textContent = `${error.message} Il valore visualizzato è l’ultimo confermato. Trascina verso il basso dall’inizio della pagina per verificare.`;
        }
    } finally {
        player.saving = false;
        delete player.requested;
        pending--;
        checkbox.checked = player.convocato;
        checkbox.disabled = controlsLocked();
        for (const control of list.querySelectorAll('input[data-player-name]')) {
            if (control.dataset.playerName === player.nome) {
                control.checked = player.convocato;
                control.disabled = controlsLocked();
            }
        }
        logout.disabled = pending > 0 || refreshing;
    }
}

function setBusy(value) {
    busy = value;
    for (const control of list.querySelectorAll('input[data-player-name]')) {
        const player = players.find(candidate => candidate.nome === control.dataset.playerName);
        control.disabled = !!player?.saving || controlsLocked();
    }
    renderCambi();
}

async function cambiAction(body, message) {
    if (busy || pending || refreshing) return;
    setBusy(true);
    logout.disabled = true;
    status.textContent = 'Salvataggio in corso…';
    try {
        const result = await api('cambi', { method: 'POST', body: JSON.stringify(body) });
        updateCambi(result.fantasquadre);
        status.textContent = message;
    } catch (error) { status.textContent = error.message; }
    finally {
        setBusy(false);
        logout.disabled = pending > 0 || refreshing;
    }
}

limitAll.addEventListener('submit', event => {
    event.preventDefault();
    if (!confirm(`Impostare il limite a ${limitAllValue.value} cambi per tutte le fantasquadre?`)) return;
    void cambiAction({ azione: 'limite', limite: Number(limitAllValue.value) },
        `Limite impostato a ${limitAllValue.value} per tutte le fantasquadre.`);
});

resetAll.addEventListener('click', () => {
    if (!confirm('Azzerare i contatori dei cambi di tutte le fantasquadre? Le convocazioni restano invariate.')) return;
    void cambiAction({ azione: 'reset' }, 'Contatori di tutte le fantasquadre azzerati.');
});

login.addEventListener('submit', async event => {
    event.preventDefault();
    const button = login.querySelector('button');
    button.disabled = true;
    status.textContent = 'Accesso in corso…';
    try {
        await api('admin-session', { method: 'POST', body: JSON.stringify({ password: document.getElementById('password').value }) });
        document.getElementById('password').value = '';
        await loadPlayers();
    } catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
});

logout.addEventListener('click', async () => {
    if (pending || refreshing || busy) return;
    logout.disabled = true;
    try {
        await api('admin-session', { method: 'DELETE' });
        showLogin();
        status.textContent = 'Accesso terminato.';
    } catch (error) { status.textContent = error.message; }
    finally { logout.disabled = pending > 0 || refreshing; }
});
async function refreshPlayers() {
    if (pending || refreshing || busy || editor.hidden) return;
    refreshing = true;
    logout.disabled = true;
    refreshIndicator.hidden = false;
    refreshIndicator.classList.add('refreshing');
    refreshIndicator.style.setProperty('--pull-distance', '32px');
    render();
    renderCambi();
    try {
        const session = await api('admin-session');
        if (!session.authenticated) { showLogin(); status.textContent = 'Accedi come admin per continuare.'; }
        else await loadPlayers();
    } catch (error) { status.textContent = error.message; }
    finally {
        refreshing = false;
        logout.disabled = pending > 0;
        refreshIndicator.hidden = true;
        refreshIndicator.classList.remove('refreshing', 'ready');
        if (!editor.hidden) { render(); renderCambi(); }
    }
}

let pullStart = null;
let pullDistance = 0;
const pullThreshold = 80;

function resetPull() {
    pullStart = null;
    pullDistance = 0;
    if (!refreshing) {
        refreshIndicator.hidden = true;
        refreshIndicator.classList.remove('ready');
    }
}

document.addEventListener('touchstart', event => {
    resetPull();
    if (event.touches.length !== 1 || window.scrollY > 0 || pending || refreshing || busy || editor.hidden ||
        event.target.closest('input, select, button, a, label, summary')) return;
    const touch = event.touches[0];
    pullStart = { x: touch.clientX, y: touch.clientY };
}, { passive: true });

document.addEventListener('touchmove', event => {
    if (!pullStart) return;
    if (event.touches.length !== 1 || window.scrollY > 0 || pending || refreshing) { resetPull(); return; }
    const touch = event.touches[0];
    const deltaY = touch.clientY - pullStart.y;
    if (deltaY <= 0 || Math.abs(touch.clientX - pullStart.x) > Math.abs(deltaY)) { resetPull(); return; }
    if (event.cancelable) event.preventDefault();
    pullDistance = deltaY;
    refreshIndicator.hidden = false;
    refreshIndicator.classList.toggle('ready', pullDistance >= pullThreshold);
    refreshIndicator.style.setProperty('--pull-distance', `${Math.min(pullDistance * 0.4, 56)}px`);
    refreshIndicator.style.setProperty('--pull-rotation', `${pullDistance * 2}deg`);
}, { passive: false });

document.addEventListener('touchend', () => {
    const shouldRefresh = pullStart && pullDistance >= pullThreshold;
    resetPull();
    if (shouldRefresh) void refreshPlayers();
}, { passive: true });
document.addEventListener('touchcancel', resetPull, { passive: true });
search.addEventListener('input', render);
team.addEventListener('change', render);
window.addEventListener('offline', () => { status.textContent = 'Sei offline. Le modifiche richiedono una connessione Internet.'; render(); renderCambi(); });
window.addEventListener('online', () => { status.textContent = 'Connessione ripristinata. Trascina verso il basso dall’inizio della pagina per verificare i valori.'; render(); renderCambi(); });
window.addEventListener('beforeunload', event => { if (pending || busy) event.preventDefault(); });

(async () => {
    try {
        const session = await api('admin-session');
        if (session.authenticated) await loadPlayers();
        else { showLogin(); status.textContent = 'Accedi come admin per modificare Convocato.'; }
    } catch (error) { showLogin(); status.textContent = error.message; }
})();
