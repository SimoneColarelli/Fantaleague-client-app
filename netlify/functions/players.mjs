import { authenticated, sameOrigin, json, readBody } from '../lib/auth.mjs';
import { connect } from '../lib/db.mjs';
import { updatePlayer, readDatabase, setConvocato, LimiteCambiError } from '../lib/players.mjs';

export const config = { path: '/api/players' };

export function createHandler(open = connect) {
    return async function handler(request) {
        if (!['GET', 'PATCH'].includes(request.method)) return json({ error: 'Metodo non consentito.' }, 405);
        try {
            if (request.method === 'PATCH') {
                if (!sameOrigin(request)) return json({ error: 'Richiesta non consentita.' }, 403);
                if (!authenticated(request)) return json({ error: 'Accedi come admin per salvare.' }, 401);
                let body;
                try { body = await readBody(request); } catch { return json({ error: 'Richiesta non valida.' }, 400); }
                const player = updatePlayer(body);
                if (!player) return json({ error: 'È consentita solo la modifica di Convocato per un giocatore esistente.' }, 400);
                try {
                    return json(await setConvocato(await open(), player, body.convocato));
                } catch (error) {
                    if (error instanceof LimiteCambiError) return json({ error: error.message, cambi: error.cambi }, 409);
                    throw error;
                }
            }
            return json(await readDatabase(await open()));
        } catch (error) {
            console.error(error);
            return json({ error: 'Servizio non disponibile. Riprova tra poco.' }, 503);
        }
    };
}

export default createHandler();
