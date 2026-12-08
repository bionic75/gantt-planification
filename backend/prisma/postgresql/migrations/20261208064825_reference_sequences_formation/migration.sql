-- AlterTable
ALTER TABLE "formation_sequences" ADD COLUMN     "reference" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "idx_formation_sequences_reference" ON "formation_sequences"("reference");

