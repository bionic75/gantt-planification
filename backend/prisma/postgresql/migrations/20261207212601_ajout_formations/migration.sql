-- CreateTable
CREATE TABLE "formation_plans" (
    "id" SERIAL NOT NULL,
    "samu_name" TEXT NOT NULL,
    "parametres" TEXT NOT NULL,
    "variante" TEXT NOT NULL,
    "created_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),
    "updated_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),

    CONSTRAINT "formation_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formation_sequences" (
    "id" SERIAL NOT NULL,
    "plan_id" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "debut" TEXT NOT NULL,
    "fin" TEXT NOT NULL,
    "salle" INTEGER NOT NULL,
    "population" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "formateurs" TEXT NOT NULL,
    "capacite" INTEGER NOT NULL,
    "couleur" TEXT,

    CONSTRAINT "formation_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "formation_plans_samu_name_key" ON "formation_plans"("samu_name");

-- CreateIndex
CREATE INDEX "idx_formation_sequences_plan" ON "formation_sequences"("plan_id");

