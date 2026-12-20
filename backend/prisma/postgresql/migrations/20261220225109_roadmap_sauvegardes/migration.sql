-- CreateTable
CREATE TABLE "roadmap_sauvegardes" (
    "id" SERIAL NOT NULL,
    "nom_fichier" TEXT NOT NULL,
    "generated_at" TEXT NOT NULL,
    "auteur" TEXT NOT NULL,
    "user_id" INTEGER,

    CONSTRAINT "roadmap_sauvegardes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "roadmap_sauvegardes_nom_fichier_key" ON "roadmap_sauvegardes"("nom_fichier");

