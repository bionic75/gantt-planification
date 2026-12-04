-- CreateTable
CREATE TABLE "rida_ligne_historique" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "ligne_id" INTEGER NOT NULL,
    "rida_id" INTEGER NOT NULL,
    "date" TEXT DEFAULT CURRENT_TIMESTAMP,
    "auteur_id" INTEGER,
    "auteur_nom" TEXT NOT NULL DEFAULT '',
    "action" TEXT NOT NULL,
    "changements" TEXT NOT NULL DEFAULT '[]',
    "detail" TEXT NOT NULL DEFAULT '',
    "annule_par" INTEGER
);

-- CreateIndex
CREATE INDEX "idx_rida_ligne_histo_ligne" ON "rida_ligne_historique"("ligne_id", "id");

