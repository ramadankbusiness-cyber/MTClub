CREATE TABLE "LegacyEventMap" (
    "id" TEXT NOT NULL,
    "legacySourceRef" VARCHAR(64) NOT NULL,
    "legacyEventId" INTEGER NOT NULL,
    "destinationEventId" VARCHAR(64) NOT NULL,
    "legacyTitle" VARCHAR(500),
    "legacyDate" TIMESTAMP(3),
    "checksum" VARCHAR(128),
    "migratedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadata" JSONB,

    CONSTRAINT "LegacyEventMap_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LegacyEventMap_destinationEventId_key" ON "LegacyEventMap"("destinationEventId");
CREATE UNIQUE INDEX "LegacyEventMap_legacySourceRef_legacyEventId_key" ON "LegacyEventMap"("legacySourceRef", "legacyEventId");
CREATE INDEX "LegacyEventMap_destinationEventId_idx" ON "LegacyEventMap"("destinationEventId");
