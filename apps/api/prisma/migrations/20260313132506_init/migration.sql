-- CreateTable
CREATE TABLE "operator" (
    "icao_code" VARCHAR(3) NOT NULL,
    "iata_code" VARCHAR(2),
    "name" TEXT NOT NULL,
    "callsign" TEXT,
    "country" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "operator_pkey" PRIMARY KEY ("icao_code")
);

-- CreateTable
CREATE TABLE "aircraft" (
    "n_number" TEXT NOT NULL,
    "icao24" TEXT,
    "aircraft_type" TEXT NOT NULL,
    "engine_type" TEXT NOT NULL,
    "year_mfr" INTEGER NOT NULL,
    "age" INTEGER NOT NULL DEFAULT 0,
    "owner_name" TEXT NOT NULL,
    "owner_category" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "owner_city" TEXT,
    "owner_state" TEXT,
    "owner_country" TEXT,
    "operator_icao" VARCHAR(3),
    "operator_iata" VARCHAR(2),
    "operator_name" TEXT,
    "operator_country" TEXT,
    "status" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "parked_days" INTEGER NOT NULL DEFAULT 0,
    "last_seen_lat" DOUBLE PRECISION,
    "last_seen_lon" DOUBLE PRECISION,
    "last_seen_date" TEXT,
    "last_updated" TEXT NOT NULL,

    CONSTRAINT "aircraft_pkey" PRIMARY KEY ("n_number")
);

-- CreateTable
CREATE TABLE "weekly_snapshot" (
    "id" SERIAL NOT NULL,
    "n_number" TEXT NOT NULL,
    "snapshot_date" TEXT NOT NULL,
    "last_seen" TEXT,
    "last_lat" DOUBLE PRECISION,
    "last_lon" DOUBLE PRECISION,
    "flight_count" INTEGER NOT NULL DEFAULT 0,
    "on_ground" BOOLEAN NOT NULL DEFAULT true,
    "callsign" TEXT,
    "operator_icao" VARCHAR(3),

    CONSTRAINT "weekly_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sdr_defect" (
    "id" SERIAL NOT NULL,
    "engine_type" TEXT NOT NULL,
    "report_date" TEXT,
    "defect_desc" TEXT,
    "part_name" TEXT,
    "aircraft_type" TEXT,

    CONSTRAINT "sdr_defect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hot_lead" (
    "n_number" TEXT NOT NULL,
    "is_hot_lead" BOOLEAN NOT NULL DEFAULT false,
    "reasons" TEXT,
    "contact_found" BOOLEAN NOT NULL DEFAULT false,
    "contact_email" TEXT,
    "contact_name" TEXT,
    "email_sent" BOOLEAN NOT NULL DEFAULT false,
    "email_sent_date" TEXT,
    "response" TEXT NOT NULL DEFAULT 'NONE',
    "notes" TEXT,

    CONSTRAINT "hot_lead_pkey" PRIMARY KEY ("n_number")
);

-- CreateIndex
CREATE INDEX "operator_iata_code_idx" ON "operator"("iata_code");

-- CreateIndex
CREATE INDEX "aircraft_engine_type_idx" ON "aircraft"("engine_type");

-- CreateIndex
CREATE INDEX "aircraft_status_idx" ON "aircraft"("status");

-- CreateIndex
CREATE INDEX "aircraft_owner_category_idx" ON "aircraft"("owner_category");

-- CreateIndex
CREATE INDEX "aircraft_operator_icao_idx" ON "aircraft"("operator_icao");

-- CreateIndex
CREATE INDEX "weekly_snapshot_n_number_idx" ON "weekly_snapshot"("n_number");

-- CreateIndex
CREATE INDEX "weekly_snapshot_snapshot_date_idx" ON "weekly_snapshot"("snapshot_date");

-- CreateIndex
CREATE UNIQUE INDEX "weekly_snapshot_n_number_snapshot_date_key" ON "weekly_snapshot"("n_number", "snapshot_date");

-- CreateIndex
CREATE INDEX "sdr_defect_engine_type_idx" ON "sdr_defect"("engine_type");

-- CreateIndex
CREATE UNIQUE INDEX "sdr_defect_engine_type_report_date_defect_desc_part_name_key" ON "sdr_defect"("engine_type", "report_date", "defect_desc", "part_name");

-- AddForeignKey
ALTER TABLE "aircraft" ADD CONSTRAINT "aircraft_operator_icao_fkey" FOREIGN KEY ("operator_icao") REFERENCES "operator"("icao_code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_snapshot" ADD CONSTRAINT "weekly_snapshot_n_number_fkey" FOREIGN KEY ("n_number") REFERENCES "aircraft"("n_number") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hot_lead" ADD CONSTRAINT "hot_lead_n_number_fkey" FOREIGN KEY ("n_number") REFERENCES "aircraft"("n_number") ON DELETE RESTRICT ON UPDATE CASCADE;
