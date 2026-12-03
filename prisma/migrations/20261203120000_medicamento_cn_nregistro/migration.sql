-- Código Nacional (C.N., 6 dígitos) y nº de registro de CIMA (AEMPS).
-- Opcionales: los medicamentos existentes quedan sin ellos.

-- AlterTable
ALTER TABLE "medicamentos" ADD COLUMN     "cn" TEXT,
ADD COLUMN     "nregistro" TEXT;

-- CreateIndex
CREATE INDEX "medicamentos_cn_idx" ON "medicamentos"("cn");

-- CreateIndex
CREATE INDEX "medicamentos_nregistro_idx" ON "medicamentos"("nregistro");
