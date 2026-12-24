<!-- Section repliable de l'onglet Administration, au format des rubriques de l'Aide à l'affectation : carte blanche,
     chevron, titre (bouton d'ouverture, état annoncé par aria-expanded), corps masqué tant que la section est fermée.
     La teinte n'est plus utilisée (toutes les rubriques ont la même apparence). -->
<script setup lang="ts">
export type TeinteSection = 'indigo' | 'indigo-fonce' | 'jaune' | 'vert' | 'vert-fonce' | 'rose' | 'lavande' | 'orange';

defineProps<{ titre: string; idCorps: string; teinte: TeinteSection }>();
const emit = defineEmits<{ ouverture: [] }>();
const ouverte = defineModel<boolean>('ouverte', { default: false });

function basculer() {
    // Nouvelle valeur gardée localement : contrôlée par le parent (v-model), ouverte.value n'est mise à jour qu'au
    // rendu suivant
    const ouvrir = !ouverte.value;
    ouverte.value = ouvrir;
    if (ouvrir) emit('ouverture');
}
</script>

<template>
    <section class="form-section gp-section-admin" :class="{ 'gp-section-admin--ouverte': ouverte }">
        <h3 class="gp-section-admin__titre">
            <button
                type="button"
                class="gp-section-admin__basculer"
                :aria-expanded="ouverte ? 'true' : 'false'"
                :aria-controls="idCorps"
                @click="basculer"
            >
                <svg class="gp-section-admin__chevron" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                </svg>
                <span>{{ titre }}</span>
                <!-- Complément du titre (ex. compteur) -->
                <slot name="complement" />
            </button>
        </h3>
        <div v-show="ouverte" :id="idCorps" class="gp-section-admin__corps">
            <slot />
        </div>
    </section>
</template>

<style scoped>
.gp-section-admin {
    background: #fff;
    border: 1px solid #dfe5ef;
    border-radius: 14px;
    margin: 18px 0;
    padding: 16px 20px;
    box-shadow: 0 2px 8px rgba(30, 60, 110, 0.06);
}
.gp-section-admin__titre {
    border-left: none;
    margin: 0;
    padding: 0;
    font-size: 16px;
    font-weight: 700;
    color: #0f4c5c;
}
.gp-section-admin__basculer,
.gp-section-admin__basculer:hover {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
}
.gp-section-admin__basculer:focus-visible {
    outline: 2px solid var(--gp-primaire);
    outline-offset: 3px;
}
.gp-section-admin__chevron {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
    transform: rotate(-90deg);
    transition: transform 0.15s;
}
.gp-section-admin--ouverte .gp-section-admin__chevron {
    transform: none;
}
.gp-section-admin__corps {
    margin-top: 15px;
}
</style>
