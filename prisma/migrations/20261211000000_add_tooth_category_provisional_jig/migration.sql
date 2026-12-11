-- CreateEnum
CREATE TYPE "RestorationCategory" AS ENUM ('restauracion', 'implante', 'removible', 'diagnostico');

-- CreateEnum
CREATE TYPE "ProvisionalMaterial" AS ENUM ('acrilico', 'bis_acrilico', 'pmma');

-- AlterTable
ALTER TABLE "Tooth" ADD COLUMN "categoriaRestauracion" "RestorationCategory",
ADD COLUMN "solicitarProvisional" BOOLEAN DEFAULT false,
ADD COLUMN "materialProvisional" "ProvisionalMaterial",
ADD COLUMN "solicitarJig" BOOLEAN DEFAULT false;
