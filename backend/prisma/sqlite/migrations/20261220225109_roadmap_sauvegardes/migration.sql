-- CreateTable
CREATE TABLE "roadmap_sauvegardes" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "nom_fichier" TEXT NOT NULL,
    "generated_at" TEXT NOT NULL,
    "auteur" TEXT NOT NULL,
    "user_id" INTEGER
);

-- CreateIndex
CREATE UNIQUE INDEX "roadmap_sauvegardes_nom_fichier_key" ON "roadmap_sauvegardes"("nom_fichier");

