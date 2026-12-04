-- AlterTable
ALTER TABLE "rida" ADD COLUMN     "theme_id" INTEGER;

-- CreateTable
CREATE TABLE "rida_theme" (
    "id" SERIAL NOT NULL,
    "nom" TEXT NOT NULL,
    "usage" TEXT NOT NULL DEFAULT 'tous',
    "config" TEXT NOT NULL,
    "created_by" INTEGER,
    "created_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),

    CONSTRAINT "rida_theme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rida_modele_mail" (
    "id" SERIAL NOT NULL,
    "nom" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "intro" TEXT NOT NULL,
    "defaut" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "rida_modele_mail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rida_theme_nom_key" ON "rida_theme"("nom");

-- CreateIndex
CREATE UNIQUE INDEX "rida_modele_mail_nom_key" ON "rida_modele_mail"("nom");

