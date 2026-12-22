"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";
import type { CartItem, CartItemOption, Product } from "../lib/types";
import type { CartItemPricingInput } from "../lib/product-pricing";

interface CartContextValue {
  items: CartItem[];
  totalItems: number;
  subtotalCents: number;
  addItem: (
    product: Product,
    options?: CartItemOption[],
    pricing?: CartItemPricingInput,
  ) => void;
  updateQuantity: (itemId: string, quantity: number) => void;
  removeItem: (itemId: string) => void;
  clear: () => void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);
const storageKey = "mordida_cart";

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [storage, setStorage] = useState<"loading" | "ready" | "unreadable">("loading");
  const [writeFailed, setWriteFailed] = useState(false);

  useEffect(() => {
    let stored: string | null;
    try {
      stored = window.localStorage.getItem(storageKey);
    } catch {
      // Do not overwrite a saved cart we could not read.
      setStorage("unreadable");
      return;
    }
    if (stored) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(stored);
      } catch {
        parsed = [];
      }
      if (Array.isArray(parsed)) {
        setItems(parsed.filter(isStoredCartItem).map(normalizeCartItem));
      }
    }
    setStorage("ready");
  }, []);

  useEffect(() => {
    if (storage !== "ready") {
      return;
    }

    try {
      window.localStorage.setItem(storageKey, JSON.stringify(items));
      setWriteFailed(false);
    } catch {
      setWriteFailed(true);
    }
  }, [items, storage]);

  const addItem = useCallback(
    (
      product: Product,
      options: CartItemOption[] = [],
      pricing?: CartItemPricingInput,
    ) => {
      setItems((current) => {
        const normalizedOptions = sortCartOptions(options);
        const id = buildCartLineId(product.id, normalizedOptions);
        const baseUnitPriceCents =
          product.priceCents +
          normalizedOptions.reduce((sum, option) => sum + option.priceCents, 0);
        const productPromotionPricing =
          normalizedOptions.length === 0 &&
          product.promotionPricing &&
          product.promotionPricing.unitDiscountCents > 0
            ? {
                unitPriceCents:
                  product.promotionPricing.discountedUnitPriceCents,
                originalUnitPriceCents:
                  product.promotionPricing.originalUnitPriceCents,
                promotionDiscountName: product.promotionPricing.discountName,
                promotionDiscountUnitCents:
                  product.promotionPricing.unitDiscountCents,
              }
            : undefined;
        const selectedPricing = pricing ?? productPromotionPricing;
        const unitPriceCents =
          selectedPricing?.unitPriceCents ?? baseUnitPriceCents;
        const found = current.find((item) => item.id === id);
        if (found) {
          return current.map((item) =>
            item.id === id ? { ...item, quantity: item.quantity + 1 } : item,
          );
        }

        return [
          ...current,
          {
            id,
            productId: product.id,
            name: product.name,
            slug: product.slug,
            priceCents: unitPriceCents,
            imageUrl: product.imageUrl,
            options: normalizedOptions,
            quantity: 1,
            originalUnitPriceCents:
              selectedPricing?.originalUnitPriceCents ?? unitPriceCents,
            promotionDiscountName:
              selectedPricing?.promotionDiscountName ?? null,
            promotionDiscountUnitCents:
              selectedPricing?.promotionDiscountUnitCents ?? 0,
          },
        ];
      });
    },
    [],
  );

  const updateQuantity = useCallback((itemId: string, quantity: number) => {
    setItems((current) =>
      current
        .map((item) => (item.id === itemId ? { ...item, quantity } : item))
        .filter((item) => item.quantity > 0),
    );
  }, []);

  const removeItem = useCallback((itemId: string) => {
    setItems((current) => current.filter((item) => item.id !== itemId));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const value = useMemo<CartContextValue>(() => {
    const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
    const subtotalCents = items.reduce(
      (sum, item) => sum + item.priceCents * item.quantity,
      0,
    );
    return {
      items,
      totalItems,
      subtotalCents,
      addItem,
      updateQuantity,
      removeItem,
      clear,
    };
  }, [addItem, clear, items, removeItem, updateQuantity]);

  return (
    <CartContext.Provider value={value}>
      {(storage === "unreadable" || writeFailed) && (
        <p role="status" className="notice">
          No se puede guardar el carrito. Puedes seguir comprando en esta pestaña,
          pero podrías perder los cambios al recargarla.
        </p>
      )}
      {children}
    </CartContext.Provider>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCents(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isStoredOption(value: unknown): value is CartItemOption {
  return isRecord(value) && typeof value.groupId === "string" &&
    typeof value.choiceId === "string" && typeof value.groupName === "string" &&
    typeof value.choiceName === "string" && isCents(value.priceCents);
}

type StoredCartItem = Omit<CartItem, "id" | "options"> &
  Partial<Pick<CartItem, "id" | "options">>;

function isStoredCartItem(value: unknown): value is StoredCartItem {
  return isRecord(value) &&
    typeof value.productId === "string" && value.productId.length > 0 &&
    typeof value.name === "string" && typeof value.slug === "string" &&
    isCents(value.priceCents) && isCents(value.quantity) && value.quantity > 0 &&
    (value.id == null || typeof value.id === "string") &&
    (value.imageUrl == null || typeof value.imageUrl === "string") &&
    (value.options == null || (Array.isArray(value.options) && value.options.every(isStoredOption))) &&
    (value.originalUnitPriceCents == null || isCents(value.originalUnitPriceCents)) &&
    (value.promotionDiscountUnitCents == null || isCents(value.promotionDiscountUnitCents)) &&
    (value.promotionDiscountName == null || typeof value.promotionDiscountName === "string");
}

function normalizeCartItem(item: StoredCartItem): CartItem {
  const options = sortCartOptions(item.options ?? []);
  const originalUnitPriceCents =
    item.originalUnitPriceCents && item.originalUnitPriceCents > 0
      ? item.originalUnitPriceCents
      : item.priceCents;
  return {
    ...item,
    id: item.id ?? buildCartLineId(item.productId, options),
    options,
    originalUnitPriceCents,
    promotionDiscountName: item.promotionDiscountName ?? null,
    promotionDiscountUnitCents: item.promotionDiscountUnitCents ?? 0,
  };
}

function buildCartLineId(productId: string, options: CartItemOption[]) {
  if (options.length === 0) {
    return productId;
  }

  const optionKey = options
    .map((option) => `${option.groupId}:${option.choiceId}`)
    .join("|");
  return `${productId}:${optionKey}`;
}

function sortCartOptions(options: CartItemOption[]) {
  return [...options].sort(
    (a, b) =>
      a.groupId.localeCompare(b.groupId) ||
      a.choiceId.localeCompare(b.choiceId),
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used inside CartProvider");
  }
  return context;
}
