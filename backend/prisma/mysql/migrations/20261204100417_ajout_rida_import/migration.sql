-- CreateTable
CREATE TABLE `rida_commentaire` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `ligne_id` INTEGER NOT NULL,
    `date` LONGTEXT NULL,
    `auteur_id` INTEGER NULL,
    `auteur_nom` VARCHAR(191) NOT NULL DEFAULT '',
    `texte` LONGTEXT NOT NULL,
    `a_revoir` INTEGER NOT NULL DEFAULT 0,
    `created_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),

    INDEX `idx_rida_commentaire_ligne`(`ligne_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- CreateTable
CREATE TABLE `rida_mention` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `commentaire_id` INTEGER NOT NULL,
    `mention` LONGTEXT NOT NULL,
    `traitee` INTEGER NOT NULL DEFAULT 0,

    INDEX `idx_rida_mention_commentaire`(`commentaire_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- CreateTable
CREATE TABLE `rida_import_log` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NULL,
    `fichier` VARCHAR(191) NOT NULL DEFAULT '',
    `rapport` LONGTEXT NOT NULL,
    `created_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

