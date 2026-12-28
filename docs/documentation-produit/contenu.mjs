// Contenu du guide : parties, chapitres et fiches. Chaque fiche a un identifiant stable (ne pas renuméroter).
// capture : go = actions jouées avant la photo, reperes = éléments numérotés (sélecteur CSS ou « text:libellé »),
// par = profil connecté (admin par défaut). Les repères reprennent les numéros des étapes.
export const VERSION = '3.27.0';

export const PROFILS = {
    SA: ['Super administrateur', 'sadm'],
    A: ['Administrateur', 'adm'],
    E: ['Expert Métier', 'exp'],
    U: ['Utilisateur', 'usr'],
    R: ['RH', 'rh']
};

const onglet = t => ['click', `.tab-btn[data-tab=${t}]`];
const rida = ['app', 'RIDA'];
const aff = id => [['app', 'Aide à l'], ...(id ? [['click', `#affectationTab${id}`]] : [])];

export const CHAPITRES = [
    {
        id: 'dem',
        code: 'DEM',
        partie: 'A',
        titre: 'Démarrer',
        intro: 'Se connecter, comprendre son profil et se repérer. À lire une fois, quel que soit votre profil.',
        fiches: [
            {
                id: 'DEM-01',
                titre: 'Me connecter',
                profils: ['SA', 'A', 'E', 'U', 'R'],
                chemin: 'Adresse de la plateforme › écran de connexion',
                avant: 'Un identifiant et un mot de passe fournis par un administrateur.',
                etapes: [
                    'Saisissez votre <b>identifiant</b>.',
                    'Saisissez votre <b>mot de passe</b> (l’œil permet de l’afficher).',
                    'Cliquez sur <b>Continuer</b> ou tapez Entrée.'
                ],
                resultat: 'L’Accueil s’ouvre. Selon les réglages, un code de vérification peut d’abord être demandé.',
                savoir: [
                    'À la première connexion, un nouveau mot de passe peut vous être demandé.',
                    'Avec la double authentification, le code arrive par e-mail ou vient de votre application TOTP.',
                    'Si plusieurs profils sont attribués à votre compte, choisissez-en un.'
                ],
                voir: ['DEM-02', 'DEM-03'],
                capture: { par: 'aucun', reperes: ['#loginUsername', '#loginPassword', 'text:Continuer'] }
            },
            {
                id: 'DEM-02',
                titre: 'Comprendre les profils et les onglets visibles',
                profils: ['SA', 'A', 'E', 'U', 'R'],
                chemin: 'Barre d’onglets',
                etapes: [
                    'Le nom de votre <b>profil actif</b> est affiché à côté de votre nom.',
                    'La <b>barre d’onglets</b> ne montre que ce que ce profil autorise.'
                ],
                tableau: [
                    ['Profil', 'Rôle'],
                    ['Administrateur', 'Tous les onglets : ressources, comptes, paramètres, CRA.'],
                    ['Super administrateur', 'Administrateur chargé des réglages sensibles (sécurité).'],
                    ['Expert Métier', 'Son planning, les événements, ses astreintes et son CRA.'],
                    ['Utilisateur', 'Consultation du planning, des événements et des adresses.'],
                    ['RH', 'CRA signés et diffusés, ressources.']
                ],
                savoir: [
                    'Les onglets par profil sont réglables par l’administrateur : votre écran peut différer.',
                    'Voir la matrice complète en annexe.'
                ],
                voir: ['DEM-03', 'ANX-01'],
                capture: { reperes: ['text:Administrateur', '.tab-btn[data-tab=resources]'] }
            },
            {
                id: 'DEM-03',
                titre: 'Me repérer : en-tête, applications, aide',
                profils: ['SA', 'A', 'E', 'U', 'R'],
                chemin: 'Bandeau du haut',
                etapes: [
                    '<b>Applications</b> : changer d’outil (affectation, RIDA, déplacements, analyse).',
                    '<b>Maison</b> : revenir à l’Accueil.',
                    '<b>Livre ouvert</b> : ce guide d’utilisation, à l’écran ou en PDF.',
                    '<b>Point d’interrogation</b> : aide en ligne.',
                    '<b>Lune / soleil</b> : mode sombre.',
                    '<b>Flèche rouge</b> : se déconnecter.'
                ],
                savoir: [
                    'Seules les applications attribuées à votre compte sont proposées.',
                    'Un changement de profil se fait sans déconnexion, depuis l’en-tête, si votre compte en a plusieurs.'
                ],
                voir: ['DEM-02', 'ACC-01'],
                capture: {
                    reperes: ['#appSwitcherBtn', '#homeBtn', '#guideBtn', '#helpBtn', '#colorModeBtn', '.logout-icon']
                }
            }
        ]
    },
    {
        id: 'acc',
        code: 'ACC',
        partie: 'C',
        titre: 'Accueil',
        intro: 'La synthèse du jour et de la semaine, et les accès rapides.',
        fiches: [
            {
                id: 'ACC-01',
                titre: 'Lancer une action avec les accès rapides',
                profils: ['SA', 'A', 'E', 'U'],
                chemin: 'Accueil › Accès rapides',
                etapes: [
                    'Cliquez sur une <b>tuile</b> pour ouvrir directement la fonction.',
                    'Cliquez sur le bandeau <b>Accès rapides</b> pour replier ou déplier la rubrique.'
                ],
                resultat: 'La fonction s’ouvre sur le bon écran.',
                savoir: [
                    'Seules les tuiles permises à votre profil sont affichées.',
                    'Les tuiles se réorganisent par glisser-déposer (ordre mémorisé par navigateur).'
                ],
                voir: ['ACC-02', 'ACC-03'],
                capture: { reperes: ['.ac-raccourci', '.ac-rubrique__bascule'] }
            },
            {
                id: 'ACC-02',
                titre: 'Repérer les ressources à pourvoir',
                profils: ['SA', 'A', 'E', 'U'],
                chemin: 'Accueil › Ressources à pourvoir (3 prochains mois)',
                etapes: [
                    'Chaque ligne donne le SAMU, l’activité, ses dates et le nombre de ressources manquantes. Cliquez dessus pour ouvrir l’Aide à l’affectation.',
                    'Choisissez le <b>tri</b> : date, nom du SAMU ou chef de projet.'
                ],
                savoir: [
                    '« 1/4 » : une ressource affectée sur quatre nécessaires.',
                    'Les activités complètes n’apparaissent pas.',
                    'Le clic sur une ligne demande l’accès à l’Aide à l’affectation.'
                ],
                voir: ['AFF-03'],
                capture: { reperes: ['.ac-pourvoir__lien', 'select'] }
            },
            {
                id: 'ACC-03',
                titre: 'Savoir qui travaille aujourd’hui et cette semaine',
                profils: ['SA', 'A', 'E', 'U'],
                chemin: 'Accueil › Aujourd’hui / Semaine en cours',
                etapes: [
                    '<b>Aujourd’hui</b> : experts disponibles, astreinte HO et événements du jour.',
                    '<b>Semaine en cours</b> : tableau expert × jour et événements de la semaine.',
                    'Les flèches <b>‹ ›</b> passent à la semaine précédente ou suivante.'
                ],
                savoir: ['Un expert disponible sans affectation est indiqué « En attente d’affectation ».'],
                voir: ['PLA-01'],
                capture: {
                    go: [['scroll', 'text:Semaine en cours']],
                    reperes: ['text:Aujourd’hui', 'text:Semaine en cours', '.ac-nav__bouton']
                }
            }
        ]
    },
    {
        id: 'res',
        code: 'RES',
        partie: 'C',
        titre: 'Ressources',
        intro: 'Les fiches des experts mis à disposition.',
        fiches: [
            {
                id: 'RES-01',
                titre: 'Consulter et ajouter une ressource',
                profils: ['SA', 'A'],
                chemin: 'Ressources',
                etapes: [
                    'Ouvrez l’onglet <b>Ressources</b>.',
                    'Dépliez <b>Ajouter une nouvelle ressource</b> et renseignez nom, prénom, trigramme, SAMU, taux de mise à disposition et date de début.',
                    'Cliquez sur un <b>en-tête de colonne</b> pour trier ; sur le nom d’un expert pour modifier sa fiche.'
                ],
                resultat: 'La ressource apparaît dans le tableau et dans la Planification.',
                savoir: [
                    'L’ES de rattachement est rempli depuis l’adresse de la localisation.',
                    'Un triangle d’avertissement sur le nom signale une anomalie (détail au survol).',
                    'Pour modifier l’astreinte HO, l’expert doit avoir un compte lié à sa ressource.'
                ],
                voir: ['PLA-01', 'ADM-01'],
                capture: {
                    go: [onglet('resources')],
                    reperes: ['.tab-btn[data-tab=resources]', 'text:▶ Ajouter une nouvelle ressource', 'th']
                }
            }
        ]
    },
    {
        id: 'pla',
        code: 'PLA',
        partie: 'C',
        titre: 'Planification',
        intro: 'Le planning mensuel des experts, par demi-journées.',
        fiches: [
            {
                id: 'PLA-01',
                titre: 'Lire le planning',
                profils: ['SA', 'A', 'E', 'U'],
                chemin: 'Planification',
                etapes: [
                    'Ouvrez l’onglet <b>Planification</b>.',
                    'Dépliez la <b>Légende</b> pour lire les codes de disponibilité et d’affectation.',
                    'Chaque expert a trois lignes (disponibilité, affectation, localisation), chaque jour deux colonnes (AM et PM).'
                ],
                savoir: [
                    'La planification fait foi pour l’Aide à l’affectation.',
                    'La ligne des congés scolaires, jours fériés et événements reste visible quand vous descendez.'
                ],
                voir: ['PLA-02', 'PLA-03', 'PLA-04'],
                capture: {
                    go: [onglet('planning')],
                    reperes: ['.tab-btn[data-tab=planning]', 'text:▶ Légende', 'text:Disponibilité']
                }
            },
            {
                id: 'PLA-02',
                titre: 'Changer de mois et ajuster l’affichage',
                profils: ['SA', 'A', 'E', 'U'],
                chemin: 'Planification',
                etapes: [
                    '<b>Mois précédent</b> / <b>Mois suivant</b> pour naviguer.',
                    'Le <b>zoom</b> (− / +) agrandit ou réduit la grille ; <b>Reset</b> revient à 100 %.',
                    '<b>Options d’affichage</b> : filtrer les experts disponibles pour l’ANS et les types d’événements.'
                ],
                savoir: [
                    'Le bouton (−) devant un expert masque sa ligne ; « masqués » la rétablit.',
                    'Le filtre « Disponibles pour l’ANS » n’est pas mémorisé.'
                ],
                voir: ['PLA-01'],
                capture: {
                    go: [onglet('planning')],
                    reperes: ['text:<< Mois précédent', 'text:Reset', 'text:▶ Options d’affichage']
                }
            },
            {
                id: 'PLA-03',
                titre: 'Saisir ou modifier une affectation',
                profils: ['SA', 'A', 'E'],
                chemin: 'Planification › cellule',
                avant: 'Profil Administrateur, ou Expert pour son propre planning.',
                etapes: [
                    'Cliquez sur la <b>cellule</b> du jour et de la demi-journée.',
                    'Choisissez le <b>code</b> voulu dans le panneau de saisie.'
                ],
                resultat: 'La cellule change immédiatement de couleur et d’icône.',
                savoir: [
                    'Pour une affectation SAMU, renseignez aussi la localisation (SAMU concerné).',
                    'Les profils Utilisateur et RH ne modifient pas le planning.'
                ],
                voir: ['PLA-01', 'PLA-04', 'CRA-03'],
                capture: { go: [onglet('planning')], reperes: [] }
            },
            {
                id: 'PLA-04',
                titre: 'Rechercher des experts disponibles',
                profils: ['SA', 'A', 'E', 'U'],
                chemin: 'En-tête › loupe',
                etapes: [
                    'Cliquez sur la <b>loupe</b> de l’en-tête.',
                    'Choisissez experts, période, disponibilités, affectations et localisations (Ctrl ou Cmd pour plusieurs choix), puis lancez la recherche.'
                ],
                resultat: 'Les résultats sont regroupés par expert.',
                voir: ['PLA-01'],
                capture: { go: [onglet('planning'), ['click', '#searchBtn']], reperes: ['#searchBtn'] }
            }
        ]
    },
    {
        id: 'evt',
        code: 'EVT',
        partie: 'C',
        titre: 'Événements et cartographie',
        intro: 'Créer, filtrer et visualiser les événements.',
        fiches: [
            {
                id: 'EVT-01',
                titre: 'Créer un événement',
                profils: ['SA', 'A', 'E', 'U'],
                chemin: 'Événements / Cartographie › Ajouter / Modifier un événement',
                etapes: [
                    'Ouvrez l’onglet <b>Événements / Cartographie</b>.',
                    'Dépliez <b>Ajouter / Modifier un événement</b> : choisissez le type, les dates, la localisation et les participants, vérifiez l’aperçu, puis enregistrez.'
                ],
                resultat: 'L’événement apparaît dans la liste et sur la ligne des événements du planning.',
                savoir: [
                    'La couleur et l’icône dépendent du type choisi.',
                    'Seuls les experts disponibles sur la période sont proposés comme participants.'
                ],
                voir: ['EVT-02', 'PLA-01'],
                capture: {
                    go: [onglet('evenements'), ['click', '.ev-form__basculer']],
                    reperes: ['.tab-btn[data-tab=evenements]', '.ev-form__basculer']
                }
            },
            {
                id: 'EVT-02',
                titre: 'Filtrer, exporter et cartographier les événements',
                profils: ['SA', 'A', 'E', 'U'],
                chemin: 'Événements / Cartographie',
                etapes: [
                    '<b>Filtrez</b> par type, localisation, participant ou dates ; basculez entre Accordéon et Tableau.',
                    'Exportez la liste en <b>CSV</b> ou <b>HTML</b>.',
                    'Ouvrez la <b>Carte des Événements / Déplacements</b>.',
                    '<b>Rechercher les doublons</b> (administrateurs) : conserver une occurrence puis fusionner.'
                ],
                savoir: ['La fusion supprime les doublons et ajoute leurs participants à l’événement conservé.'],
                voir: ['EVT-01'],
                capture: {
                    go: [onglet('evenements')],
                    reperes: ['text:Accordéon', 'text:CSV', 'text:Carte des Événements', 'text:Rechercher les doublons']
                }
            }
        ]
    },
    {
        id: 'trip',
        code: 'TRIP',
        partie: 'C',
        titre: 'SAMU-SAS TripAdVisor',
        intro: 'Les bonnes adresses partagées autour de chaque SAMU-SAS.',
        fiches: [
            {
                id: 'TRIP-01',
                titre: 'Trouver ou ajouter une bonne adresse',
                profils: ['SA', 'A', 'E', 'U', 'R'],
                chemin: 'SAMU-SAS TripAdVisor',
                etapes: [
                    'Filtrez par <b>SAMU-SAS</b>, typologie, créateur ou texte libre.',
                    'Cliquez sur la pastille d’un SAMU-SAS sur la <b>carte</b> pour voir ses lieux.',
                    '<b>Ajouter un lieu</b> : rattachement, typologie, nom (des suggestions apparaissent après 3 lettres), commentaire et note.'
                ],
                savoir: [
                    'Tout le monde note (1 à 5 étoiles) et commente.',
                    'Seuls le créateur d’un lieu ou un administrateur le modifient ou le suppriment.'
                ],
                voir: ['ACC-01'],
                capture: {
                    go: [onglet('tripadvisor'), ['wait', 2500]],
                    reperes: ['select', '.leaflet-container', 'text:Ajouter un lieu']
                }
            }
        ]
    },
    {
        id: 'cra',
        code: 'CRA',
        partie: 'C',
        titre: 'Compte rendu d’activité',
        intro: 'Le récapitulatif mensuel des astreintes et heures non ouvrées : préparation, signature, visas, diffusion.',
        fiches: [
            {
                id: 'CRA-01',
                titre: 'Lancer un CRA',
                profils: ['SA', 'A'],
                chemin: 'CRA › CRA à lancer',
                etapes: [
                    'Choisissez l’<b>expert</b>.',
                    'Choisissez le <b>mois</b>.',
                    'Cliquez sur <b>Lancer le CRA</b>.'
                ],
                resultat: 'Le CRA apparaît dans « CRA en cours de traitement », au statut « À compléter ».',
                voir: ['CRA-03', 'CRA-04'],
                capture: { go: [onglet('cra')], reperes: ['select', 'select >> 1', 'text:▶ Lancer le CRA'] }
            },
            {
                id: 'CRA-02',
                titre: 'Comprendre le circuit de validation',
                profils: ['SA', 'A', 'E', 'R'],
                chemin: 'CRA',
                etapes: [
                    'Le CRA avance de l’expert aux deux viseurs, puis est diffusé par l’administrateur aux destinataires RH.'
                ],
                tableau: [
                    ['Statut', 'Qui agit ensuite'],
                    ['À compléter', 'L’expert complète, signe et soumet.'],
                    ['Soumis', 'Premier viseur : viser ou refuser.'],
                    ['Visé N1', 'Second viseur : viser ou refuser.'],
                    ['Visé N2', 'Administrateur : diffuser.'],
                    ['Diffusé', 'E-mails envoyés ; renvoi possible en cas d’échec.']
                ],
                savoir: [
                    'Un refus exige un commentaire : le CRA revient « À compléter » et l’expert est prévenu par e-mail.',
                    'Après Visé N2 ou Diffusé, plus aucune modification.'
                ],
                voir: ['CRA-03', 'CRA-04', 'CRA-05']
            },
            {
                id: 'CRA-03',
                titre: 'Compléter et signer mon CRA',
                profils: ['E'],
                chemin: 'CRA › mon CRA',
                avant: 'Un CRA lancé à votre nom (statut « À compléter »).',
                etapes: [
                    'Ouvrez l’onglet <b>CRA</b> puis votre CRA du mois.',
                    'Ajoutez vos lignes, ou pour une MAD volante utilisez <b>Collecter depuis la planification</b>.',
                    'Vérifiez, puis <b>signez et soumettez</b>. Sans activité : « Rien à déclarer ».'
                ],
                savoir: [
                    'Un bandeau bleu signale un CRA modifié par un administrateur : vérifiez-le avant de soumettre.'
                ],
                voir: ['CRA-02'],
                capture: { par: 'expert', go: [onglet('cra')], reperes: ['.tab-btn[data-tab=cra]'] }
            },
            {
                id: 'CRA-04',
                titre: 'Viser, corriger et diffuser un CRA',
                profils: ['SA', 'A'],
                chemin: 'CRA › CRA en cours de traitement',
                etapes: [
                    'Ouvrez un CRA de <b>CRA en cours de traitement</b> : visez ou refusez.',
                    'Pour corriger un CRA soumis ou visé N1 : <b>Corriger ce CRA</b> (les validations sont remises à zéro).',
                    'Au statut Visé N2, diffusez depuis le bloc <b>CRA en attente de diffusion</b>.'
                ],
                savoir: [
                    'Vous ne soumettez jamais un CRA à la place de l’expert : utilisez « Renvoyer à l’expert pour vérification ».'
                ],
                voir: ['CRA-02'],
                capture: { go: [onglet('cra')], reperes: ['text:CRA en cours de traitement'] }
            },
            {
                id: 'CRA-05',
                titre: 'Consulter les CRA diffusés (RH)',
                profils: ['R'],
                chemin: 'CRA › CRA signés',
                etapes: [
                    'Ouvrez l’onglet <b>CRA</b>.',
                    'Dépliez <b>CRA signés</b> et ouvrez un CRA pour voir son PDF et le tableau de diffusion.'
                ],
                savoir: ['Le profil RH consulte en lecture seule : pas de renvoi d’e-mail.'],
                voir: ['CRA-02'],
                capture: {
                    par: 'rh',
                    go: [onglet('cra'), ['click', '.cra-section--vert .cra-section__bascule'], ['wait', 1500]],
                    reperes: ['.tab-btn[data-tab=cra]', '.cra-section--vert .cra-section__bascule']
                }
            }
        ]
    },
    {
        id: 'ast',
        code: 'AST',
        partie: 'C',
        titre: 'Astreintes',
        intro: 'Le planning des astreintes en heures ouvrées (HO) et non ouvrées (HNO).',
        fiches: [
            {
                id: 'AST-01',
                titre: 'Gérer les astreintes HO',
                profils: ['SA', 'A', 'E'],
                chemin: 'Astreintes › Gestion des astreintes HO',
                etapes: [
                    'Ouvrez <b>Gestion des astreintes HO</b> ; les flèches changent de mois.',
                    'Cliquez sur une demi-journée : l’expert s’inscrit ou se retire ; l’administrateur choisit les experts.',
                    'La ligne <b>ANS</b> désigne l’astreinte ANS du jour.',
                    'Cliquez sur <b>Enregistrer</b> et confirmez la liste des changements.'
                ],
                savoir: [
                    'Rouge : à pourvoir ; vert clair : un expert ; vert : deux ou plus.',
                    'Un expert ne modifie ni les semaines passées ni les inscriptions des autres.'
                ],
                voir: ['DEM-02'],
                capture: {
                    go: [onglet('astreintesGestion')],
                    reperes: ['text:Gestion des astreintes HO', 'text:AM', 'text:ANS']
                }
            }
        ]
    },
    {
        id: 'aff',
        code: 'AFF',
        partie: 'C',
        titre: 'Aide à l’affectation opérationnelle',
        intro: 'Préparer et suivre les déploiements de SAMU : phases, étapes, ressources, ateliers et formations.',
        fiches: [
            {
                id: 'AFF-01',
                titre: 'Créer un déploiement',
                profils: ['SA', 'A'],
                chemin: 'Applications › Aide à l’affectation › Administration',
                etapes: [
                    'Ouvrez l’onglet <b>Administration</b> de l’application.',
                    'Cliquez sur <b>Nouveau déploiement</b> : SAMU, chef de projet, date de début, phases et étapes avec leur nombre de ressources.',
                    'Modifiez, consultez l’historique ou supprimez avec les icônes de la ligne.'
                ],
                resultat: 'Le déploiement apparaît dans le planning des déploiements.',
                savoir: [
                    'Les champs manquants sont listés en bas de fenêtre et surlignés.',
                    'La suppression d’un déploiement lié à des événements demande toujours confirmation.'
                ],
                voir: ['AFF-02', 'AFF-04'],
                capture: {
                    go: aff('Admin'),
                    reperes: ['#affectationTabAdmin', 'text:Nouveau déploiement', 'text:SAMU 31']
                }
            },
            {
                id: 'AFF-02',
                titre: 'Lire le planning des déploiements',
                profils: ['SA', 'A'],
                chemin: 'Aide à l’affectation › Planning des déploiements',
                etapes: [
                    'La <b>légende</b> explique les couleurs ; un clic masque ou affiche une rubrique.',
                    'Triez par <b>SAMU</b>, chef de projet ou mise en service.',
                    'Changez l’échelle : <b>Jour</b> ou <b>Semaine</b> ; <b>Aujourd’hui</b> recentre.',
                    'Limitez la <b>Période affichée</b> si besoin.'
                ],
                savoir: [
                    'Survolez une barre : dates, ressources affectées et prévues.',
                    'Le bouton (−) d’une ligne la retire de l’affichage sans rien supprimer.'
                ],
                voir: ['AFF-03', 'AFF-04', 'AFF-05'],
                capture: { go: aff(), reperes: ['text:Légende', 'text:SAMU ▲', 'text:Jour', 'text:Période affichée'] }
            },
            {
                id: 'AFF-03',
                titre: 'Affecter des ressources à une étape',
                profils: ['SA', 'A'],
                chemin: 'Planning des déploiements › barre d’une étape',
                etapes: [
                    'Cliquez sur la <b>barre</b> d’une étape (visite métier, VFT, formation…).',
                    'Cliquez sur la case d’un expert pour chaque <b>journée</b> : un clic = en attente de confirmation, deux clics = confirmé, trois = libre.',
                    'Cliquez sur <b>Enregistrer</b> ; <b>Synchroniser</b> reporte les affectations vers la planification et l’événement.'
                ],
                resultat:
                    'Le compteur de l’étape est à jour ; les journées confirmées sont portées au planning des experts.',
                savoir: [
                    'Une journée « en attente » ne change pas la planification et n’est pas comptée.',
                    'Un expert déjà affecté à un autre SAMU sur la période est bloqué : désaffectez-le d’abord.',
                    'Les pastilles sous chaque nom indiquent la disponibilité lue dans la planification.'
                ],
                voir: ['AFF-02', 'PLA-01', 'ACC-02'],
                capture: { go: [...aff(), ['click', '#affPlan [title^="Visite métier : 11/01/2027"]']], reperes: [] }
            },
            {
                id: 'AFF-04',
                titre: 'Récupérer les dates depuis Asana',
                profils: ['SA', 'A'],
                chemin: 'Aide à l’affectation › Administration',
                avant: 'Connexion Asana configurée (application principale › Administration › Gestion des API), ou un export CSV du projet.',
                etapes: [
                    '<b>Importer depuis Asana</b> : choisissez le fichier CSV du projet.',
                    'Ou <b>Tout rafraîchir depuis Asana</b> avec la connexion directe.',
                    'Contrôlez l’<b>aperçu</b> et cochez les lignes à appliquer.'
                ],
                savoir: [
                    'Une valeur modifiée dans l’application et dans Asana n’est jamais écrasée : la fenêtre des conflits vous laisse choisir.',
                    'Chef de projet, périodes de gel et nombre de ressources sont conservés.'
                ],
                voir: ['AFF-01'],
                capture: {
                    go: aff('Admin'),
                    reperes: ['text:Importer depuis Asana', 'text:Tout rafraîchir depuis Asana']
                }
            },
            {
                id: 'AFF-05',
                titre: 'Afficher, imprimer et exporter la Roadmap',
                profils: ['SA', 'A'],
                chemin: 'Planning des déploiements › Roadmap / Imprimer / Exporter',
                etapes: [
                    'Cliquez sur <b>Roadmap</b> pour la synthèse des jalons.',
                    'Ou <b>Imprimer / Exporter</b> pour le planning : période, échelle, format, contenu.',
                    'Exportez en <b>PDF</b> ou en <b>PowerPoint</b>.'
                ],
                savoir: ['L’aperçu correspond à ce qui sera imprimé ou exporté.'],
                voir: ['AFF-06', 'AFF-09'],
                capture: { go: aff(), reperes: ['text:Roadmap', 'text:Imprimer'] }
            },
            {
                id: 'AFF-09',
                titre: 'Ajouter du texte sur la Roadmap ou le planning exporté',
                profils: ['SA', 'A'],
                chemin: 'Planning des déploiements › Roadmap / Imprimer / Exporter › Ajouter du texte',
                etapes: [
                    'Ouvrez la fenêtre puis cliquez sur <b>Ajouter du texte</b>.',
                    'Saisissez le texte et choisissez la page (ou toutes), la police, la taille, les couleurs, le fond, le style et la largeur.',
                    'Faites glisser le texte sur la page pour le placer.',
                    'Exportez en PDF ou PowerPoint, ou sauvegardez la Roadmap.'
                ],
                savoir: [
                    'Avec le modèle PowerPoint, chaque texte est une zone de texte modifiable dans PowerPoint.',
                    'Les textes sont conservés tant que la fenêtre reste ouverte.'
                ],
                voir: ['AFF-05', 'AFF-06'],
                capture: {
                    go: [
                        ...aff(),
                        ['click', 'text:Roadmap'],
                        ['wait', 2000],
                        ['click', 'text:Ajouter du texte'],
                        ['wait', 1000]
                    ],
                    reperes: ['text:Ajouter du texte', '#affPanneauTextes', '#affPrintPreview [data-texte]']
                }
            },
            {
                id: 'AFF-06',
                titre: 'Sauvegarder la Roadmap',
                profils: ['SA', 'A'],
                chemin: 'Planning des déploiements › Roadmap',
                avant: 'La sauvegarde se fait uniquement depuis l’application Aide à l’affectation, pas depuis la tuile de l’Accueil.',
                etapes: [
                    'Ouvrez la fenêtre <b>Roadmap</b> et réglez l’aperçu.',
                    'Cliquez sur <b>Sauvegarde de la roadmap</b> et patientez.',
                    'Retrouvez les fichiers dans <b>Administration › Historique des Roadmap</b> (PDF, PowerPoint, suppression).'
                ],
                resultat: '« Roadmap sauvegardée : nom du fichier (PDF et PowerPoint). »',
                savoir: ['La poubelle de l’historique supprime définitivement la ligne et les deux fichiers.'],
                voir: ['AFF-05'],
                capture: {
                    go: [...aff(), ['click', 'text:Roadmap'], ['wait', 2000]],
                    reperes: ['text:Sauvegarde de la roadmap']
                }
            },
            {
                id: 'AFF-07',
                titre: 'Planifier les ateliers métier',
                profils: ['SA', 'A'],
                chemin: 'Aide à l’affectation › Planification des ateliers métier',
                etapes: [
                    'Ouvrez l’onglet des <b>ateliers métier</b>.',
                    '<b>Simulation</b> : SAMU, date de mise en production, nombre d’ateliers et zone de vacances.',
                    'Enregistrez le rétroplanning puis diffusez le calendrier par e-mail.'
                ],
                savoir: [
                    'Une date tombant un week-end ou en vacances est reculée au dernier jour ouvré.',
                    'Les jours fériés ne sont pas pris en compte.',
                    'Seuls les administrateurs enregistrent et diffusent.'
                ],
                voir: ['AFF-08'],
                capture: { go: [...aff('Ateliers'), ['scroll', 'text:Rétroplanning']], reperes: [] }
            },
            {
                id: 'AFF-08',
                titre: 'Planifier les formations présentielles',
                profils: ['SA', 'A'],
                chemin: 'Aide à l’affectation › Planification des formations présentielles',
                etapes: [
                    'Ouvrez l’onglet des <b>formations présentielles</b>.',
                    'Indiquez SAMU, première semaine, effectifs, salles et experts métier.',
                    'Comparez les trois plannings puis cliquez sur <b>Retenir ce planning</b>.'
                ],
                savoir: ['Une séquence se déplace par glisser-déposer ; un clic ouvre son contenu.'],
                voir: ['AFF-07'],
                capture: { go: aff('Formations'), reperes: ['#affectationTabFormations'] }
            }
        ]
    },
    {
        id: 'rida',
        code: 'RIDA',
        partie: 'C',
        titre: 'RIDA',
        intro: 'Relevé d’Informations, Décisions, Actions : un RIDA par projet de déploiement ou sujet transverse.',
        fiches: [
            {
                id: 'RIDA-01',
                titre: 'Créer et ouvrir un RIDA',
                profils: ['SA', 'A'],
                chemin: 'Applications › RIDA › Liste des RIDA',
                avant: 'L’accès à l’application RIDA doit être attribué à votre compte.',
                etapes: [
                    'Saisissez le <b>nom</b> du nouveau RIDA et son type.',
                    'Cliquez sur <b>Créer</b>.',
                    'Cliquez sur son nom dans la liste pour l’ouvrir.'
                ],
                savoir: [
                    'Seul l’administrateur crée et supprime un RIDA ; la suppression est définitive.',
                    'L’icône œil masque un RIDA de votre liste sans rien supprimer.'
                ],
                voir: ['RIDA-02'],
                capture: {
                    go: [rida],
                    reperes: ['input[placeholder^="Nouveau RIDA"]', 'text:Créer', 'text:Vue consolidée']
                }
            },
            {
                id: 'RIDA-02',
                titre: 'Suivre et mettre à jour les lignes',
                profils: ['SA', 'A', 'E', 'U'],
                chemin: 'RIDA › un RIDA',
                avant: 'Accès à l’application RIDA.',
                etapes: [
                    'Modifiez directement les <b>cellules</b> : l’enregistrement est automatique.',
                    'Utilisez la recherche, les filtres, le tri (Maj + clic pour plusieurs colonnes) et les <b>Vues</b>.',
                    'L’icône bulle ouvre le détail : description, commentaires, historique.'
                ],
                savoir: [
                    'Les 5 dernières modifications d’une ligne peuvent être annulées.',
                    'Les notes internes ANS ne sont jamais exportées sauf case explicite.'
                ],
                voir: ['RIDA-03'],
                capture: { go: [rida, ['click', 'text:Ouvrir']], reperes: [] }
            },
            {
                id: 'RIDA-03',
                titre: 'Exporter, envoyer par mail et mettre à jour Asana',
                profils: ['SA', 'A', 'E', 'U'],
                chemin: 'RIDA › Liste des RIDA',
                etapes: [
                    '<b>Excel</b> : un onglet par RIDA, depuis la liste ou le tableau.',
                    '<b>Mail</b> : modèle modifiable, destinataires et aperçu.',
                    '<b>Mettre à jour ASANA</b> : lancez l’aperçu, puis envoyez.'
                ],
                savoir: [
                    'La synchronisation va de l’application vers Asana, jamais l’inverse.',
                    'Aucun courriel n’est envoyé automatiquement.'
                ],
                voir: ['RIDA-02'],
                capture: { go: [rida], reperes: ['text:Exporter les RIDA affichés'] }
            },
            {
                id: 'RIDA-04',
                titre: 'Relancer un porteur',
                profils: ['SA', 'A', 'E', 'U'],
                chemin: 'RIDA › Par porteur',
                etapes: [
                    'Ouvrez l’onglet <b>Par porteur</b> : actions ouvertes et mentions non traitées.',
                    '<b>Relancer</b> prépare un mail unique avec les actions du porteur.'
                ],
                voir: ['RIDA-03'],
                capture: { go: [rida, ['click', 'text:Par porteur']], reperes: ['text:Par porteur'] }
            }
        ]
    },
    {
        id: 'adm',
        code: 'ADM',
        partie: 'C',
        titre: 'Administration',
        intro: 'Comptes, localisations et réglages de la plateforme.',
        fiches: [
            {
                id: 'ADM-01',
                titre: 'Gérer les comptes et les accès',
                profils: ['SA', 'A'],
                chemin: 'Administration',
                etapes: [
                    '<b>Gestion des utilisateurs</b> : créer, modifier, désactiver ; attribuer les profils et droits.',
                    '<b>Configuration des accès aux applications</b> : un compte à la fois.',
                    '<b>Configuration de l’accès aux onglets</b> : cocher par profil puis enregistrer.'
                ],
                savoir: ['Les changements d’onglets s’appliquent à la prochaine connexion ou au changement de profil.'],
                voir: ['ADM-02', 'ANX-01'],
                capture: {
                    go: [onglet('admin'), ['scroll', 'text:Gestion des utilisateurs']],
                    reperes: [
                        'text:Gestion des utilisateurs',
                        'text:Configuration des accès aux applications',
                        "text:Configuration de l'accès aux onglets"
                    ]
                }
            },
            {
                id: 'ADM-02',
                titre: 'Régler la sécurité, la messagerie et les référentiels',
                profils: ['SA'],
                chemin: 'Administration',
                etapes: [
                    '<b>Configuration Email (SMTP)</b> : serveur d’envoi.',
                    '<b>Authentification à deux facteurs</b> : profils concernés et fréquence.',
                    '<b>Localisation</b> : SAMU et établissements avec coordonnées.',
                    '<b>Automatisations et rappels</b> : envois planifiés.'
                ],
                savoir: [
                    'Port 465 : SSL ; port 587 ou autre : STARTTLS.',
                    'La restauration d’un dump remplace toutes les données.'
                ],
                voir: ['ADM-01'],
                capture: {
                    go: [onglet('admin')],
                    reperes: [
                        'text:Configuration Email',
                        'text:Authentification à deux facteurs',
                        'text:Localisation',
                        'text:Automatisations et rappels'
                    ]
                }
            }
        ]
    }
];

// Partie B : « Commencer ici » par profil (renvois vers les fiches)
export const PARCOURS = [
    {
        id: 'PRO-01',
        profil: 'E',
        voit: 'Événements, Planification, TripAdVisor, CRA, Astreintes',
        cles: ['PLA-01', 'EVT-01', 'CRA-03', 'AST-01', 'TRIP-01']
    },
    {
        id: 'PRO-02',
        profil: 'U',
        voit: 'Événements, Planification, TripAdVisor, Astreintes',
        cles: ['PLA-01', 'PLA-04', 'EVT-01', 'ACC-03', 'TRIP-01']
    },
    {
        id: 'PRO-03',
        profil: 'R',
        voit: 'Ressources, TripAdVisor, CRA, Astreintes',
        cles: ['CRA-05', 'CRA-02', 'TRIP-01']
    },
    {
        id: 'PRO-04',
        profil: 'A',
        voit: 'Tous les onglets et, selon attribution, les applications',
        cles: ['RES-01', 'AFF-01', 'AFF-03', 'CRA-04', 'RIDA-01']
    },
    {
        id: 'PRO-05',
        profil: 'SA',
        voit: 'Ceux de l’administrateur, plus les réglages sensibles',
        cles: ['ADM-01', 'ADM-02', 'AFF-06']
    }
];

export const GLOSSAIRE = [
    ['AM / PM', 'Matin / après-midi.'],
    ['CRA', 'Compte rendu d’activité mensuel.'],
    ['HO / HNO', 'Heures ouvrées / heures non ouvrées.'],
    ['MAD', 'Mise à disposition d’un expert ; « volante » : nombre de jours maximum au lieu d’un taux.'],
    ['MES', 'Mise en service.'],
    ['MEP', 'Mise en production.'],
    ['RIDA', 'Relevé d’Informations, Décisions, Actions.'],
    ['SAMU-SAS', 'SAMU et Service d’accès aux soins.'],
    ['VFT', 'Étape « VFT sur site » d’un déploiement.']
];
