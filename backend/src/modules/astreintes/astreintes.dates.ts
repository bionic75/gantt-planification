// Dates d'une ligne d'astreinte/HNO : une année mal saisie (0002) la ferait disparaître du CRA
import { badRequest } from '../../lib/http-error.ts';

const dateValide = (v: unknown) => /^2[01]\d{2}-\d{2}-\d{2}$/.test(String(v)) && !Number.isNaN(Date.parse(String(v)));

export function assertDates(debut: unknown, fin: unknown) {
    if (!dateValide(debut) || !dateValide(fin)) throw badRequest('Date invalide : vérifiez l’année saisie');
    if (String(fin) < String(debut)) throw badRequest('La date de fin précède la date de début');
}
