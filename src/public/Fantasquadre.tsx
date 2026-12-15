import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { messaggioErrore } from '../dati/api';
import { useLega } from '../dati/useLega';
import { Barra, BloccoErrore, StatoDati, TitoloPagina } from '../ui/comuni';
import { useSchermoMedio } from '../ui/useSchermo';
import { RigheGiocatori, TabellaGiocatori } from './giocatori/elenco';
import { SchedaGiocatore, useGiocatoreAperto } from './giocatori/SchedaGiocatore';
import { Esito, PrestitiPalmares, RosaInCaselle, SchedeSquadre, Valori } from './fantasquadre/componenti';

const CHIAVE_SQUADRA = 'magic-fantaleague:squadra';

function squadraRicordata(): number | null {
  try {
    return Number(localStorage.getItem(CHIAVE_SQUADRA)) || null;
  } catch {
    return null;
  }
}

export function Fantasquadre() {
  const { query, lega } = useLega();
  const [params] = useSearchParams();
  const giocatore = useGiocatoreAperto();
  const schermoMedio = useSchermoMedio();

  const richiesta = Number(params.get('squadra')) || squadraRicordata();
  const vista = lega?.squadre.find((q) => q.squadra.id === richiesta) ?? lega?.squadre[0];

  // L'app si riapre sull'ultima squadra guardata.
  useEffect(() => {
    if (!vista) return;
    try {
      localStorage.setItem(CHIAVE_SQUADRA, String(vista.squadra.id));
    } catch {
      // Senza localStorage si riparte dalla prima squadra.
    }
  }, [vista]);

  if (!lega) {
    return query.isError ? (
      <div className="space-y-6">
        <TitoloPagina titolo="Fantasquadre" azioni={<StatoDati />} />
        <BloccoErrore messaggio={messaggioErrore(query.error)} onRiprova={() => void query.refetch()} />
      </div>
    ) : (
      <Caricamento />
    );
  }

  if (!vista) {
    return <TitoloPagina titolo="Fantasquadre" sottotitolo="Nessuna fantasquadra attiva." />;
  }

  const Elenco = schermoMedio ? TabellaGiocatori : RigheGiocatori;

  return (
    <div>
      <SchedeSquadre squadre={lega.squadre} sceltaId={vista.squadra.id} />

      <div className="mt-6 space-y-4">
        <TitoloPagina
          titolo={vista.squadra.nome}
          sottotitolo={<Esito vista={vista} mercatoAperto={lega.mercatoAperto} />}
          azioni={<StatoDati />}
        />
        <Valori vista={vista} medie={lega.medie} />
        <div className="grid gap-4 lg:grid-cols-6">
          <RosaInCaselle
            vista={vista}
            parametri={lega.parametri}
            mercatoAperto={lega.mercatoAperto}
            className="lg:col-span-4"
          />
          <PrestitiPalmares vista={vista} className="lg:col-span-2" />
        </div>
      </div>

      <section aria-labelledby="titolo-giocatori" className="mt-10">
        <h2 id="titolo-giocatori" className="mb-3 text-base font-semibold">
          Giocatori in lista <span className="num font-normal text-tenue">{vista.lista.length}</span>
        </h2>
        <Elenco voci={vista.lista} lega={lega} squadraId={vista.squadra.id} perRuolo onApri={giocatore.apri} />
      </section>

      {vista.prestatiAltrove.length > 0 && (
        <section aria-labelledby="titolo-prestati" className="mt-10">
          <h2 id="titolo-prestati" className="mb-3 text-base font-semibold">
            Prestati ad altre squadre <span className="num font-normal text-tenue">{vista.prestatiAltrove.length}</span>
          </h2>
          <Elenco voci={vista.prestatiAltrove} lega={lega} onApri={giocatore.apri} />
        </section>
      )}

      <SchedaGiocatore lega={lega} id={giocatore.id} onChiudi={giocatore.chiudi} />
    </div>
  );
}

/** Prima apertura senza dati locali: la struttura finale con barre al posto dei valori. */
function Caricamento() {
  return (
    <div aria-busy="true" aria-label="Caricamento delle fantasquadre">
      <div className="flex h-11 items-center gap-6 border-b border-linea">
        {['w-24', 'w-28', 'w-20', 'w-24'].map((w, i) => (
          <Barra key={i} className={`h-4 ${w}`} />
        ))}
      </div>
      <div className="mt-6 space-y-4">
        <Barra className="h-7 w-48" />
        <Barra className="h-5 w-72 max-w-full" />
        <div className="grid grid-cols-2 gap-px rounded-2xl bg-superficie p-5 md:grid-cols-3">
          <Barra className="col-span-2 h-10 w-24 md:col-span-1" />
        </div>
        <div className="h-48 rounded-2xl bg-superficie" />
      </div>
    </div>
  );
}
