ALTER TABLE "StripeEvent"
    ADD COLUMN "receiptOrderId" TEXT,
    ADD COLUMN "receiptStartedAt" TIMESTAMP(3),
    ADD COLUMN "receiptSentAt" TIMESTAMP(3),
    ADD CONSTRAINT "StripeEvent_receipt_state_check" CHECK (
        ("receiptStartedAt" IS NULL OR "receiptOrderId" IS NOT NULL)
        AND ("receiptSentAt" IS NULL OR "receiptStartedAt" IS NOT NULL)
    );

CREATE UNIQUE INDEX "StripeEvent_receiptOrderId_key" ON "StripeEvent"("receiptOrderId");
