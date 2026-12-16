import type { Ruolo } from '../domain/tipi';
import type { GiocatoreApi } from '../shared/api';

/** I ruoli Mantra, dal portiere alle punte: l'ordine delle liste dei giocatori. */
export const ORDINE_MANTRA = ['Por', 'Dc', 'Dd', 'Ds', 'B', 'E', 'M', 'C', 'T', 'W', 'A', 'Pc'] as const;

/** Per i pochi giocatori senza ruoli Mantra nel listone. */
const DA_CLASSICO: Record<Ruolo, string> = { P: 'Por', D: 'Dc', C: 'C', A: 'A' };

/** Colori per reparto, come nell'app di Fantacalcio.it. */
const COLORE: Record<string, string> = {
  Por: 'bg-[#3d3108] text-[#fcd34d]',
  Dc: 'bg-[#0d3a22] text-[#4ade80]',
  Dd: 'bg-[#0d3a22] text-[#4ade80]',
  Ds: 'bg-[#0d3a22] text-[#4ade80]',
  B: 'bg-[#0d3a22] text-[#4ade80]',
  E: 'bg-[#0b2a66] text-[#8db8ff]',
  M: 'bg-[#0b2a66] text-[#8db8ff]',
  C: 'bg-[#0b2a66] text-[#8db8ff]',
  T: 'bg-[#371766] text-[#c9a8ff]',
  W: 'bg-[#371766] text-[#c9a8ff]',
  A: 'bg-[#5a1020] text-[#ff8fa1]',
  Pc: 'bg-[#5a1020] text-[#ff8fa1]',
};

type ConRuoli = Pick<GiocatoreApi, 'ruoli' | 'ruolo'>;

/** I ruoli Mantra di un giocatore, o quello che corrisponde al ruolo classico se mancano. */
export function ruoliDi(g: ConRuoli): string[] {
  return g.ruoli.length > 0 ? g.ruoli : [DA_CLASSICO[g.ruolo]];
}

/** Posizione del primo ruolo nell'ordine Mantra, per ordinare le liste. */
export function posizioneMantra(g: ConRuoli): number {
  const i = (ORDINE_MANTRA as readonly string[]).indexOf(ruoliDi(g)[0]!);
  return i < 0 ? ORDINE_MANTRA.length : i;
}

/** I ruoli Mantra in cerchietti colorati. */
export function RuoliMantra({ giocatore, className = '' }: { giocatore: ConRuoli; className?: string }) {
  const ruoli = ruoliDi(giocatore);
  return (
    <span className={`flex items-center gap-1 ${className}`}>
      <span className="sr-only">Ruoli {ruoli.join(', ')}</span>
      {ruoli.map((r) => (
        <span
          key={r}
          aria-hidden="true"
          className={`grid h-6 min-w-6 place-items-center rounded-full px-1 text-[11px] leading-none font-semibold ${
            COLORE[r] ?? 'bg-rialzo text-secondario'
          }`}
        >
          {r}
        </span>
      ))}
    </span>
  );
}
