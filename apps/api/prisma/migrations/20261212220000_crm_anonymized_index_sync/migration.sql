BEGIN;

-- Preserve the existing privacy transaction: only its canonical anonymous values
-- can be projected here. General customer data still uses the TypeScript normalizer.
CREATE OR REPLACE FUNCTION invalidate_order_customer_index() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."userId" IS NULL
       AND NEW."customerEmail" ~ '^deleted[+][a-z0-9-]+@anonymized[.]invalid$'
       AND NEW."customerName" = 'Cliente eliminado'
       AND NEW."customerPhone" = 'eliminado'
       AND NEW."deliveryPostalCode" IS NULL THEN
        INSERT INTO "OrderCustomerIndex" ("orderId", "email", "phone", "name", "postal")
        VALUES (NEW."id", NEW."customerEmail", 'eliminado', 'Cliente eliminado', NULL)
        ON CONFLICT ("orderId") DO UPDATE SET
            "email" = EXCLUDED."email", "phone" = EXCLUDED."phone",
            "name" = EXCLUDED."name", "postal" = NULL;
    ELSE
        DELETE FROM "OrderCustomerIndex" WHERE "orderId" = NEW."id";
    END IF;
    RETURN NEW;
END;
$$;

COMMIT;
