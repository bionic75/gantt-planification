// Types de déploiement d'un SAMU (mêmes codes que le serveur) : libellé et texte court de la vignette
export const TYPES_DEPLOIEMENT = [
    { code: 'MIGRATION_V1_V3', libelle: 'Migration V1 → V3', court: 'V1 → V3' },
    { code: 'MIGRATION_V2_V3', libelle: 'Migration V2 → V3', court: 'V2 → V3' },
    { code: 'DEPLOIEMENT_V2', libelle: 'Déploiement V2', court: 'V2' },
    { code: 'DEPLOIEMENT_V3', libelle: 'Déploiement V3', court: 'V3' }
] as const;

export const typeDeploiement = (code: string | null | undefined) => TYPES_DEPLOIEMENT.find(t => t.code === code);
