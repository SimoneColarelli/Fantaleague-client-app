// Parti comuni dei moduli delle operazioni: il flusso controlla → anteprima →
// registra (§7: ogni operazione ha un'anteprima e una conferma) e i campi
// ricorrenti (squadra, giocatori, pagamento, data, clausole).

import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { AnteprimaOperazioneApi, EsitoOperazioneApi } from '../shared/admin';
import type { VistaLega } from '../shared/lega';
import { Campo, CLASSE_CAMPO } from '../ui/campi';
import { numero } from '../ui/formato';
import { IconaGiu } from '../ui/Icone';
import { CardOperazione } from '../ui/operazioni';
import { inviaJson, useScrittura } from './api';
import { Avvisi, MessaggioErrore, MessaggioEsito, Pulsante } from './componenti';

export {
  AggiungiGiocatore,
  CampoNumeroRialzato,
  CampoPagamento,
  GiocatoreScelto,
  NESSUN_PAGAMENTO,
  pagamentoRichiesta,
  SceltaSquadra,
  type ValorePagamento,
} from '../ui/campi';

/**
 * Modulo di un'operazione. "Controlla" chiede l'anteprima al server; la
 * conferma registra esattamente la richiesta controllata. Se il modulo
 * cambia dopo il controllo, l'anteprima sparisce e va rifatta.
 */
export function Flusso<R>({
  percorso,
  richiesta,
  lega,
  testoConferma,
  testoEsito,
  onRegistrata,
  children,
}: {
  percorso: string;
  /** `null` finché il modulo non è completo. */
  richiesta: R | null;
  lega: VistaLega;
  testoConferma: string;
  testoEsito: string;
  onRegistrata: () => void;
  children: ReactNode;
}) {
  const chiave = richiesta === null ? null : JSON.stringify(richiesta);
  const [controllata, setControllata] = useState<{ chiave: string; richiesta: R } | null>(null);
  const anteprima = useMutation({
    mutationFn: (r: R) => inviaJson<AnteprimaOperazioneApi>('POST', `${percorso}?anteprima=1`, r),
  });
  const registra = useScrittura((r: R) => inviaJson<EsitoOperazioneApi>('POST', percorso, r));

  const aggiornata = controllata !== null && controllata.chiave === chiave;

  const controlla = (e: FormEvent) => {
    e.preventDefault();
    if (richiesta === null || chiave === null) return;
    registra.reset();
    setControllata({ chiave, richiesta });
    anteprima.mutate(richiesta);
  };

  const conferma = () => {
    if (!controllata) return;
    registra.mutate(controllata.richiesta, {
      onSuccess: () => {
        setControllata(null);
        anteprima.reset();
        onRegistrata();
      },
    });
  };

  return (
    <div className="space-y-4">
      <form onSubmit={controlla} className="space-y-4">
        {children}
        {!(aggiornata && anteprima.data) && (
          <Pulsante
            type="submit"
            tono="neutro"
            disabled={richiesta === null}
            inCorso={aggiornata && anteprima.isPending}
          >
            Controlla
          </Pulsante>
        )}
      </form>

      <MessaggioErrore errore={(aggiornata ? anteprima.error : null) ?? registra.error} />

      {aggiornata && anteprima.data && !registra.isSuccess && (
        <div className="space-y-3">
          <AnteprimaOperazione anteprima={anteprima.data} lega={lega} />
          <div className="flex flex-wrap gap-2">
            <Pulsante tono="primario" inCorso={registra.isPending} onClick={conferma}>
              {testoConferma}
            </Pulsante>
            <Pulsante
              tono="piatto"
              disabled={registra.isPending}
              onClick={() => {
                setControllata(null);
                anteprima.reset();
              }}
            >
              Modifica
            </Pulsante>
          </div>
        </div>
      )}
      <MessaggioEsito esito={registra.data} testo={testoEsito} />
    </div>
  );
}

function AnteprimaOperazione({ anteprima, lega }: { anteprima: AnteprimaOperazioneApi; lega: VistaLega }) {
  const cambiati = anteprima.fm.filter((s) => s.prima !== s.dopo);
  return (
    <div className="space-y-3" aria-live="polite">
      <p className="text-sm text-secondario">Anteprima: così comparirà nello storico.</p>
      <CardOperazione op={anteprima.operazione} nomi={lega.nomi} rialzata />
      {cambiati.length > 0 && (
        <ul className="space-y-1 rounded-xl bg-rialzo px-4 py-3 text-sm">
          {cambiati.map((s) => (
            <li key={s.fantasquadraId} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">FM di {lega.nomi.get(s.fantasquadraId)}</span>
              <span className="num flex-none">
                <span className="text-secondario">{numero(s.prima)} → </span>
                <span className={`font-semibold ${s.dopo < 0 ? 'text-negativo' : ''}`}>{numero(s.dopo)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Avvisi avvisi={anteprima.avvisi} />
    </div>
  );
}

// ——— Campi ———

export function CampoData({
  valore,
  onCambia,
  lega,
  min,
  etichetta = "Data dell'operazione",
}: {
  valore: string;
  onCambia: (v: string) => void;
  lega: VistaLega;
  min?: string;
  etichetta?: string;
}) {
  return (
    <Campo etichetta={etichetta}>
      <input
        type="date"
        value={valore}
        min={min}
        max={lega.oggi}
        onChange={(e) => onCambia(e.target.value)}
        className={CLASSE_CAMPO}
      />
    </Campo>
  );
}

export function CampoClausole({ valore, onCambia }: { valore: string; onCambia: (v: string) => void }) {
  return (
    <Campo etichetta="Clausole e dettagli" aiuto="Facoltativo: compare nello storico pubblico.">
      <textarea
        value={valore}
        onChange={(e) => onCambia(e.target.value)}
        maxLength={2000}
        rows={2}
        className={`${CLASSE_CAMPO} h-auto min-h-11 resize-y py-2.5`}
      />
    </Campo>
  );
}
