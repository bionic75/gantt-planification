-- CreateTable
CREATE TABLE "rida" (
    "id" SERIAL NOT NULL,
    "nom" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'samu',
    "projet_id" INTEGER,
    "chef_projet_id" INTEGER,
    "statut" TEXT NOT NULL DEFAULT 'actif',
    "asana_project_gid" TEXT,
    "asana_project_url" TEXT,
    "prochain_numero" INTEGER NOT NULL DEFAULT 1,
    "created_by" INTEGER,
    "created_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),
    "updated_by" INTEGER,
    "updated_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),

    CONSTRAINT "rida_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rida_ligne" (
    "id" SERIAL NOT NULL,
    "rida_id" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "diffusable" INTEGER NOT NULL DEFAULT 0,
    "origine" TEXT NOT NULL DEFAULT '',
    "origine_detail" TEXT NOT NULL DEFAULT '',
    "type" TEXT NOT NULL DEFAULT 'Action',
    "thematique" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "date_ouverture" TEXT,
    "date_cible" TEXT,
    "date_cloture" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'En cours',
    "priorite" TEXT NOT NULL DEFAULT '',
    "porteur" TEXT NOT NULL DEFAULT '',
    "notes_internes_ans" TEXT NOT NULL DEFAULT '',
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "asana_gid" TEXT,
    "asana_synced_at" TEXT,
    "created_by" INTEGER,
    "created_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),
    "updated_by" INTEGER,
    "updated_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),

    CONSTRAINT "rida_ligne_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rida_referentiel" (
    "id" SERIAL NOT NULL,
    "nature" TEXT NOT NULL,
    "valeur" TEXT NOT NULL,
    "couleur" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "rida_referentiel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rida_nom_key" ON "rida"("nom");

-- CreateIndex
CREATE INDEX "idx_rida_ligne_statut" ON "rida_ligne"("rida_id", "statut");

-- CreateIndex
CREATE INDEX "idx_rida_ligne_cible" ON "rida_ligne"("rida_id", "date_cible");

-- CreateIndex
CREATE UNIQUE INDEX "uq_rida_ligne_numero" ON "rida_ligne"("rida_id", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "uq_rida_referentiel" ON "rida_referentiel"("nature", "valeur");

