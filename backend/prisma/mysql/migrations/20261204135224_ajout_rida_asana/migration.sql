-- AlterTable
ALTER TABLE `rida` ADD COLUMN `asana_section_gid` LONGTEXT NULL;

-- AlterTable
ALTER TABLE `rida_ligne` ADD COLUMN `asana_hash` LONGTEXT NULL;

-- AlterTable
ALTER TABLE `rida_commentaire` ADD COLUMN `asana_gid` LONGTEXT NULL;

-- CreateTable
CREATE TABLE `rida_asana_correspondance` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `porteur` VARCHAR(191) NOT NULL,
    `asana_user_gid` LONGTEXT NOT NULL,
    `asana_user_nom` VARCHAR(191) NOT NULL DEFAULT '',

    UNIQUE INDEX `rida_asana_correspondance_porteur_key`(`porteur`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- CreateTable
CREATE TABLE `rida_sync_journal` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `rida_id` INTEGER NOT NULL,
    `mode` LONGTEXT NOT NULL,
    `auteur_id` INTEGER NULL,
    `debut` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),
    `nb_creees` INTEGER NOT NULL DEFAULT 0,
    `nb_maj` INTEGER NOT NULL DEFAULT 0,
    `nb_ignorees` INTEGER NOT NULL DEFAULT 0,
    `nb_erreurs` INTEGER NOT NULL DEFAULT 0,
    `nb_orphelines` INTEGER NOT NULL DEFAULT 0,
    `nb_commentaires` INTEGER NOT NULL DEFAULT 0,
    `detail` VARCHAR(191) NOT NULL DEFAULT '[]',

    INDEX `idx_rida_sync_journal_rida`(`rida_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

