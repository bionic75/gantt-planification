-- CreateTable
CREATE TABLE "rida_regle_format" (
    "id" SERIAL NOT NULL,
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
    "actif" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "rida_regle_format_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rida_vue" (
    "id" SERIAL NOT NULL,
    "nom" TEXT NOT NULL,
    "rida_id" INTEGER,
    "config" TEXT NOT NULL,
    "partagee" INTEGER NOT NULL DEFAULT 0,
    "auteur_id" INTEGER,
    "created_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),

    CONSTRAINT "rida_vue_pkey" PRIMARY KEY ("id")
);

