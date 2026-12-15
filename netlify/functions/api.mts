import type { Config } from '@netlify/functions';
import { creaApp } from '../../server/app';
import { creaDb } from '../../server/db';

const url = Netlify.env.get('DATABASE_URL');
const app = creaApp({ db: url ? creaDb(url) : null });

export default (richiesta: Request) => app.fetch(richiesta);

export const config: Config = {
  path: '/api/*',
};
