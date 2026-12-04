-- CreateTable
CREATE TABLE "rida_regle_format" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "rida_id" INTEGER,
    "nom" TEXT NOT NULL DEFAULT '',
    "champ" TEXT NOT NULL,
    "operateur" TEXT NOT NULL DEFAULT 'egal',
    "valeur" TEXT NOT NULL DEFAULT '',
    "cible" TEXT NOT NULL DEFAULT 'ligne',
    "couleur_texte" TEXT,
    "couleur_fond" TEXT,
    "barre" INTEGER NOT NULL DEFAULT 0,
    "gras" INTEGER NOT NULL DEFAULT 0,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" INTEGER NOT NULL DEFAULT 1
);

-- CreateTable
CREATE TABLE "rida_vue" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "nom" TEXT NOT NULL,
    "rida_id" INTEGER,
    "config" TEXT NOT NULL,
    "partagee" INTEGER NOT NULL DEFAULT 0,
    "auteur_id" INTEGER,
    "created_at" TEXT DEFAULT CURRENT_TIMESTAMP
);

