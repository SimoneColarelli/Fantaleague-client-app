import { authenticated, sameOrigin, json, readBody } from '../lib/auth.mjs';
import { connect } from '../lib/db.mjs';
import { readData } from '../lib/data.mjs';
import { convocatoRequest, setConvocato, LimiteCambiError, RichiestaNonValida } from '../lib/players.mjs';

export const config = { path: '/api/players' };

// GET: all app data from the database, in the data.json structure (public).
// PATCH: change `convocato` of one player (admin), within the team's cambi limit.
export function createHandler(open = connect) {
    return async function handler(request) {
        if (!['GET', 'PATCH'].includes(request.method)) return json({ error: 'Metodo non consentito.' }, 405);
        try {
            if (request.method === 'PATCH') {
                if (!sameOrigin(request)) return json({ error: 'Richiesta non consentita.' }, 403);
                if (!authenticated(request)) return json({ error: 'Accedi come admin per salvare.' }, 401);
                let body;
                try { body = await readBody(request); } catch { return json({ error: 'Richiesta non valida.' }, 400); }
                const change = convocatoRequest(body);
                if (!change) return json({ error: 'È consentita solo la modifica di Convocato per un giocatore esistente.' }, 400);
                try {
                    return json(await setConvocato(await open(), change));
                } catch (error) {
                    if (error instanceof LimiteCambiError) return json({ error: error.message, cambi: error.cambi }, 409);
                    if (error instanceof RichiestaNonValida) return json({ error: error.message }, 400);
                    throw error;
                }
            }
            return json(await readData(await open()));
        } catch (error) {
            console.error(error);
            return json({ error: 'Servizio non disponibile. Riprova tra poco.' }, 503);
        }
    };
}

export default createHandler();
