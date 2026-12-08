-- AlterTable
ALTER TABLE "formation_plans" DROP COLUMN "valide";

-- CreateTable
CREATE TABLE "formation_versions" (
    "id" SERIAL NOT NULL,
    "samu_name" TEXT NOT NULL,
    "contenu" TEXT NOT NULL,
    "auteur" TEXT NOT NULL,
    "valide" INTEGER NOT NULL DEFAULT 0,
    "created_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),

    CONSTRAINT "formation_versions_pkey" PRIMARY KEY ("id")
);

