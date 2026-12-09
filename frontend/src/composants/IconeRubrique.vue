<!-- Icône au trait d'une rubrique (AppRubrique) : tracés constants, décorative -->
<script setup lang="ts">
defineProps<{ nom: NomIconeRubrique }>();
</script>

<script lang="ts">
const TRACES = {
    archive:
        '<rect x="3" y="4" width="18" height="5" rx="1.2"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>',
    mesure: '<path d="M3 17 17 3l4 4L7 21z"/><path d="m7 13 2 2M10 10l2 2M13 7l2 2"/>',
    calendrier:
        '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7.5 14h3M13.5 14h3M7.5 17.5h3"/>',
    inscription:
        '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M18.5 7v6M15.5 10h6"/>',
    palette:
        '<path d="M12 2C6.5 2 2 6.5 2 12s4.500 10 10 10c.9 0 1.7-.7 1.7-1.7 0-.4-.2-.8-.5-1.1-.3-.3-.5-.7-.5-1.1 0-.9.7-1.7 1.7-1.7H16c3.1 0 5.6-2.5 5.6-5.6C22 6 17.5 2 12 2z"/><circle cx="7" cy="12" r="1"/><circle cx="9" cy="7.5" r="1"/><circle cx="14" cy="6.5" r="1"/><circle cx="17.5" cy="10" r="1"/>',
    curseurs:
        '<path d="M4 7h8.5M17.5 7H20M4 17h2.5M11.5 17H20"/><circle cx="15" cy="7" r="2.4"/><circle cx="9" cy="17" r="2.4"/>',
    fiole: '<path d="M9 3h6M10 3v6l-5.5 9.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.500-2.500L14 9V3M7.5 15h9"/>',
    liste: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    filtre: '<path d="M3 5h18l-7 8v6l-4-2v-4z"/>',
    equipe: '<circle cx="9" cy="8" r="3.3"/><path d="M2.5 20c0-3.500 2.9-5.800 6.500-5.800s6.500 2.300 6.500 5.800M16 5a3.300 3.300 0 0 1 0 6.200M18 14.500c2.200.800 3.500 2.800 3.500 5.500"/>',
    tableau: '<rect x="3" y="4.5" width="18" height="15" rx="2.2"/><path d="M3 9.5h18M3 14.5h18M9.5 9.5v10"/>',
    graphique: '<path d="M4 4v16h16M8 16v-4M12.500 16V8M17 16v-6"/>',
    outils: '<path d="M14.500 6.500a4 4 0 0 0 5 5L11 20a2.100 2.100 0 0 1-3-3l8.500-8.500M14.500 6.500A4 4 0 0 1 19 3l-2.500 3L18 8l3-2.500"/>',
    regles: '<path d="M12 3 3 8l9 5 9-5zM3 13l9 5 9-5"/>',
    courriel: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
    synchro: '<path d="M20 11a8 8 0 0 0-14-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14 4.5L20 16M20 20v-4h-4"/>',
    fichier: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M8.500 13h7M8.500 17h5"/>',
    import: '<path d="M12 3v12M7 10l5 5 5-5M4 19h16"/>',
    oeil: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    dupliquer:
        '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M15 9V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h4M15 12v6M12 15h6"/>',
    corbeille: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>'
};
export type NomIconeRubrique = keyof typeof TRACES;
</script>

<template>
    <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="none"
        stroke="currentColor"
        stroke-width="1.9"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
    >
        <!-- Tracés constants du composant, jamais de donnée saisie -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <g v-html="TRACES[nom]"></g>
    </svg>
</template>
