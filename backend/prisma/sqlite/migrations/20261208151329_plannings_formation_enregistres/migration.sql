-- CreateTable
CREATE TABLE "formation_versions" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "samu_name" TEXT NOT NULL,
    "contenu" TEXT NOT NULL,
    "auteur" TEXT NOT NULL,
    "valide" INTEGER NOT NULL DEFAULT 0,
    "created_at" TEXT DEFAULT CURRENT_TIMESTAMP
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_formation_plans" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "samu_name" TEXT NOT NULL,
    "parametres" TEXT NOT NULL,
    "variante" TEXT NOT NULL,
    "created_at" TEXT DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TEXT DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_formation_plans" ("created_at", "id", "parametres", "samu_name", "updated_at", "variante") SELECT "created_at", "id", "parametres", "samu_name", "updated_at", "variante" FROM "formation_plans";
DROP TABLE "formation_plans";
ALTER TABLE "new_formation_plans" RENAME TO "formation_plans";
CREATE UNIQUE INDEX "formation_plans_samu_name_key" ON "formation_plans"("samu_name");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

