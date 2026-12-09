// Point d'entrée de la page d'inscription aux formations d'un SAMU (frontend/pages/inscriptions.html)
import { createApp } from 'vue';
import '@/inscriptions/inscriptions.css';
import PageInscriptions from '@/inscriptions/PageInscriptions.vue';

const app = document.getElementById('app');
if (app) createApp(PageInscriptions).mount(app);
