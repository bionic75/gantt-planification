-- CreateTable
CREATE TABLE "rida_ligne_historique" (
    "id" SERIAL NOT NULL,
    "ligne_id" INTEGER NOT NULL,
    "rida_id" INTEGER NOT NULL,
    "date" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),
    "auteur_id" INTEGER,
    "auteur_nom" TEXT NOT NULL DEFAULT '',
    "action" TEXT NOT NULL,
    "changements" TEXT NOT NULL DEFAULT '[]',
    "detail" TEXT NOT NULL DEFAULT '',
    "annule_par" INTEGER,

    CONSTRAINT "rida_ligne_historique_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_rida_ligne_histo_ligne" ON "rida_ligne_historique"("ligne_id", "id");

