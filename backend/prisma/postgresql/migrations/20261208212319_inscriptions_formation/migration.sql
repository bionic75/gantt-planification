-- CreateTable
CREATE TABLE "formation_liens" (
    "id" SERIAL NOT NULL,
    "samu_name" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "auteur" TEXT NOT NULL,
    "created_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),

    CONSTRAINT "formation_liens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formation_inscriptions" (
    "id" SERIAL NOT NULL,
    "samu_name" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "debut" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "profil" TEXT NOT NULL,
    "email" TEXT,

    CONSTRAINT "formation_inscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formation_historiques" (
    "id" SERIAL NOT NULL,
    "samu_name" TEXT NOT NULL,
    "inscription_id" INTEGER NOT NULL,
    "reference" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "ancienne" TEXT,
    "nouvelle" TEXT,
    "auteur" TEXT NOT NULL,
    "created_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),

    CONSTRAINT "formation_historiques_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "formation_liens_samu_name_key" ON "formation_liens"("samu_name");

-- CreateIndex
CREATE UNIQUE INDEX "formation_liens_token_key" ON "formation_liens"("token");

-- CreateIndex
CREATE INDEX "idx_formation_inscriptions_samu" ON "formation_inscriptions"("samu_name");

-- CreateIndex
CREATE INDEX "idx_formation_historiques_samu" ON "formation_historiques"("samu_name");

