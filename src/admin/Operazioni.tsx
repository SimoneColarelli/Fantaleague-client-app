import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { AnteprimaMovimentoFmApi, EsitoScritturaApi, RichiestaMovimentoFm } from '../shared/admin';
import type { VistaLega } from '../shared/lega';
import { TitoloPagina } from '../ui/comuni';
import { numero } from '../ui/formato';
import { IconaGiu } from '../ui/Icone';
import { inviaJson, useScrittura } from './api';
import { ConDatiAdmin } from './comuni';
import { Avvisi, Campo, CLASSE_CAMPO, MessaggioErrore, MessaggioEsito, Pulsante, Sezione } from './componenti';

export function Operazioni() {
  return (
    <div className="space-y-4">
      <TitoloPagina
        titolo="Operazioni"
        sottotitolo="Scambi, prestiti, svincoli e prolungamenti arriveranno qui. Per ora: i movimenti FM."
      />
      <ConDatiAdmin>{(lega) => <MovimentoFm lega={lega} />}</ConDatiAdmin>
    </div>
  );
}

type Verso = 'accredito' | 'addebito';

function MovimentoFm({ lega }: { lega: VistaLega }) {
  const [squadraId, setSquadraId] = useState(String(lega.squadre[0]?.squadra.id ?? ''));
  const [verso, setVerso] = useState<Verso>('addebito');
  const [importo, setImporto] = useState('');
  const [etichetta, setEtichetta] = useState('');
  const [data, setData] = useState(lega.oggi);

  const valore = Number(importo);
  const valido = Number.isInteger(valore) && valore > 0 && etichetta.trim() !== '' && squadraId !== '' && data !== '';
  const richiesta = (): RichiestaMovimentoFm => ({
    versione: lega.versione,
    fantasquadraId: Number(squadraId),
    importo: verso === 'addebito' ? -valore : valore,
    etichetta,
    data,
  });

  const anteprima = useMutation({
    mutationFn: (r: RichiestaMovimentoFm) =>
      inviaJson<AnteprimaMovimentoFmApi>('POST', '/api/admin/operazioni/movimento-fm?anteprima=1', r),
  });
  const registra = useScrittura((r: RichiestaMovimentoFm) =>
    inviaJson<EsitoScritturaApi & { operazioneId: number }>('POST', '/api/admin/operazioni/movimento-fm', r),
  );

  // Ogni modifica al modulo annulla l'anteprima: va ricontrollata.
  const modifica =
    <T,>(imposta: (v: T) => void) =>
    (v: T) => {
      imposta(v);
      anteprima.reset();
      registra.reset();
    };

  const controlla = (e: FormEvent) => {
    e.preventDefault();
    if (valido) anteprima.mutate(richiesta());
  };

  const conferma = () =>
    registra.mutate(richiesta(), {
      onSuccess: () => {
        anteprima.reset();
        setImporto('');
        setEtichetta('');
      },
    });

  return (
    <Sezione
      titolo="Movimento FM"
      descrizione="Premi, multe e correzioni. È l'unica operazione che può portare gli FM sotto zero."
    >
      <form onSubmit={controlla} className="space-y-4">
        <Campo etichetta="Fantasquadra">
          <span className="relative block">
            <select
              value={squadraId}
              onChange={(e) => modifica(setSquadraId)(e.target.value)}
              className={`${CLASSE_CAMPO} appearance-none pr-10`}
            >
              {lega.squadre.map((s) => (
                <option key={s.squadra.id} value={s.squadra.id}>
                  {s.squadra.nome} · {numero(s.squadra.fm)} FM
                </option>
              ))}
            </select>
            <IconaGiu className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-secondario" />
          </span>
        </Campo>

        <fieldset>
          <legend className="mb-1.5 text-sm text-secondario">Tipo</legend>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-rialzo p-1">
            {(['addebito', 'accredito'] as const).map((v) => (
              <label
                key={v}
                className={`flex h-9 cursor-pointer items-center justify-center rounded-lg text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-testo ${
                  verso === v ? 'bg-attivo font-medium text-testo' : 'text-secondario hover:text-testo'
                }`}
              >
                <input
                  type="radio"
                  name="verso"
                  value={v}
                  checked={verso === v}
                  onChange={() => modifica(setVerso)(v)}
                  className="sr-only"
                />
                {v === 'addebito' ? 'Addebito (−)' : 'Accredito (+)'}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <Campo etichetta="FM">
            <input
              inputMode="numeric"
              value={importo}
              onChange={(e) => modifica(setImporto)(e.target.value.replace(/\D/g, ''))}
              placeholder="0"
              className={`${CLASSE_CAMPO} num`}
            />
          </Campo>
          <Campo etichetta="Data">
            <input
              type="date"
              value={data}
              max={lega.oggi}
              onChange={(e) => modifica(setData)(e.target.value)}
              className={CLASSE_CAMPO}
            />
          </Campo>
        </div>

        <Campo etichetta="Causale" aiuto="Compare nello storico delle operazioni.">
          <input
            value={etichetta}
            onChange={(e) => modifica(setEtichetta)(e.target.value)}
            maxLength={200}
            placeholder="Es. multa per formazione non inserita"
            className={CLASSE_CAMPO}
          />
        </Campo>

        {!anteprima.data && (
          <Pulsante type="submit" tono="neutro" disabled={!valido} inCorso={anteprima.isPending}>
            Controlla
          </Pulsante>
        )}
      </form>

      <div className="mt-4 space-y-3">
        <MessaggioErrore errore={anteprima.error ?? registra.error} />
        {anteprima.data && !registra.data && (
          <div className="space-y-3 rounded-xl bg-rialzo p-4">
            <p className="text-sm">
              <span className="font-medium">{anteprima.data.squadra}</span>: {numero(anteprima.data.fmPrima)} →{' '}
              <span className={`num font-semibold ${anteprima.data.fmDopo < 0 ? 'text-negativo' : ''}`}>
                {numero(anteprima.data.fmDopo)} FM
              </span>
            </p>
            <Avvisi avvisi={anteprima.data.avvisi} />
            <div className="flex flex-wrap gap-2">
              <Pulsante tono="primario" inCorso={registra.isPending} onClick={conferma}>
                Registra il movimento
              </Pulsante>
              <Pulsante tono="piatto" disabled={registra.isPending} onClick={() => anteprima.reset()}>
                Modifica
              </Pulsante>
            </div>
          </div>
        )}
        <MessaggioEsito esito={registra.data} testo="Movimento registrato." />
      </div>
    </Sezione>
  );
}
