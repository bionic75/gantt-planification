-- CreateTable
CREATE TABLE "rida_commentaire" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "ligne_id" INTEGER NOT NULL,
    "date" TEXT,
    "auteur_id" INTEGER,
    "auteur_nom" TEXT NOT NULL DEFAULT '',
    "texte" TEXT NOT NULL,
    "a_revoir" INTEGER NOT NULL DEFAULT 0,
    "created_at" TEXT DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "rida_mention" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "commentaire_id" INTEGER NOT NULL,
    "mention" TEXT NOT NULL,
    "traitee" INTEGER NOT NULL DEFAULT 0
);

-- CreateTable
CREATE TABLE "rida_import_log" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "user_id" INTEGER,
    "fichier" TEXT NOT NULL DEFAULT '',
    "rapport" TEXT NOT NULL,
    "created_at" TEXT DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "idx_rida_commentaire_ligne" ON "rida_commentaire"("ligne_id");

-- CreateIndex
CREATE INDEX "idx_rida_mention_commentaire" ON "rida_mention"("commentaire_id");

