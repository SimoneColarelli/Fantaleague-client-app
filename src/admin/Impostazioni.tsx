// Impostazioni dell'area admin (docs/riprogettazione-ux-ui.md §4): un elenco
// come «Opzioni di lega» di Leghe, e per ogni voce una pagina con la freccia
// indietro e «Salva» a pillola in fondo.

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type ChangeEvent } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router';
import { queryRegolamento } from '../dati/query';
import { validaFasce } from '../domain/fasce';
import { NOMI_PARAMETRI, validaParametri } from '../domain/parametri';
import type { Fascia, Parametri } from '../domain/tipi';
import { PAROLA_CONFERMA, type DatiAdminApi, type EsitoScritturaApi } from '../shared/admin';
import type { VistaLega } from '../shared/lega';
import { TitoloPagina } from '../ui/comuni';
import { IconaMeno, IconaPiu } from '../ui/Icone';
import { inviaJson, useScrittura } from './api';
import { PaginaBackup, PaginaRegolamento } from './Backup';
import { ConDatiAdmin } from './comuni';
import { Campo, CLASSE_CAMPO, ConfermaInPannello, MessaggioErrore, MessaggioEsito, NumeroConPassi } from './componenti';
import { Gruppo, PaginaVoce, PillolaSalva, RigaControllo, RigaLink, RigaPulsante } from './voci';

export function Impostazioni() {
  return (
    <ConDatiAdmin>
      {(lega, dati) => (
        <Routes>
          <Route index element={<Elenco lega={lega} />} />
          <Route path="parametri" element={<PaginaParametri lega={lega} />} />
          <Route path="fasce" element={<PaginaFasce lega={lega} />} />
          <Route path="fantasquadre" element={<PaginaFantasquadre dati={dati} />} />
          <Route path="fantasquadre/:id" element={<PaginaSquadra dati={dati} />} />
          <Route path="regolamento" element={<PaginaRegolamento versione={lega.versione} />} />
          <Route path="backup" element={<PaginaBackup versione={lega.versione} />} />
          <Route path="*" element={<Navigate to="/admin/impostazioni" replace />} />
        </Routes>
      )}
    </ConDatiAdmin>
  );
}

// ——— Elenco ———

const VOCI = ['parametri', 'fasce', 'fantasquadre', 'regolamento', 'backup'] as const;

const dataBreve = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });

function Elenco({ lega }: { lega: VistaLega }) {
  const regolamento = useQuery(queryRegolamento);
  // I vecchi indirizzi come /admin/impostazioni#backup portano alla pagina della voce.
  const { hash } = useLocation();
  const daHash = VOCI.find((v) => `#${v}` === hash);
  if (daHash) return <Navigate to={daHash} replace />;

  const { minRosa, maxRosa } = lega.parametri;
  const caricatoIl = regolamento.data?.caricatoIl;
  return (
    <div className="space-y-4">
      <TitoloPagina titolo="Impostazioni" sottotitolo="Regole della lega, fantasquadre, regolamento e backup." />
      <Gruppo>
        <RigaLink a="parametri" azione="parametri" titolo="Parametri" valore={`Rosa ${minRosa}–${maxRosa}`} />
        <RigaLink a="fasce" azione="fasce" titolo="Fasce" valore={`${lega.fasce.length} fasce`} />
      </Gruppo>
      <Gruppo>
        <RigaLink
          a="fantasquadre"
          azione="fantasquadre"
          titolo="Fantasquadre"
          valore={`${lega.squadre.length} in lega`}
        />
        <RigaLink
          a="regolamento"
          azione="regolamento"
          titolo="Regolamento"
          valore={caricatoIl ? dataBreve.format(new Date(caricatoIl)) : undefined}
        />
      </Gruppo>
      <Gruppo>
        <RigaLink a="backup" azione="backup" titolo="Backup e ripristino" />
      </Gruppo>
    </div>
  );
}

// ——— Pezzi comuni delle pagine ———

/** Gli errori di validazione sopra «Salva». */
function ElencoErrori({ errori }: { errori: string[] }) {
  return (
    <ul className="list-disc space-y-1 rounded-2xl bg-negativo-fondo py-3 pr-4 pl-9 text-sm">
      {errori.map((e) => (
        <li key={e}>{e}</li>
      ))}
    </ul>
  );
}

// ——— Parametri ———

const GRUPPI_PARAMETRI: { titolo: string; voci: { chiave: keyof Parametri; testo?: string }[] }[] = [
  {
    titolo: 'Rosa',
    voci: [
      { chiave: 'maxRosa', testo: 'Sopra, la rosa è fuori regola.' },
      { chiave: 'minRosa', testo: 'Sotto, la rosa è fuori regola.' },
      { chiave: 'minPortieri', testo: 'In rosa e tra i convocati.' },
    ],
  },
  {
    titolo: 'Convocati',
    voci: [
      { chiave: 'maxConvocati' },
      { chiave: 'minConvocati' },
      { chiave: 'maxCambiNonMercato', testo: 'Cambi dei convocati per squadra, a mercato chiuso.' },
    ],
  },
];

const CHIAVI_PARAMETRI = Object.keys(NOMI_PARAMETRI) as (keyof Parametri)[];

function testiParametri(p: Parametri): Record<keyof Parametri, string> {
  return Object.fromEntries(CHIAVI_PARAMETRI.map((k) => [k, String(p[k])])) as Record<keyof Parametri, string>;
}

function PaginaParametri({ lega }: { lega: VistaLega }) {
  const iniziali = lega.parametri;
  const [valori, setValori] = useState(() => testiParametri(iniziali));
  const [conferma, setConferma] = useState(false);
  const salva = useScrittura((p: { parametri: Parametri; conferma: string }) =>
    inviaJson<EsitoScritturaApi>('PUT', '/api/admin/parametri', { versione: lega.versione, ...p }),
  );

  const parametri = Object.fromEntries(CHIAVI_PARAMETRI.map((k) => [k, Number(valori[k])])) as unknown as Parametri;
  const completi = CHIAVI_PARAMETRI.every((k) => valori[k].trim() !== '');
  const errori = completi ? validaParametri(parametri) : ['Compila tutti i parametri.'];
  const cambiati = CHIAVI_PARAMETRI.filter((k) => parametri[k] !== iniziali[k]);

  return (
    <PaginaVoce
      titolo="Parametri"
      descrizione="Limiti di rosa e convocati e cambi permessi fuori mercato. Valgono subito per tutte le squadre."
    >
      {GRUPPI_PARAMETRI.map((g) => (
        <Gruppo key={g.titolo} titolo={g.titolo}>
          {g.voci.map(({ chiave, testo }) => {
            const cambiato = cambiati.includes(chiave);
            return (
              <RigaControllo
                key={chiave}
                titolo={NOMI_PARAMETRI[chiave]}
                sottotitolo={cambiato ? <span className="text-primario">Salvato: {iniziali[chiave]}</span> : testo}
              >
                <NumeroConPassi
                  etichetta={NOMI_PARAMETRI[chiave]}
                  valore={valori[chiave]}
                  max={99}
                  onCambia={(v) => {
                    salva.reset();
                    setValori((x) => ({ ...x, [chiave]: v }));
                  }}
                />
              </RigaControllo>
            );
          })}
        </Gruppo>
      ))}

      {cambiati.length > 0 && errori.length > 0 && <ElencoErrori errori={errori} />}
      <MessaggioEsito esito={salva.data} testo="Parametri salvati." />
      <PillolaSalva
        disabled={cambiati.length === 0 || errori.length > 0}
        onClick={() => {
          salva.reset();
          setConferma(true);
        }}
        annulla={cambiati.length > 0 ? () => setValori(testiParametri(iniziali)) : undefined}
      />
      <ConfermaInPannello
        aperto={conferma}
        titolo="Salvare i parametri?"
        parola={PAROLA_CONFERMA}
        descrizione={
          <>
            <p className="font-medium">Stai cambiando:</p>
            <ul className="mt-1 list-disc pl-5 text-secondario">
              {cambiati.map((k) => (
                <li key={k}>
                  {NOMI_PARAMETRI[k]}: <span className="num">{iniziali[k]}</span> →{' '}
                  <span className="num">{parametri[k]}</span>
                </li>
              ))}
            </ul>
          </>
        }
        testoPulsante="Salva i parametri"
        inCorso={salva.isPending}
        errore={salva.error}
        onConferma={(parola) => salva.mutate({ parametri, conferma: parola }, { onSuccess: () => setConferma(false) })}
        onChiudi={() => setConferma(false)}
      />
    </PaginaVoce>
  );
}

// ——— Fasce ———

/** Una riga dell'editor: il minimo si ricava dal massimo della fascia prima. */
interface RigaFascia {
  max: string;
  dqPiu: string;
  /** Valore assoluto: il segno meno è fisso nel campo. */
  dqMeno: string;
}

const decimaleTesto = (n: number) => String(n).replace('.', ',');
const leggiDecimale = (t: string) => (t.trim() === '' ? Number.NaN : Number(t.replace(',', '.')));

function righeDa(fasce: Fascia[]): RigaFascia[] {
  return fasce.map((f) => ({
    max: f.valoreMax === null ? '' : String(f.valoreMax),
    dqPiu: decimaleTesto(f.dqPiu),
    dqMeno: decimaleTesto(Math.abs(f.dqMeno)),
  }));
}

function fasceDa(righe: RigaFascia[]): Fascia[] {
  let minimo = 1;
  return righe.map((r, i) => {
    const ultima = i === righe.length - 1;
    const valoreMax = ultima ? null : r.max.trim() === '' ? Number.NaN : Number(r.max);
    const f: Fascia = {
      numero: i + 1,
      valoreMin: minimo,
      valoreMax,
      dqPiu: leggiDecimale(r.dqPiu),
      dqMeno: -Math.abs(leggiDecimale(r.dqMeno)),
    };
    minimo = valoreMax === null ? Number.NaN : valoreMax + 1;
    return f;
  });
}

function PaginaFasce({ lega }: { lega: VistaLega }) {
  const [righe, setRighe] = useState<RigaFascia[]>(() => righeDa(lega.fasce));
  const [conferma, setConferma] = useState(false);
  const salva = useScrittura((p: { fasce: Fascia[]; conferma: string }) =>
    inviaJson<EsitoScritturaApi>('PUT', '/api/admin/fasce', { versione: lega.versione, ...p }),
  );

  const fasce = useMemo(() => fasceDa(righe), [righe]);
  const errori = useMemo(() => {
    const numeri = fasce.flatMap((f) =>
      [f.valoreMax, f.dqPiu, f.dqMeno].some((v) => v !== null && Number.isNaN(v))
        ? [`Fascia ${f.numero}: compila tutti i valori con dei numeri.`]
        : [],
    );
    return numeri.length > 0 ? numeri : validaFasce(fasce);
  }, [fasce]);
  const cambiate = JSON.stringify(fasce) !== JSON.stringify(lega.fasce);

  const aggiorna = (i: number, campo: keyof RigaFascia, valore: string) => {
    salva.reset();
    setRighe((r) => r.map((riga, j) => (j === i ? { ...riga, [campo]: valore } : riga)));
  };

  return (
    <PaginaVoce
      titolo="Fasce"
      descrizione="FM che il valore di svincolo guadagna o perde per ogni punto di delta q. Le nuove fasce valgono per i prossimi acquisti e calcoli: i contratti in corso tengono la fascia che hanno."
    >
      <Gruppo>
        {fasce.map((f, i) => {
          const ultima = i === fasce.length - 1;
          const min = Number.isNaN(f.valoreMin) ? '…' : f.valoreMin;
          return (
            <li key={i}>
              <fieldset className="px-4 py-3.5">
                <legend className="sr-only">Fascia {f.numero}</legend>
                <div aria-hidden="true" className="flex items-baseline justify-between gap-3">
                  <span className="text-[15px] font-semibold">Fascia {f.numero}</span>
                  <span className="num text-sm text-primario">
                    {ultima
                      ? `${min} e oltre`
                      : `${min}–${f.valoreMax === null || Number.isNaN(f.valoreMax) ? '…' : f.valoreMax}`}
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {ultima ? (
                    <div>
                      <span className="mb-1.5 block text-xs text-tenue">Valore fino a</span>
                      <span className="flex h-11 items-center px-1 text-sm text-tenue">nessun limite</span>
                    </div>
                  ) : (
                    <CampoFascia
                      etichetta="Valore fino a"
                      etichettaLunga={`Valore massimo della fascia ${f.numero}`}
                      valore={righe[i]!.max}
                      onCambia={(v) => aggiorna(i, 'max', v.replace(/\D/g, ''))}
                    />
                  )}
                  <CampoFascia
                    etichetta="dq positivo"
                    etichettaLunga={`FM per punto di dq positivo, fascia ${f.numero}`}
                    segno="+"
                    decimale
                    valore={righe[i]!.dqPiu}
                    onCambia={(v) => aggiorna(i, 'dqPiu', v.replace(/[^\d,.]/g, ''))}
                  />
                  <CampoFascia
                    etichetta="dq negativo"
                    etichettaLunga={`FM per punto di dq negativo, fascia ${f.numero}`}
                    segno="−"
                    decimale
                    valore={righe[i]!.dqMeno}
                    onCambia={(v) => aggiorna(i, 'dqMeno', v.replace(/[^\d,.]/g, ''))}
                  />
                </div>
              </fieldset>
            </li>
          );
        })}
      </Gruppo>
      <Gruppo>
        <RigaPulsante
          icona={<IconaPiu className="size-5" />}
          titolo="Aggiungi una fascia"
          disabled={righe.length >= 20}
          onClick={() => setRighe((r) => [...r, { max: '', dqPiu: '', dqMeno: '' }])}
        />
        <RigaPulsante
          icona={<IconaMeno className="size-5" />}
          titolo="Togli l'ultima"
          disabled={righe.length <= 1}
          onClick={() => setRighe((r) => r.slice(0, -1))}
        />
      </Gruppo>

      {cambiate && errori.length > 0 && <ElencoErrori errori={errori} />}
      <MessaggioEsito esito={salva.data} testo="Fasce salvate." />
      <PillolaSalva
        disabled={!cambiate || errori.length > 0}
        onClick={() => {
          salva.reset();
          setConferma(true);
        }}
        annulla={cambiate ? () => setRighe(righeDa(lega.fasce)) : undefined}
      />
      <ConfermaInPannello
        aperto={conferma}
        titolo="Salvare le fasce?"
        parola={PAROLA_CONFERMA}
        descrizione="Le fasce nuove sostituiscono quelle attuali per tutti i calcoli da adesso in poi."
        testoPulsante="Salva le fasce"
        inCorso={salva.isPending}
        errore={salva.error}
        onConferma={(parola) => salva.mutate({ fasce, conferma: parola }, { onSuccess: () => setConferma(false) })}
        onChiudi={() => setConferma(false)}
      />
    </PaginaVoce>
  );
}

/** Un campo piccolo di una fascia, con il segno fisso davanti per i dq. */
function CampoFascia({
  etichetta,
  etichettaLunga,
  segno,
  decimale = false,
  valore,
  onCambia,
}: {
  etichetta: string;
  /** Per gli screen reader, che leggono il campo fuori dalla sua fascia. */
  etichettaLunga: string;
  segno?: string;
  decimale?: boolean;
  valore: string;
  onCambia: (valore: string) => void;
}) {
  return (
    <label className="block min-w-0">
      <span aria-hidden="true" className="mb-1.5 block text-xs text-tenue">
        {etichetta}
      </span>
      <span className="relative block">
        {segno && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-secondario"
          >
            {segno}
          </span>
        )}
        <input
          aria-label={etichettaLunga}
          inputMode={decimale ? 'decimal' : 'numeric'}
          value={valore}
          onChange={(e) => onCambia(e.target.value)}
          className={`${CLASSE_CAMPO} num ${segno ? 'pl-6' : ''}`}
        />
      </span>
    </label>
  );
}

// ——— Fantasquadre ———

type Fantasquadra = DatiAdminApi['fantasquadre'][number];

const PALMARES: [keyof Pick<Fantasquadra, 'campionati' | 'coppe' | 'supercoppe'>, string, string][] = [
  ['campionati', 'campionato', 'campionati'],
  ['coppe', 'coppa', 'coppe'],
  ['supercoppe', 'supercoppa', 'supercoppe'],
];

function testoPalmares(s: Fantasquadra): string {
  const parti = PALMARES.filter(([k]) => s[k] > 0).map(([k, uno, tanti]) => `${s[k]} ${s[k] === 1 ? uno : tanti}`);
  return parti.length > 0 ? parti.join(' · ') : 'Nessun titolo';
}

function PaginaFantasquadre({ dati }: { dati: DatiAdminApi }) {
  const squadre = [...dati.fantasquadre].sort((a, b) => a.id - b.id);
  const attive = squadre.filter((s) => s.attiva);
  const uscite = squadre.filter((s) => !s.attiva);
  const riga = (s: Fantasquadra) => (
    <RigaLink key={s.id} a={String(s.id)} titolo={s.nome} sottotitolo={testoPalmares(s)} />
  );

  return (
    <PaginaVoce
      titolo="Fantasquadre"
      descrizione="Nomi e palmarès. Il nome nei file di Leghe serve a riconoscere la squadra negli import."
    >
      <Gruppo titolo="In lega">{attive.map(riga)}</Gruppo>
      {uscite.length > 0 && <Gruppo titolo="Non più in lega">{uscite.map(riga)}</Gruppo>}
    </PaginaVoce>
  );
}

function PaginaSquadra({ dati }: { dati: DatiAdminApi }) {
  const { id } = useParams();
  const squadra = dati.fantasquadre.find((s) => String(s.id) === id);
  if (!squadra) return <Navigate to="/admin/impostazioni/fantasquadre" replace />;
  return (
    <FormSquadra
      key={squadra.id}
      versione={dati.versione}
      squadra={squadra}
      nomeLeghe={dati.nomiLeghe[squadra.id] ?? null}
    />
  );
}

function FormSquadra({
  versione,
  squadra,
  nomeLeghe,
}: {
  versione: number;
  squadra: Fantasquadra;
  nomeLeghe: string | null;
}) {
  const iniziali = {
    nome: squadra.nome,
    nomeLeghe: nomeLeghe ?? '',
    campionati: String(squadra.campionati),
    coppe: String(squadra.coppe),
    supercoppe: String(squadra.supercoppe),
  };
  const [v, setV] = useState(iniziali);
  const salva = useScrittura(() =>
    inviaJson<EsitoScritturaApi>('PUT', `/api/admin/fantasquadre/${squadra.id}`, {
      versione,
      nome: v.nome,
      nomeLeghe: v.nomeLeghe.trim() || null,
      campionati: Number(v.campionati),
      coppe: Number(v.coppe),
      supercoppe: Number(v.supercoppe),
    }),
  );
  const cambiata = JSON.stringify(v) !== JSON.stringify(iniziali);
  const valida = v.nome.trim() !== '' && [v.campionati, v.coppe, v.supercoppe].every((n) => n !== '');
  const imposta = (campo: keyof typeof v) => (valore: string) => {
    salva.reset();
    setV((x) => ({ ...x, [campo]: valore }));
  };
  const testo = (campo: 'nome' | 'nomeLeghe') => (e: ChangeEvent<HTMLInputElement>) => imposta(campo)(e.target.value);

  return (
    <PaginaVoce
      titolo={squadra.nome}
      indietro="/admin/impostazioni/fantasquadre"
      etichettaIndietro="Torna alle fantasquadre"
    >
      <Gruppo>
        <li className="space-y-4 px-4 py-4">
          <Campo etichetta="Nome">
            <input value={v.nome} onChange={testo('nome')} maxLength={60} className={CLASSE_CAMPO} />
          </Campo>
          <Campo
            etichetta="Nome nei file di Leghe"
            aiuto="Vuoto se è uguale al nome. Serve a riconoscere la squadra negli import."
          >
            <input value={v.nomeLeghe} onChange={testo('nomeLeghe')} maxLength={60} className={CLASSE_CAMPO} />
          </Campo>
        </li>
      </Gruppo>
      <Gruppo titolo="Palmarès">
        {PALMARES.map(([k, , tanti]) => {
          const etichetta = tanti[0]!.toUpperCase() + tanti.slice(1);
          return (
            <RigaControllo key={k} titolo={etichetta}>
              <NumeroConPassi etichetta={etichetta} valore={v[k]} onCambia={imposta(k)} />
            </RigaControllo>
          );
        })}
      </Gruppo>

      <MessaggioErrore errore={salva.error} />
      <MessaggioEsito esito={salva.data} testo={`${squadra.nome}: modifiche salvate.`} />
      <PillolaSalva
        disabled={!cambiata || !valida}
        inCorso={salva.isPending}
        onClick={() => salva.mutate(undefined)}
        annulla={cambiata ? () => setV(iniziali) : undefined}
      />
    </PaginaVoce>
  );
}
