// Formations présentielles : annulation (Ctrl+Z) des modifications faites sur le planning
import { ref } from 'vue';
import type { SequenceFormation } from '@/api/formations';

export type Operation = { type: 'modifiee' | 'supprimee'; avant: SequenceFormation } | { type: 'ajoutee'; id: number };

interface Actions {
    modifierSequence: (s: SequenceFormation) => Promise<unknown>;
    ajouterSequence: (samu: string, s: SequenceFormation) => Promise<{ id: number }>;
    supprimerSequence: (id: number) => Promise<unknown>;
}

export function creerHistorique(actions: Actions) {
    const pile: Operation[] = [];
    const taille = ref(0);
    /** Une séquence supprimée puis recréée change d'identifiant */
    const nouveaux = new Map<number, number>();
    const actuel = (id: number): number => (nouveaux.has(id) ? actuel(nouveaux.get(id)!) : id);

    return {
        taille,
        noter(operation: Operation) {
            pile.push(operation);
            taille.value = pile.length;
        },
        vider() {
            pile.length = 0;
            nouveaux.clear();
            taille.value = 0;
        },
        /** Annule la dernière modification ; false s'il n'y en a aucune */
        async annuler(samu: string) {
            const operation = pile.pop();
            taille.value = pile.length;
            if (!operation) return false;
            if (operation.type === 'ajoutee') await actions.supprimerSequence(actuel(operation.id));
            else if (operation.type === 'modifiee')
                await actions.modifierSequence({ ...operation.avant, id: actuel(operation.avant.id!) });
            else {
                const { id } = await actions.ajouterSequence(samu, { ...operation.avant, id: undefined });
                nouveaux.set(actuel(operation.avant.id!), id);
            }
            return true;
        }
    };
}
