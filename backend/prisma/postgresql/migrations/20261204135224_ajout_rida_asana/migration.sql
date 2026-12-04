-- AlterTable
ALTER TABLE "rida" ADD COLUMN     "asana_section_gid" TEXT;

-- AlterTable
ALTER TABLE "rida_ligne" ADD COLUMN     "asana_hash" TEXT;

-- AlterTable
ALTER TABLE "rida_commentaire" ADD COLUMN     "asana_gid" TEXT;

-- CreateTable
CREATE TABLE "rida_asana_correspondance" (
    "id" SERIAL NOT NULL,
    "porteur" TEXT NOT NULL,
    "asana_user_gid" TEXT NOT NULL,
    "asana_user_nom" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "rida_asana_correspondance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rida_sync_journal" (
    "id" SERIAL NOT NULL,
    "rida_id" INTEGER NOT NULL,
    "mode" TEXT NOT NULL,
    "auteur_id" INTEGER,
    "debut" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),
    "nb_creees" INTEGER NOT NULL DEFAULT 0,
    "nb_maj" INTEGER NOT NULL DEFAULT 0,
    "nb_ignorees" INTEGER NOT NULL DEFAULT 0,
    "nb_erreurs" INTEGER NOT NULL DEFAULT 0,
    "nb_orphelines" INTEGER NOT NULL DEFAULT 0,
    "nb_commentaires" INTEGER NOT NULL DEFAULT 0,
    "detail" TEXT NOT NULL DEFAULT '[]',

    CONSTRAINT "rida_sync_journal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rida_asana_correspondance_porteur_key" ON "rida_asana_correspondance"("porteur");

-- CreateIndex
CREATE INDEX "idx_rida_sync_journal_rida" ON "rida_sync_journal"("rida_id", "id");

