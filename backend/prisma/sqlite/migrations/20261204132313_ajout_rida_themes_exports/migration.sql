-- AlterTable
ALTER TABLE "rida" ADD COLUMN "theme_id" INTEGER;

-- CreateTable
CREATE TABLE "rida_theme" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "nom" TEXT NOT NULL,
    "usage" TEXT NOT NULL DEFAULT 'tous',
    "config" TEXT NOT NULL,
    "created_by" INTEGER,
    "created_at" TEXT DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "rida_modele_mail" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "nom" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "intro" TEXT NOT NULL,
    "defaut" INTEGER NOT NULL DEFAULT 0
);

-- CreateIndex
CREATE UNIQUE INDEX "rida_theme_nom_key" ON "rida_theme"("nom");

-- CreateIndex
CREATE UNIQUE INDEX "rida_modele_mail_nom_key" ON "rida_modele_mail"("nom");

