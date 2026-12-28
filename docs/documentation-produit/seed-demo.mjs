// Jeu de données FICTIF de l'instance de démonstration qui sert aux captures du guide.
// Instance vierge sur localhost uniquement. Usage : node seed-demo.mjs
export const BASE = process.env.DEMO_URL || 'http://localhost:3100';
export const COMPTES = { admin: 'admin.demo', expert: 'expert.demo', user: 'utilisateur.demo', rh: 'rh.demo' };
export const MDP = 'Demo-Guide-2026!'; // valeur de test, instance locale jetable

if (!['localhost', '127.0.0.1'].includes(new URL(BASE).hostname)) throw new Error('localhost uniquement');

export function client() {
    let cookie = '';
    return async (method, url, body) => {
        const r = await fetch(BASE + url, {
            method,
            headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
            body: body && JSON.stringify(body)
        });
        cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
        const t = await r.text();
        let data;
        try {
            data = JSON.parse(t);
        } catch {
            data = t;
        }
        if (r.status >= 400) console.log(`  ! ${method} ${url} → ${r.status} ${t.slice(0, 250)}`);
        return { status: r.status, data };
    };
}

async function connecter(login, password, nouveau) {
    const api = client();
    const { status, data } = await api('POST', '/api/login', { username: login, password });
    if (status >= 400) return null;
    if (data.profileRequired) await api('POST', '/api/login', { username: login, password, profile: data.profiles[0] });
    if (data.user?.mustChangePassword) await api('POST', '/api/profile/change-password', { newPassword: nouveau });
    return api;
}

async function main() {
    const admin = (await connecter('admin', 'admin', MDP)) || (await connecter('admin', MDP, MDP));

    const samus = [
        ['SAMU DE PARIS', 'SAMU 75', 48.8402, 2.3655],
        ['SAMU DU NORD', 'SAMU 59', 50.6106, 3.0347],
        ['SAMU DU RHONE', 'SAMU 69', 45.7442, 4.8791],
        ['SAMU DE HAUTE-GARONNE', 'SAMU 31', 43.6111, 1.4006],
        ['SAMU DES BOUCHES-DU-RHONE', 'SAMU 13', 43.2965, 5.3698]
    ];
    for (const [libelle_long, libelle_court, latitude, longitude] of samus)
        await admin('POST', '/api/locations', {
            libelle_long,
            libelle_court,
            adresse: libelle_long,
            latitude,
            longitude
        });
    const locs = (await admin('GET', '/api/locations')).data.locations;
    const loc = c => locs.find(l => l.libelle_court === c);

    const personnes = [
        ['MARTIN', 'Camille', 'CMA', 'SAMU 75'],
        ['BERNARD', 'Alex', 'ABE', 'SAMU 59'],
        ['DUBOIS', 'Sacha', 'SDU', 'SAMU 69'],
        ['PETIT', 'Lou', 'LPE', 'SAMU 31'],
        ['ROBERT', 'Noa', 'NRO', 'SAMU 13'],
        ['MOREAU', 'Charlie', 'CMO', 'SAMU 75']
    ];
    for (const [nom, prenom, trigramme, samu] of personnes)
        await admin('POST', '/api/resources', { nom, prenom, trigramme, samu, taux: 50, date_debut: '2025-01-01' });
    const res = (await admin('GET', '/api/resources')).data;
    for (const r of res.slice(0, 4)) await admin('POST', `/api/resources/${r.id}/astreinte`, { hasAccess: true });

    const comptes = {
        admin: { is_admin: 1, is_super_admin: 1, nom: 'Démo', prenom: 'Admin' },
        expert: { is_expert: 1, resource_id: res.find(r => r.nom === 'MARTIN')?.id, nom: 'MARTIN', prenom: 'Camille' },
        user: { is_user: 1, nom: 'Démo', prenom: 'Utilisateur' },
        rh: { is_rh: 1, nom: 'Démo', prenom: 'RH' }
    };
    for (const [k, champs] of Object.entries(comptes)) {
        await admin('POST', '/api/users', {
            username: COMPTES[k],
            password: 'Initial-Demo-2026!',
            email: `${k}@demo.invalid`,
            ...champs
        });
        await connecter(COMPTES[k], 'Initial-Demo-2026!', MDP);
    }
    const users = (await admin('GET', '/api/users')).data;
    const moi = (Array.isArray(users) ? users : users.users).find(u => u.username === COMPTES.admin);
    for (const app of ['affectation', 'analyse', 'deplacements', 'rida'])
        await admin('POST', `/api/app-access/${app}/users`, { userId: moi.id, user_id: moi.id });

    // Planification : décembre 2026 à février 2027
    const cellules = {};
    res.forEach((r, i) => {
        for (let d = new Date('2026-12-01T12:00:00Z'); d < new Date('2027-03-01'); d.setUTCDate(d.getUTCDate() + 1)) {
            if ([0, 6].includes(d.getUTCDay())) continue;
            const date = d.toISOString().slice(0, 10);
            const n = (d.getUTCDate() + i * 3) % 7;
            for (const p of ['AM', 'PM']) {
                cellules[`${r.id}_available_${date}_${p}`] = n < 4 ? '2' : '0';
                if (n < 2) cellules[`${r.id}_activity_${date}_${p}`] = String(n + 1);
                if (n < 2) cellules[`${r.id}_localisation_${date}_${p}`] = r.samu;
            }
        }
    });
    await admin('POST', '/api/schedule', cellules);

    const evts = [
        ['2027-01-11', '2027-01-12', 'Visite métier — SAMU 59'],
        ['2027-01-20', '2027-01-20', 'Atelier régulation — SAMU 69'],
        ['2027-02-02', '2027-02-04', 'Formation présentielle — SAMU 31'],
        ['2027-02-16', '2027-02-16', 'Comité de suivi — SAMU 13'],
        ['2026-12-29', '2026-12-29', 'Point d’équipe — SAMU 75']
    ];
    for (const [startDate, endDate, label] of evts)
        await admin('POST', '/api/custom-events', { startDate, endDate, label });

    for (const [c, visite, mes, needed] of [
        ['SAMU 59', ['2027-01-11', '2027-01-12'], '2027-04-05', 2],
        ['SAMU 69', ['2027-02-08', '2027-02-10'], '2027-05-10', 3],
        ['SAMU 31', ['2027-03-01', '2027-03-03'], '2027-06-07', 2]
    ])
        await admin('POST', '/api/affectation/projects', {
            samu_name: c,
            location_id: loc(c).id,
            date_debut: '2027-01-04',
            date_mise_en_service: mes,
            periods: { visite_metier: [{ start: visite[0], end: visite[1], needed }] }
        });
    const demo = await connecter(COMPTES.admin, MDP, MDP);
    await demo('POST', '/api/rida', { nom: 'SAMU 59 — démonstration', name: 'SAMU 59 — démonstration', type: 'samu' });
    await (await import('./seed-ecrans.mjs')).completer();
    console.log('Jeu de démonstration prêt');
}

if (process.argv[1]?.endsWith('seed-demo.mjs')) main().then(() => process.exit(0));
