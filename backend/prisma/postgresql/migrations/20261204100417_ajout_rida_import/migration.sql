-- CreateTable
CREATE TABLE "rida_commentaire" (
    "id" SERIAL NOT NULL,
    "ligne_id" INTEGER NOT NULL,
    "date" TEXT,
    "auteur_id" INTEGER,
    "auteur_nom" TEXT NOT NULL DEFAULT '',
    "texte" TEXT NOT NULL,
    "a_revoir" INTEGER NOT NULL DEFAULT 0,
    "created_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),

    CONSTRAINT "rida_commentaire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rida_mention" (
    "id" SERIAL NOT NULL,
    "commentaire_id" INTEGER NOT NULL,
    "mention" TEXT NOT NULL,
    "traitee" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "rida_mention_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rida_import_log" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "fichier" TEXT NOT NULL DEFAULT '',
    "rapport" TEXT NOT NULL,
    "created_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),

    CONSTRAINT "rida_import_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_rida_commentaire_ligne" ON "rida_commentaire"("ligne_id");

-- CreateIndex
CREATE INDEX "idx_rida_mention_commentaire" ON "rida_mention"("commentaire_id");

