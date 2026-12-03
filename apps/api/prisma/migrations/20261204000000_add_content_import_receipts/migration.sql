CREATE TABLE "content_import_receipts" (
    "kind" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "digest" TEXT NOT NULL,

    CONSTRAINT "content_import_receipts_pkey" PRIMARY KEY ("kind", "source_id")
);
