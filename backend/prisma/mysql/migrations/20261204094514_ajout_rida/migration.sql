-- CreateTable
CREATE TABLE `rida` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nom` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL DEFAULT 'samu',
    `projet_id` INTEGER NULL,
    `chef_projet_id` INTEGER NULL,
    `statut` VARCHAR(191) NOT NULL DEFAULT 'actif',
    `asana_project_gid` LONGTEXT NULL,
    `asana_project_url` LONGTEXT NULL,
    `prochain_numero` INTEGER NOT NULL DEFAULT 1,
    `created_by` INTEGER NULL,
    `created_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),
    `updated_by` INTEGER NULL,
    `updated_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),

    UNIQUE INDEX `rida_nom_key`(`nom`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- CreateTable
CREATE TABLE `rida_ligne` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `rida_id` INTEGER NOT NULL,
    `numero` INTEGER NOT NULL,
    `diffusable` INTEGER NOT NULL DEFAULT 0,
    `origine` VARCHAR(191) NOT NULL DEFAULT '',
    `origine_detail` VARCHAR(191) NOT NULL DEFAULT '',
    `type` VARCHAR(191) NOT NULL DEFAULT 'Action',
    `thematique` VARCHAR(191) NOT NULL DEFAULT '',
    `description` VARCHAR(191) NOT NULL DEFAULT '',
    `date_ouverture` LONGTEXT NULL,
    `date_cible` VARCHAR(191) NULL,
    `date_cloture` LONGTEXT NULL,
    `statut` VARCHAR(191) NOT NULL DEFAULT 'En cours',
    `priorite` VARCHAR(191) NOT NULL DEFAULT '',
    `porteur` VARCHAR(191) NOT NULL DEFAULT '',
    `notes_internes_ans` VARCHAR(191) NOT NULL DEFAULT '',
    `ordre` INTEGER NOT NULL DEFAULT 0,
    `asana_gid` LONGTEXT NULL,
    `asana_synced_at` LONGTEXT NULL,
    `created_by` INTEGER NULL,
    `created_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),
    `updated_by` INTEGER NULL,
    `updated_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),

    INDEX `idx_rida_ligne_statut`(`rida_id`, `statut`),
    INDEX `idx_rida_ligne_cible`(`rida_id`, `date_cible`),
    UNIQUE INDEX `uq_rida_ligne_numero`(`rida_id`, `numero`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- CreateTable
CREATE TABLE `rida_referentiel` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nature` VARCHAR(191) NOT NULL,
    `valeur` VARCHAR(191) NOT NULL,
    `couleur` LONGTEXT NULL,
    `ordre` INTEGER NOT NULL DEFAULT 0,
    `actif` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `uq_rida_referentiel`(`nature`, `valeur`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

