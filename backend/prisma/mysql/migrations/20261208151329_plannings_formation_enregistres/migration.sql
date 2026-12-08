-- AlterTable
ALTER TABLE `formation_plans` DROP COLUMN `valide`;

-- CreateTable
CREATE TABLE `formation_versions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `samu_name` LONGTEXT NOT NULL,
    `contenu` LONGTEXT NOT NULL,
    `auteur` LONGTEXT NOT NULL,
    `valide` INTEGER NOT NULL DEFAULT 0,
    `created_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

