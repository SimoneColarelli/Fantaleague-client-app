// Il marchio della lega, nelle versioni per il tema scuro generate da
// `npm run marchio` a partire dagli originali in public/icons.

interface PropsMarchio {
  className?: string;
}

/** Il pallone con le stelle, da solo: barre in alto e spazi piccoli. */
export const Pittogramma = ({ className }: PropsMarchio) => (
  <img src="/icons/pittogramma.png" alt="" width={192} height={188} className={`object-contain ${className ?? ''}`} />
);

/** La scritta MAGIC LEAGUE con «Fantacalcio manageriale». */
export const Logotipo = ({ className }: PropsMarchio) => (
  <img src="/icons/logotipo.png" alt="Magic League" width={960} height={198} className={className} />
);

/** Pittogramma e scritta insieme, per gli spazi grandi. */
export const MarchioCompleto = ({ className }: PropsMarchio) => (
  <img src="/icons/completo.png" alt="Magic League" width={720} height={534} className={className} />
);
