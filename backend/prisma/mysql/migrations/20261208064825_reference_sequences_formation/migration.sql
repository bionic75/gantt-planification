-- AlterTable
ALTER TABLE `formation_sequences` ADD COLUMN `reference` VARCHAR(191) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `idx_formation_sequences_reference` ON `formation_sequences`(`reference`);

