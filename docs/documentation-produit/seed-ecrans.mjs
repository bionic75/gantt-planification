// Données FICTIVES des écrans qui resteraient vides : lieux, CRA, RIDA, astreintes, affectations, événements,
// ateliers et formations. Lancé par seed-demo.mjs sur une instance vierge locale.
import net from 'node:net';
import { client, COMPTES, MDP } from './seed-demo.mjs';

// Faux serveur SMTP local : les courriels de l'instance de démonstration sont acceptés puis jetés
function puits() {
    const serveur = net.createServer(s => {
        let tampon = '',
            donnees = false;
        s.write('220 demo\r\n');
        s.on('error', () => {});
        s.on('data', d => {
            tampon += d;
            let i;
            while ((i = tampon.indexOf('\r\n')) >= 0) {
                const l = tampon.slice(0, i);
                tampon = tampon.slice(i + 2);
                if (donnees) {
                    if (l === '.') {
                        donnees = false;
                        s.write('250 OK\r\n');
                    }
                } else if (/^DATA/i.test(l)) {
                    donnees = true;
                    s.write('354 go\r\n');
                } else if (/^EHLO/i.test(l)) s.write('250-demo\r\n250 AUTH PLAIN LOGIN\r\n');
                else if (/^AUTH/i.test(l)) s.write('235 OK\r\n');
                else if (/^QUIT/i.test(l)) s.end('221 bye\r\n');
                else s.write('250 OK\r\n');
            }
        });
    });
    return new Promise(ok => serveur.listen(2599, '127.0.0.1', () => ok(serveur)));
}

async function session(qui) {
    const api = client();
    await api('POST', '/api/login', { username: COMPTES[qui], password: MDP });
    return api;
}

export async function completer() {
    const smtp = await puits();
    const admin = await session('admin');
    const expert = await session('expert');
    const locs = (await admin('GET', '/api/locations')).data.locations;
    const loc = c => locs.find(l => l.libelle_court === c);
    const res = (await admin('GET', '/api/resources')).data;
    const r = nom => res.find(x => x.nom === nom);

    // ---------- Bonnes adresses ----------
    for (const [c, category, name, address, dlat, dlng, rating, comment] of [
        [
            'SAMU 75',
            'restaurant',
            'Le Bistrot Fictif',
            '12 rue de la Démo, Paris',
            0.002,
            0.003,
            4,
            'Service rapide le midi.'
        ],
        [
            'SAMU 75',
            'hebergement',
            'Hôtel des Exemples',
            '3 avenue du Test, Paris',
            -0.003,
            0.002,
            5,
            'Calme, à pied du SAMU.'
        ],
        [
            'SAMU 59',
            'hebergement',
            'Résidence Témoin',
            '8 place du Modèle, Lille',
            0.003,
            -0.002,
            4,
            'Petit déjeuner tôt.'
        ],
        ['SAMU 69', 'bar', 'Le Comptoir Imaginaire', '21 quai de l’Essai, Lyon', 0.002, 0.002, 3, 'Terrasse agréable.'],
        [
            'SAMU 13',
            'restaurant',
            'La Table d’Essai',
            '5 boulevard Fictif, Marseille',
            -0.002,
            -0.003,
            5,
            'Produits frais.'
        ]
    ])
        await admin('POST', '/api/poi', {
            location_id: loc(c).id,
            category,
            name,
            address,
            comment,
            rating,
            latitude: loc(c).latitude + dlat,
            longitude: loc(c).longitude + dlng
        });

    // ---------- CRA de l'expert : octobre soumis, novembre diffusé, décembre à compléter ----------
    await admin('POST', '/api/email-config', {
        host: '127.0.0.1',
        port: 2599,
        secure: false,
        user: 'robot@demo.invalid',
        password: 'demo'
    });
    const martin = r('MARTIN');
    const users = (await admin('GET', '/api/users')).data;
    const u = (Array.isArray(users) ? users : users.users).find(x => x.username === COMPTES.expert);
    await admin('POST', '/api/cra/rh-recipients', { recipients: { [martin.id]: ['rh@demo.invalid'] } });
    const lignes = m => [
        {
            type: 'activite_courante',
            date_debut: `2026-${m}-04`,
            date_fin: `2026-${m}-04`,
            heure_debut: '09:00',
            heure_fin: '18:00',
            samu: 'SAMU 75',
            objet: 'Accompagnement du déploiement'
        },
        {
            type: 'astreinte',
            date_debut: `2026-${m}-09`,
            date_fin: `2026-${m}-10`,
            heure_debut: '18:00',
            heure_fin: '08:00',
            objet: 'Astreinte de nuit'
        },
        {
            type: 'hno',
            date_debut: `2026-${m}-17`,
            date_fin: `2026-${m}-17`,
            heure_debut: '19:00',
            heure_fin: '21:00',
            samu: 'SAMU 59',
            objet: 'Intervention après mise en service'
        }
    ];
    for (const mois of [10, 11, 12]) {
        await admin('POST', '/api/cra/launch', { user_id: u.id, mois, annee: 2026 });
        const cra = (await admin('GET', `/api/cra/find-or-create?user_id=${u.id}&mois=${mois}&annee=2026`)).data;
        const id = cra.id ?? cra.cra?.id;
        await expert('POST', `/api/cra/${id}/astreintes`, { lignes: lignes(mois) });
        if (mois === 12) continue;
        await expert('POST', `/api/cra/${id}/submit`, {});
        if (mois === 10) continue;
        await admin('POST', `/api/cra/${id}/visa/n1`, {});
        await admin('POST', `/api/cra/${id}/visa/n2`, {});
        const { pdfFilename } = (await admin('POST', `/api/cra/${id}/prepare-pdf`, {})).data;
        await admin('POST', `/api/cra/${id}/diffuser`, {
            pdfFilename,
            recipients: { rh_es: [{ name: 'RH Démo', email: 'rh@demo.invalid' }] }
        });
    }

    // ---------- Astreintes HO et HNO ----------
    for (const nom of ['MARTIN', 'BERNARD', 'DUBOIS', 'PETIT'])
        await admin('POST', `/api/resources/${r(nom).id}/astreinte`, { hasAccess: true, type: 'ho' });
    const changes = [];
    const noms = ['MARTIN', 'BERNARD', 'DUBOIS', 'PETIT'];
    let n = 0;
    for (
        let d = new Date('2026-12-01T12:00:00Z');
        d <= new Date('2026-12-31T12:00:00Z');
        d.setUTCDate(d.getUTCDate() + 1)
    ) {
        if ([0, 6].includes(d.getUTCDay())) continue;
        const date = d.toISOString().slice(0, 10);
        for (const period of ['AM', 'PM']) {
            if (n % 5 !== 3) changes.push({ date, period, resource_id: r(noms[n % 4]).id, action: 'add' });
            if (n % 7 === 0) changes.push({ date, period, resource_id: r(noms[(n + 1) % 4]).id, action: 'add' });
            n++;
        }
    }
    await admin('POST', '/api/astreintes-ho/save', { changes });

    // ---------- Affectations et événements des déploiements ----------
    // L'intervenant est d'abord déclaré disponible sur les journées de visite
    const dispo = {};
    for (const jour of ['2027-01-11', '2027-01-12', '2027-02-08', '2027-02-09', '2027-02-10'])
        for (const p of ['AM', 'PM']) {
            dispo[`${r('ROBERT').id}_available_${jour}_${p}`] = '2';
            dispo[`${r('ROBERT').id}_activity_${jour}_${p}`] = '2';
        }
    await admin('POST', '/api/schedule', dispo);
    const projets = (await admin('GET', '/api/affectation/projects')).data.projects;
    for (const p of projets) {
        const [periode] = p.periods?.visite_metier || [];
        if (!periode) continue;
        if (p.samu_name !== 'SAMU 31')
            await admin('PUT', `/api/affectation/projects/${p.id}/assignments/visite_metier`, {
                resource_ids: [r('ROBERT').id]
            });
        await admin('POST', `/api/affectation/projects/${p.id}/event-create`, {
            key: 'visite_metier',
            start: periode.start,
            end: periode.end
        });
    }

    // ---------- Ateliers métier et formations ----------
    await admin('PUT', '/api/affectation/ateliers', { samu_name: 'SAMU 59', mep: '2027-05-20', nb: 4, zone: 'B' });
    await admin('PUT', '/api/affectation/formations', {
        samu_name: 'SAMU 59',
        variante: 'court',
        parametres: {
            lundi: '2027-03-01',
            effectifs: { arm: 40, mru: 12, mrl: 8, osnp: 10, divers: 0 },
            dureeAmu: 180,
            dureeAutres: 90,
            ratio: 6,
            relaisAmu: null,
            relaisAutres: null,
            salles: [{ nom: 'Salle Régulation', positions: 12 }],
            experts: ['Camille MARTIN']
        }
    });
    await admin('POST', '/api/affectation/formations/versions', { samu_name: 'SAMU 59' });

    // ---------- Lignes du RIDA ----------
    const liste = (await admin('GET', '/api/rida')).data;
    const rida = (Array.isArray(liste) ? liste : liste.ridas || liste.rida)[0];
    for (const [type, statut, description, porteur, date_cible] of [
        ['Action', 'En cours', 'Transmettre la liste des utilisateurs à former', 'ES', '2027-01-15'],
        ['Décision', 'Clos', 'Visite métier confirmée les 11 et 12 janvier', 'ANS', '2026-12-18'],
        ['Information', 'En cours', 'Accès au réseau de test ouvert', 'ANS', ''],
        ['Action', 'En cours', 'Planifier le test des prérequis', 'ANS', '2026-12-15'],
        ['Action', 'En cours', 'Désigner le référent régulation', 'ES', '2027-02-05']
    ])
        await admin('POST', `/api/rida/${rida.id}/lignes`, {
            type,
            statut,
            description,
            porteur,
            date_cible,
            date_ouverture: '2026-12-01'
        });

    smtp.close();
    console.log('Écrans complétés');
}
