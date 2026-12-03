-- Las tomas existentes quedan con cantidad = 1 y stock_descontado = 0:
-- se registraron sin descontar stock, así que borrarlas no lo modifica.

-- AlterTable
ALTER TABLE "administraciones" ADD COLUMN     "cantidad" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "stock_descontado" INTEGER NOT NULL DEFAULT 0;
