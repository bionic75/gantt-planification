-- CreateTable
CREATE TABLE `rida_ligne_historique` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `ligne_id` INTEGER NOT NULL,
    `rida_id` INTEGER NOT NULL,
    `date` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),
    `auteur_id` INTEGER NULL,
    `auteur_nom` VARCHAR(191) NOT NULL DEFAULT '',
    `action` LONGTEXT NOT NULL,
    `changements` VARCHAR(191) NOT NULL DEFAULT '[]',
    `detail` VARCHAR(191) NOT NULL DEFAULT '',
    `annule_par` INTEGER NULL,

    INDEX `idx_rida_ligne_histo_ligne`(`ligne_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

