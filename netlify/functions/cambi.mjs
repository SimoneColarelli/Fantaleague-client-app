import { authenticated, sameOrigin, json, readBody } from '../lib/auth.mjs';
import { connect } from '../lib/db.mjs';
import { cambiRequest, readCambi, setLimite, resetCambi, RichiestaNonValida } from '../lib/players.mjs';

export const config = { path: '/api/cambi' };

// Admin only: read the cambi counters, change the limit or reset the counter
// of one fantasquadra (with `fantasquadra_id`) or of all of them.
export function createHandler(open = connect) {
    return async function handler(request) {
        if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Metodo non consentito.' }, 405);
        try {
            if (request.method === 'POST' && !sameOrigin(request)) return json({ error: 'Richiesta non consentita.' }, 403);
            if (!authenticated(request)) return json({ error: 'Accedi come admin per continuare.' }, 401);
            if (request.method === 'GET') return json({ fantasquadre: await readCambi(await open()) });
            let body;
            try { body = await readBody(request); } catch { return json({ error: 'Richiesta non valida.' }, 400); }
            const action = cambiRequest(body);
            if (!action) return json({ error: 'Richiesta non valida: indica un limite intero tra 0 e 99 oppure un azzeramento.' }, 400);
            const db = await open();
            const fantasquadre = action.azione === 'limite' ? await setLimite(db, action) : await resetCambi(db, action);
            return json({ fantasquadre });
        } catch (error) {
            if (error instanceof RichiestaNonValida) return json({ error: error.message }, 400);
            console.error(error);
            return json({ error: 'Servizio non disponibile. Riprova tra poco.' }, 503);
        }
    };
}

export default createHandler();
