<!-- Rubrique repliable, à l'apparence de celles de l'onglet « Administration » de l'aide à l'affectation : carte
     blanche, chevron, icône, titre, description (ou actions) à droite. Un clic sur l'en-tête (hors boutons) ou sur le
     titre (bouton, état annoncé par aria-expanded) replie ou déplie le corps. -->
<script setup lang="ts">
import IconeRubrique, { type NomIconeRubrique } from './IconeRubrique.vue';

defineProps<{ titre: string; idCorps: string; icone: NomIconeRubrique; description?: string }>();
const ouverte = defineModel<boolean>('ouverte', { default: false });

function basculer(e: MouseEvent) {
    // Les commandes placées dans l'en-tête gardent leur action ; seul le bouton du titre bascule
    const commande = (e.target as HTMLElement).closest('button, a, input, select, label');
    if (commande && !commande.classList.contains('gp-rubrique__basculer')) return;
    ouverte.value = !ouverte.value;
}
</script>

<template>
    <section class="gp-rubrique" :class="{ 'gp-rubrique--ouverte': ouverte }">
        <header class="gp-rubrique__entete" title="Replier / déplier cette rubrique" @click="basculer">
            <h3 class="gp-rubrique__titre">
                <button
                    type="button"
                    class="gp-rubrique__basculer"
                    :aria-expanded="ouverte ? 'true' : 'false'"
                    :aria-controls="idCorps"
                >
                    <svg class="gp-rubrique__chevron" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                        <path d="m6 9 6 6 6-6" />
                    </svg>
                    <IconeRubrique class="gp-rubrique__icone" :nom="icone" />
                    <span>{{ titre }}</span>
                </button>
            </h3>
            <slot name="actions">
                <span v-if="description" class="gp-rubrique__description">{{ description }}</span>
            </slot>
        </header>
        <div v-show="ouverte" :id="idCorps" class="gp-rubrique__corps">
            <slot />
        </div>
    </section>
</template>

<style scoped>
.gp-rubrique {
    background: #fff;
    border: 1px solid #dfe5ef;
    border-radius: 14px;
    margin: 18px 0;
    padding: 16px 20px;
    box-shadow: 0 2px 8px rgba(30, 60, 110, 0.06);
}
.gp-rubrique__entete {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    cursor: pointer;
    user-select: none;
}
.gp-rubrique .gp-rubrique__titre {
    margin: 0;
    padding: 0;
    border: none;
    font-size: 16px;
}
.gp-rubrique .gp-rubrique__basculer,
.gp-rubrique .gp-rubrique__basculer:hover {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    width: auto;
    margin: 0;
    padding: 0;
    border: none;
    background: none;
    box-shadow: none;
    transform: none;
    color: #0f4c5c;
    font: inherit;
    font-weight: 700;
    text-align: left;
    cursor: pointer;
}
.gp-rubrique__basculer:focus-visible {
    outline: 2px solid var(--gp-primaire);
    outline-offset: 3px;
}
.gp-rubrique__chevron {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
    transform: rotate(-90deg);
    transition: transform 0.15s;
}
.gp-rubrique--ouverte .gp-rubrique__chevron {
    transform: none;
}
.gp-rubrique__icone {
    flex: none;
    color: #0f766e;
}
.gp-rubrique__description {
    color: #64748b;
    font-size: 13px;
}
.gp-rubrique__corps {
    margin-top: 14px;
}
</style>
