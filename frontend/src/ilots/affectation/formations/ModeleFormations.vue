<!-- Modèle PowerPoint des exports du planning de formation (import et suppression réservés à l'administrateur) -->
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import type { ModeleExport } from '@/api/affectation';
import { apiFormations } from '@/api/formations';
import { useConfirmation } from '@/composants/confirmation';

defineProps<{ admin: boolean }>();

const confirmer = useConfirmation();
const modele = ref<ModeleExport>({ exists: false });
const message = ref('');
const erreur = ref(false);
const fichier = ref<HTMLInputElement | null>(null);

function dire(texte: string, echec = false) {
    message.value = texte;
    erreur.value = echec;
}

const lire = (f: File) =>
    new Promise<string>((ok, ko) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result));
        r.onerror = () => ko(new Error('Lecture du fichier impossible'));
        r.readAsDataURL(f);
    });

async function importer() {
    const champ = fichier.value;
    const f = champ?.files?.[0];
    if (champ) champ.value = '';
    if (!f) return;
    if (!/\.pptx$/i.test(f.name)) return dire('Choisissez un fichier PowerPoint (.pptx).', true);
    dire('Import et analyse du modèle…');
    try {
        modele.value = await apiFormations.importerModele(f.name, await lire(f));
        dire('Modèle importé.');
    } catch (e) {
        dire((e as Error).message, true);
    }
}

async function supprimer() {
    const accord = await confirmer(
        'Supprimer le modèle ? Les exports reviendront à la mise en page standard.',
        'Supprimer'
    );
    if (!accord) return;
    try {
        modele.value = await apiFormations.supprimerModele();
        dire('Modèle supprimé.');
    } catch (e) {
        dire((e as Error).message, true);
    }
}

onMounted(async () => {
    try {
        modele.value = await apiFormations.modele();
    } catch (e) {
        dire((e as Error).message, true);
    }
});
</script>

<template>
    <div class="fp-modele">
        <p v-if="modele.exists">
            Modèle utilisé : <b>{{ modele.name }}</b>
        </p>
        <p v-else>Aucun modèle : les exports utilisent la mise en page standard.</p>
        <p class="fp-aide">
            Fichier PowerPoint (.pptx) contenant une diapositive « Titre et contenu ». Il habille les exports PowerPoint
            et PDF, ainsi que le PDF envoyé par courriel. L'export Excel n'est pas concerné.
        </p>
        <div v-if="admin" class="fp-modele-actions">
            <input
                ref="fichier"
                type="file"
                accept=".pptx"
                hidden
                aria-label="Modèle d’export (.pptx)"
                @change="importer"
            />
            <button type="button" class="fp-bouton" @click="fichier?.click()">Importer un modèle (.pptx)</button>
            <button v-if="modele.exists" type="button" class="fp-bouton" @click="supprimer">Supprimer le modèle</button>
        </div>
        <p v-else class="fp-aide">Seul un administrateur peut changer le modèle.</p>
        <p v-if="message" role="status" :class="{ 'fp-erreur': erreur }">{{ message }}</p>
    </div>
</template>
