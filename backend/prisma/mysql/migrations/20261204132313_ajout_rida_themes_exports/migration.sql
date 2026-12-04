-- AlterTable
ALTER TABLE `rida` ADD COLUMN `theme_id` INTEGER NULL;

-- CreateTable
CREATE TABLE `rida_theme` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nom` VARCHAR(191) NOT NULL,
    `usage` VARCHAR(191) NOT NULL DEFAULT 'tous',
    `config` LONGTEXT NOT NULL,
    `created_by` INTEGER NULL,
    `created_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),

    UNIQUE INDEX `rida_theme_nom_key`(`nom`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- CreateTable
CREATE TABLE `rida_modele_mail` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nom` VARCHAR(191) NOT NULL,
    `objet` LONGTEXT NOT NULL,
    `intro` LONGTEXT NOT NULL,
    `defaut` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `rida_modele_mail_nom_key`(`nom`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

