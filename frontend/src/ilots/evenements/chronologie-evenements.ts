// Défilé temporel de la carte sur les événements : chacun apparaît à sa date de début
import type { EvenementCarte } from '@/api/carte';
import { jour, type PlageLecture } from './carte';

const debutDe = (e: EvenementCarte) => e.start_date.slice(0, 10);

export const datesDEvenements = (events: EvenementCarte[]) => [...new Set(events.map(debutDe))].sort();

export function plageEvenements(events: EvenementCarte[]): PlageLecture | null {
    const dates = datesDEvenements(events);
    const debut = dates[0];
    const fin = dates[dates.length - 1];
    if (!debut || !fin) return null;
    return { debut, fin, jours: Math.max(1, jour(fin) - jour(debut)) };
}

export const evenementsA = (events: EvenementCarte[], date: string) => events.filter(e => debutDe(e) <= date);
