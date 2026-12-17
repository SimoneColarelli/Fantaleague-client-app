import type { Ruolo } from '../../domain/tipi';

export const NOMI_RUOLI: Record<Ruolo, string> = {
  P: 'Portieri',
  D: 'Difensori',
  C: 'Centrocampisti',
  A: 'Attaccanti',
};
