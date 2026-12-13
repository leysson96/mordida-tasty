BEGIN;

CREATE TABLE "OrderCustomerIndex" (
    "orderId" TEXT NOT NULL,
    "email" TEXT COLLATE "C" NOT NULL,
    "phone" TEXT COLLATE "C" NOT NULL,
    "name" TEXT NOT NULL,
    "postal" TEXT,
    CONSTRAINT "OrderCustomerIndex_pkey" PRIMARY KEY ("orderId"),
    CONSTRAINT "OrderCustomerIndex_orderId_fkey" FOREIGN KEY ("orderId")
        REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "OrderCustomerIndex_email_phone_idx" ON "OrderCustomerIndex"("email", "phone");

-- Invalidate derived personal data atomically, including privacy anonymization.
CREATE FUNCTION invalidate_order_customer_index() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM "OrderCustomerIndex" WHERE "orderId" = NEW."id";
    RETURN NEW;
END;
$$;
CREATE TRIGGER order_customer_index_invalidation
AFTER UPDATE OF "customerEmail", "customerPhone", "customerName", "deliveryPostalCode" ON "Order"
FOR EACH ROW
WHEN (OLD."customerEmail" IS DISTINCT FROM NEW."customerEmail"
   OR OLD."customerPhone" IS DISTINCT FROM NEW."customerPhone"
   OR OLD."customerName" IS DISTINCT FROM NEW."customerName"
   OR OLD."deliveryPostalCode" IS DISTINCT FROM NEW."deliveryPostalCode")
EXECUTE FUNCTION invalidate_order_customer_index();

COMMIT;
