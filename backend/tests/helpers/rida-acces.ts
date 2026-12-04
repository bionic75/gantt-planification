// Accès à l'application RIDA : attribué par compte (Administration › Configuration des accès aux applications)
import { ADMIN } from './server.ts';
import type { Client } from './client.ts';

/** Identifiant du compte administrateur de test */
export async function idAdmin(admin: Client) {
    const r = await admin.get('/api/users');
    return (r.data as Array<{ id: number; username: string }>).find(u => u.username === ADMIN.username)!.id;
}

/** Accorde (ou retire) l'accès RIDA à l'administrateur et aux comptes donnés */
export async function accesRida(admin: Client, actif = true, ...autres: number[]) {
    for (const id of [await idAdmin(admin), ...autres]) {
        if (actif) await admin.post('/api/app-access/rida/users', { userId: id });
        else await admin.delete(`/api/app-access/rida/users/${id}`);
    }
}
