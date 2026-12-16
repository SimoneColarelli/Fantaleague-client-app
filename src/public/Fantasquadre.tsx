import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { messaggioErrore } from '../dati/api';
import { useLega } from '../dati/useLega';
import { Barra, BloccoErrore, TitoloPagina } from '../ui/comuni';
import { Selettore } from '../ui/Selettore';
import { ListaGiocatori } from './giocatori/ListaGiocatori';
import { SchedaGiocatore, useGiocatoreAperto } from './giocatori/SchedaGiocatore';
import { BarraValori, Intestazione, Palmares, RosaInCaselle } from './fantasquadre/componenti';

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
  const naviga = useNavigate();
  const giocatore = useGiocatoreAperto();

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
        <TitoloPagina titolo="Fantasquadre" />
        <BloccoErrore messaggio={messaggioErrore(query.error)} onRiprova={() => void query.refetch()} />
      </div>
    ) : (
      <Caricamento />
    );
  }

  if (!vista) {
    return <TitoloPagina titolo="Fantasquadre" sottotitolo="Nessuna fantasquadra attiva." />;
  }

  const id = vista.squadra.id;
  // Di proprietà: i giocatori con un contratto della squadra, anche fuori dalla Serie A o prestati.
  const diProprieta = [...vista.lista.filter((g) => g.contratto.fantasquadraId === id), ...vista.prestatiAltrove];
  const presiInPrestito = vista.lista.filter((g) => g.contratto.fantasquadraId !== id);

  return (
    <div>
      <Selettore
        etichetta="Fantasquadra"
        valore={String(id)}
        opzioni={lega.squadre.map(({ squadra }) => ({ valore: String(squadra.id), testo: squadra.nome }))}
        onCambia={(v) => void naviga(`/?squadra=${v}`, { replace: true })}
        className="lg:max-w-sm"
      />

      <div className="mt-5">
        <Intestazione vista={vista} parametri={lega.parametri} mercatoAperto={lega.mercatoAperto} />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <BarraValori vista={vista} />
        <RosaInCaselle vista={vista} parametri={lega.parametri} />
      </div>

      <section aria-labelledby="titolo-giocatori" className="mt-8">
        <h2 id="titolo-giocatori" className="mb-1 text-lg font-semibold">
          Giocatori di proprietà <span className="num font-normal text-tenue">{diProprieta.length}</span>
        </h2>
        <ListaGiocatori
          voci={diProprieta}
          lega={lega}
          squadraId={id}
          etichetta={`Giocatori di proprietà di ${vista.squadra.nome}`}
          onApri={giocatore.apri}
        />
      </section>

      {presiInPrestito.length > 0 && (
        <section aria-labelledby="titolo-prestiti" className="mt-8">
          <h2 id="titolo-prestiti" className="mb-1 text-lg font-semibold">
            In prestito da altre squadre <span className="num font-normal text-tenue">{presiInPrestito.length}</span>
          </h2>
          <ListaGiocatori
            voci={presiInPrestito}
            lega={lega}
            squadraId={id}
            etichetta={`Giocatori in prestito a ${vista.squadra.nome}`}
            onApri={giocatore.apri}
          />
        </section>
      )}

      <div className="mt-8">
        <Palmares vista={vista} />
      </div>

      <SchedaGiocatore lega={lega} id={giocatore.id} onChiudi={giocatore.chiudi} />
    </div>
  );
}

/** Prima apertura senza dati locali: la struttura finale con barre al posto dei valori. */
function Caricamento() {
  return (
    <div aria-busy="true" aria-label="Caricamento delle fantasquadre">
      <div className="h-14 rounded-full bg-superficie lg:max-w-sm" />
      <div className="mt-5 flex items-center justify-between">
        <Barra className="h-8 w-48" />
        <Barra className="h-10 w-14" />
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="h-[104px] rounded-3xl bg-superficie" />
        <div className="h-[132px] rounded-3xl bg-superficie" />
      </div>
    </div>
  );
}
