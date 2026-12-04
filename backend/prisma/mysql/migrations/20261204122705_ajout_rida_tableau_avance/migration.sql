-- CreateTable
CREATE TABLE `rida_regle_format` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `rida_id` INTEGER NULL,
    `nom` VARCHAR(191) NOT NULL DEFAULT '',
    `champ` LONGTEXT NOT NULL,
    `operateur` VARCHAR(191) NOT NULL DEFAULT 'egal',
    `valeur` VARCHAR(191) NOT NULL DEFAULT '',
    `cible` VARCHAR(191) NOT NULL DEFAULT 'ligne',
    `couleur_texte` LONGTEXT NULL,
    `couleur_fond` LONGTEXT NULL,
    `barre` INTEGER NOT NULL DEFAULT 0,
    `gras` INTEGER NOT NULL DEFAULT 0,
    `ordre` INTEGER NOT NULL DEFAULT 0,
    `actif` INTEGER NOT NULL DEFAULT 1,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- CreateTable
CREATE TABLE `rida_vue` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nom` LONGTEXT NOT NULL,
    `rida_id` INTEGER NULL,
    `config` LONGTEXT NOT NULL,
    `partagee` INTEGER NOT NULL DEFAULT 0,
    `auteur_id` INTEGER NULL,
    `created_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

