-- Bienes de uso sobre la tabla vehicles (sección Contabilidad → Bienes de uso)
-- Agrega descripción y fecha de alta, y vuelve opcionales los campos propios de vehículos
-- para poder registrar bienes que no son vehículos (muebles, equipos de computación, etc.).
-- No borra datos ni cambia constraints.

-- AlterTable
ALTER TABLE "vehicles" ADD COLUMN     "acquisition_date" DATE,
ADD COLUMN     "description" TEXT,
ALTER COLUMN "engine" DROP NOT NULL,
ALTER COLUMN "year" DROP NOT NULL,
ALTER COLUMN "type_id" DROP NOT NULL,
ALTER COLUMN "type_of_vehicle_id" DROP NOT NULL;
