-- CreateTable
CREATE TABLE `formation_liens` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `samu_name` VARCHAR(191) NOT NULL,
    `token` VARCHAR(191) NOT NULL,
    `auteur` LONGTEXT NOT NULL,
    `created_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),

    UNIQUE INDEX `formation_liens_samu_name_key`(`samu_name`),
    UNIQUE INDEX `formation_liens_token_key`(`token`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- CreateTable
CREATE TABLE `formation_inscriptions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `samu_name` VARCHAR(191) NOT NULL,
    `reference` LONGTEXT NOT NULL,
    `date` LONGTEXT NOT NULL,
    `debut` LONGTEXT NOT NULL,
    `nom` LONGTEXT NOT NULL,
    `prenom` LONGTEXT NOT NULL,
    `profil` LONGTEXT NOT NULL,
    `email` LONGTEXT NULL,

    INDEX `idx_formation_inscriptions_samu`(`samu_name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- CreateTable
CREATE TABLE `formation_historiques` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `samu_name` VARCHAR(191) NOT NULL,
    `inscription_id` INTEGER NOT NULL,
    `reference` LONGTEXT NOT NULL,
    `action` LONGTEXT NOT NULL,
    `ancienne` LONGTEXT NULL,
    `nouvelle` LONGTEXT NULL,
    `auteur` LONGTEXT NOT NULL,
    `created_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),

    INDEX `idx_formation_historiques_samu`(`samu_name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

