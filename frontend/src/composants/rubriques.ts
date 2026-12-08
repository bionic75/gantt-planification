// État replié / déplié des rubriques d'un écran, mémorisé sur ce poste
import { ref, watch, type Ref } from 'vue';

export function useRubriques<T extends Record<string, boolean>>(cle: string, defauts: T): Ref<T> {
    let memo: Partial<T> = {};
    try {
        memo = JSON.parse(localStorage.getItem(cle) ?? '{}') as Partial<T>;
    } catch {
        /* stockage indisponible ou illisible */
    }
    const ouvertes = ref({ ...defauts, ...memo }) as Ref<T>;
    watch(
        ouvertes,
        etat => {
            try {
                localStorage.setItem(cle, JSON.stringify(etat));
            } catch {
                /* l'état n'est pas conservé */
            }
        },
        { deep: true }
    );
    return ouvertes;
}
