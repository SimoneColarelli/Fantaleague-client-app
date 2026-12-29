// Aggiornamenti dal file 1 (§5.4) sulle API admin, con i dati reali migrati
// dalla v1 e il listone reale (foglio «Tutti»). Oggi è il 15/12/2026.

import { beforeAll, describe, expect, it } from 'vitest';
import { leggiListone, type GiocatoreListone } from '../src/domain/listone';
import { leggiFoglio } from '../src/domain/test/datiReali';
import { valoreSvincolo } from '../src/domain/valore';
import { FASCE_PREDEFINITE } from '../src/domain/fasce';
import type { AnteprimaAggiornamentoApi, DatiAdminApi, EsitoOperazioneApi, OperazioniAdminApi } from '../src/shared/admin';
import type { ContrattoApi, DettagliAggiornamento, OperazioniApi } from '../src/shared/api';
import type { Db } from './db';
import { chiama, creaAppProva, dati, esito, scrivi, sessione, type App } from './test/admin';
import { dbConDatiReali } from './test/dbDiProva';

const OGGI = '2026-12-15';

function contratto(d: DatiAdminApi, nome: string): ContrattoApi {
  const c = d.contratti.find((x) => x.giocatore.nome === nome);
  if (!c) throw new Error(`${nome} non ha un contratto aperto`);
  return c;
}

/** Tutto ciò che un annullamento deve riportare com'era (la versione invece cresce). */
function istantanea(d: DatiAdminApi) {
  const { versione: _versione, ...resto } = d;
  return resto;
}

const percorso = (tipo: string) => `/api/admin/import/aggiornamento-${tipo}`;

async function anteprima(app: App, tipo: string, listone: GiocatoreListone[]): Promise<AnteprimaAggiornamentoApi> {
  return esito(await scrivi(app, 'POST', `${percorso(tipo)}?anteprima=1`, { data: OGGI, listone }));
}

async function registra(app: App, tipo: string, listone: GiocatoreListone[]): Promise<EsitoOperazioneApi> {
  return esito(await scrivi(app, 'POST', percorso(tipo), { data: OGGI, listone }));
}

async function annullaUltima(app: App): Promise<number> {
  const { annullabile }: OperazioniAdminApi = await esito(
    await chiama(app, 'GET', '/api/admin/operazioni', { cookie: sessione() }),
  );
  expect(annullabile?.errori).toEqual([]);
  await esito(
    await scrivi(app, 'POST', '/api/admin/operazioni/ultima/annulla', { operazioneId: annullabile!.operazioneId }),
  );
  return annullabile!.operazioneId;
}

describe('aggiornamenti dal file 1', () => {
  let db: Db;
  let app: App;
  let reale: GiocatoreListone[];

  beforeAll(async () => {
    db = await dbConDatiReali();
    app = creaAppProva(db);
    reale = leggiListone(await leggiFoglio('listone.xlsx', 'Tutti')).giocatori;
    // Si parte allineati al listone reale: le prove dopo cambiano solo pochi giocatori.
    await registra(app, 'quotazioni', reale);
  });

  /** Il listone reale con qualche ritocco. */
  function listoneCon(
    d: DatiAdminApi,
    ritocchi: { quota?: [string, number][]; fuori?: string[]; squadra?: [string, string][] },
  ): GiocatoreListone[] {
    const id = (nome: string) => contratto(d, nome).giocatore.idFantacalcio;
    const quote = new Map((ritocchi.quota ?? []).map(([n, q]) => [id(n), q]));
    const squadre = new Map((ritocchi.squadra ?? []).map(([n, sq]) => [id(n), sq]));
    const fuori = new Set((ritocchi.fuori ?? []).map(id));
    return reale
      .filter((g) => !fuori.has(g.idFantacalcio))
      .map((g) => ({
        ...g,
        quotazione: quote.get(g.idFantacalcio) ?? g.quotazione,
        squadraSerieA: squadre.get(g.idFantacalcio) ?? g.squadraSerieA,
      }));
  }

  it('totale: anteprima con le variazioni da registrare, registrazione e annullamento', async () => {
    const prima = await dati(app);
    const thuram = contratto(prima, 'Thuram');
    const paz = contratto(prima, 'Paz N.');
    const vicario = contratto(prima, 'Vicario');
    const listone = listoneCon(prima, {
      quota: [['Thuram', thuram.quotazione + 3]],
      fuori: ['Paz N.'],
      squadra: [['Vicario', 'Milan']],
    });

    const a = await anteprima(app, 'totale', listone);
    expect(a.operazione.tipo).toBe('aggiornamento_totale');
    expect(a.avvisi).toEqual([]);
    expect(a.fm).toEqual([]);
    const righe = new Map(a.operazione.righe!.map((r) => [r.nome, r]));
    expect([...righe.keys()].sort()).toEqual(['Paz N.', 'Thuram', 'Vicario']);

    const nuovoValore = valoreSvincolo(thuram.prezzoAcquisto, thuram.dq + 3, FASCE_PREDEFINITE);
    expect(righe.get('Thuram')).toMatchObject({
      daFantasquadraId: thuram.fantasquadraId,
      prima: { quotazione: thuram.quotazione, dq: thuram.dq, valoreSvincolo: thuram.valoreSvincolo },
      dopo: { quotazione: thuram.quotazione + 3, dq: thuram.dq + 3, valoreSvincolo: nuovoValore },
      dettagli: null,
    });
    expect(righe.get('Paz N.')).toMatchObject({
      prima: null,
      dettagli: { inSerieAPrima: true, inSerieADopo: false } satisfies DettagliAggiornamento,
    });
    expect((righe.get('Vicario')!.dettagli as DettagliAggiornamento).anagraficaDopo?.squadraSerieA).toBe('Milan');

    // La conferma scrive esattamente l'anteprima.
    const { operazioneId } = await registra(app, 'totale', listone);
    const dopo = await dati(app);
    expect(contratto(dopo, 'Thuram')).toMatchObject({
      quotazione: thuram.quotazione + 3,
      dq: thuram.dq + 3,
      valoreSvincolo: nuovoValore,
    });
    expect(contratto(dopo, 'Paz N.').giocatore.inSerieA).toBe(false);
    expect(contratto(dopo, 'Paz N.').quotazione).toBe(paz.quotazione);
    expect(contratto(dopo, 'Vicario').giocatore.squadraSerieA).toBe('Milan');

    // Pubblica, nello storico dei giocatori, e con il backup fatto prima.
    const pubbliche: OperazioniApi = await esito(await chiama(app, 'GET', '/api/operazioni'));
    expect(pubbliche.operazioni[0]).toMatchObject({ id: operazioneId, tipo: 'aggiornamento_totale', numeroRighe: 3 });
    const storico = await esito(await chiama(app, 'GET', `/api/giocatori/${thuram.giocatore.id}/storico`));
    expect(storico.voci.some((v: { operazioneId: number }) => v.operazioneId === operazioneId)).toBe(true);
    const salvati = await esito(await chiama(app, 'GET', '/api/admin/backup/salvati', { cookie: sessione() }));
    expect(salvati[0].motivo).toBe("Prima dell'aggiornamento dei valori del 15/12/2026");

    expect(await annullaUltima(app)).toBe(operazioneId);
    expect(istantanea(await dati(app))).toEqual(istantanea(prima));
  });

  it('quotazioni: cambia la quotazione ma non dq e valore; Serie A: solo chi è in Serie A', async () => {
    const prima = await dati(app);
    const thuram = contratto(prima, 'Thuram');
    const listone = listoneCon(prima, { quota: [['Thuram', thuram.quotazione + 3]], fuori: ['Paz N.'] });

    const q = await anteprima(app, 'quotazioni', listone);
    expect(q.operazione.righe!.find((r) => r.nome === 'Thuram')).toMatchObject({
      prima: { quotazione: thuram.quotazione, dq: thuram.dq, valoreSvincolo: thuram.valoreSvincolo },
      dopo: { quotazione: thuram.quotazione + 3, dq: thuram.dq, valoreSvincolo: thuram.valoreSvincolo },
    });

    const s = await anteprima(app, 'serie-a', listone);
    expect(s.operazione.tipo).toBe('aggiornamento_serie_a');
    expect(s.operazione.righe!.map((r) => [r.nome, r.prima, r.dettagli])).toEqual([
      ['Paz N.', null, { inSerieAPrima: true, inSerieADopo: false }],
    ]);
  });

  it('il riepilogo ha tutti i giocatori della lega, divisi tra trovati e non trovati, per ogni tipo', async () => {
    const prima = await dati(app);
    const thuram = contratto(prima, 'Thuram');
    const paz = contratto(prima, 'Paz N.');
    const vicario = contratto(prima, 'Vicario');
    // Vicario è già fuori dalla Serie A: manca dal listone ma non cambia.
    const serieA = (inSerieA: boolean) =>
      scrivi(app, 'POST', '/api/admin/rose', { modifiche: [{ contrattoId: vicario.id, inSerieA }] });
    await esito(await serieA(false));
    const listone = listoneCon(prima, {
      quota: [['Thuram', thuram.quotazione + 3]],
      fuori: ['Paz N.', 'Vicario'],
    });
    const nomi = (righe: { nome: string | null }[]) => righe.map((r) => r.nome!).sort();
    const valori = (c: ContrattoApi) => ({ quotazione: c.quotazione, dq: c.dq, valoreSvincolo: c.valoreSvincolo });

    for (const [tipo, cambiano] of [
      ['totale', ['Paz N.', 'Thuram']],
      ['quotazioni', ['Paz N.', 'Thuram']],
      ['serie-a', ['Paz N.']],
    ] as const) {
      const { operazione, confronto } = await anteprima(app, tipo, listone);
      // Si registrano solo le variazioni.
      expect(nomi(operazione.righe!)).toEqual(cambiano);

      expect(nomi(confronto.nonTrovati)).toEqual(['Paz N.', 'Vicario']);
      expect(confronto.nonTrovati.find((r) => r.nome === 'Paz N.')).toMatchObject({
        daFantasquadraId: paz.fantasquadraId,
        prima: valori(paz),
        dopo: valori(paz),
        dettagli: { inSerieAPrima: true, inSerieADopo: false },
      });
      expect(confronto.nonTrovati.find((r) => r.nome === 'Vicario')).toMatchObject({ dettagli: null });

      // I trovati ci sono tutti; chi non cambia ha i valori fermi.
      expect(nomi(confronto.trovati)).toEqual(
        prima.contratti
          .map((c) => c.giocatore.nome)
          .filter((n) => n !== 'Paz N.' && n !== 'Vicario')
          .sort(),
      );
      const falcone = contratto(prima, 'Falcone');
      expect(confronto.trovati.find((r) => r.nome === 'Falcone')).toMatchObject({
        prima: valori(falcone),
        dopo: valori(falcone),
        dettagli: null,
      });
      expect(confronto.trovati.find((r) => r.nome === 'Thuram')!.dopo!.quotazione).toBe(
        thuram.quotazione + (tipo === 'serie-a' ? 0 : 3),
      );
    }
    await esito(await serieA(true));
  });

  it('annullando, la Serie A cambiata a mano dopo l’aggiornamento resta com’è', async () => {
    const prima = await dati(app);
    const paz = contratto(prima, 'Paz N.');
    const { operazioneId } = await registra(app, 'serie-a', listoneCon(prima, { fuori: ['Paz N.'] }));
    await esito(await scrivi(app, 'POST', '/api/admin/rose', { modifiche: [{ contrattoId: paz.id, inSerieA: true }] }));
    const scambio = contratto(await dati(app), 'Thuram');
    await esito(
      await scrivi(app, 'POST', '/api/admin/rose', { modifiche: [{ contrattoId: scambio.id, inSerieA: false }] }),
    );

    expect(await annullaUltima(app)).toBe(operazioneId);
    const dopo = await dati(app);
    expect(contratto(dopo, 'Paz N.').giocatore.inSerieA).toBe(true);
    // Thuram non era nell'aggiornamento: resta come l'ha lasciato l'admin.
    expect(contratto(dopo, 'Thuram').giocatore.inSerieA).toBe(false);
    await esito(
      await scrivi(app, 'POST', '/api/admin/rose', { modifiche: [{ contrattoId: scambio.id, inSerieA: true }] }),
    );
  });

  it('ogni tipo aggiorna i ruoli, li segnala e avvisa se una rosa resta senza portieri', async () => {
    const prima = await dati(app);
    const squadra = contratto(prima, 'Falcone').fantasquadraId;
    const nomeSquadra = prima.fantasquadre.find((q) => q.id === squadra)!.nome;
    const min = prima.parametri.minPortieri;
    // I portieri nella lista della squadra diventano difensori.
    const portieri = prima.contratti
      .filter((c) => c.giocatore.ruolo === 'P' && (c.prestito?.fantasquadraId ?? c.fantasquadraId) === squadra)
      .map((c) => c.giocatore)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
    expect(portieri.length).toBeGreaterThanOrEqual(min);
    const ids = new Set(portieri.map((g) => g.idFantacalcio));
    const listone = reale.map((g) => (ids.has(g.idFantacalcio) ? { ...g, ruolo: 'D' as const, ruoli: ['Dc'] } : g));

    for (const tipo of ['totale', 'quotazioni', 'serie-a']) {
      const a = await anteprima(app, tipo, listone);
      expect(a.operazione.righe!.map((r) => r.nome).sort((x, y) => x!.localeCompare(y!, 'it'))).toEqual(
        portieri.map((g) => g.nome),
      );
      expect(a.avvisi).toEqual([
        `Cambia il ruolo di ${portieri.length} giocatori: ${portieri.map((g) => `${g.nome} P → D`).join(', ')}.`,
        `Cambiano i ruoli Mantra di ${portieri.length} giocatori: ${portieri.map((g) => `${g.nome} ${g.ruoli.join('/')} → Dc`).join(', ')}.`,
        `Con l'aggiornamento ${nomeSquadra} va fuori regola. Portieri in rosa sotto il minimo: 0 su ${min}.`,
        `Con l'aggiornamento ${nomeSquadra} va fuori regola. Portieri convocati sotto il minimo: 0 su ${min}.`,
      ]);
    }

    const { operazioneId } = await registra(app, 'serie-a', listone);
    const dopo = await dati(app);
    for (const g of portieri) expect(contratto(dopo, g.nome).giocatore).toMatchObject({ ruolo: 'D', ruoli: ['Dc'] });
    expect(await annullaUltima(app)).toBe(operazioneId);
    expect(istantanea(await dati(app))).toEqual(istantanea(prima));
  });

  it('a mercato aperto i cambi di ruolo si segnalano, i problemi delle rose no', async () => {
    const prima = await dati(app);
    const falcone = contratto(prima, 'Falcone');
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: true }));
    const listone = reale.map((g) =>
      g.idFantacalcio === falcone.giocatore.idFantacalcio ? { ...g, ruolo: 'D' as const } : g,
    );
    const a = await anteprima(app, 'serie-a', listone);
    expect(a.avvisi).toEqual(['Cambia il ruolo di 1 giocatore: Falcone P → D.']);
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: false, conferma: 'CONFERMO' }));
  });

  it('blocca date future, id doppi e listoni che non cambiano niente; avvisa se escono troppi giocatori', async () => {
    const futura = await esito(
      await scrivi(app, 'POST', `${percorso('totale')}?anteprima=1`, { data: '2026-12-16', listone: reale }),
      422,
    );
    expect(futura.errori).toEqual(["La data dell'operazione non può essere futura."]);

    const doppio = await esito(
      await scrivi(app, 'POST', `${percorso('totale')}?anteprima=1`, { data: OGGI, listone: [...reale, reale[0]!] }),
      422,
    );
    expect(doppio.errori).toEqual([`Nel listone alcuni id compaiono due volte: ${reale[0]!.idFantacalcio}.`]);

    const uguale = await esito(
      await scrivi(app, 'POST', `${percorso('quotazioni')}?anteprima=1`, { data: OGGI, listone: reale }),
      422,
    );
    expect(uguale.errori).toEqual(['Il listone non cambia niente rispetto ai dati attuali.']);

    // Con un listone troppo corto escono quasi tutti: avviso sul file, poi le rose fuori regola.
    const pochi = await anteprima(app, 'serie-a', reale.slice(0, 50));
    expect(pochi.avvisi[0]).toMatch(/fuori dalla Serie A: controlla di aver caricato il listone giusto/);
    expect(pochi.avvisi.length).toBeGreaterThan(1);
    for (const avviso of pochi.avvisi.slice(1)) {
      expect(avviso).toMatch(
        /^Con l'aggiornamento .+ va fuori regola\. (Rosa|Convocati|Portieri .+) sotto il minimo: \d+ (giocatori )?su \d+\.$/,
      );
    }

    const vuoto = await chiama(app, 'POST', percorso('totale'), {
      cookie: sessione(),
      corpo: { versione: (await dati(app)).versione, data: OGGI, listone: [] },
    });
    expect(vuoto.status).toBe(400);
  });
});
