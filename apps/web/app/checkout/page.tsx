"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Gift,
  MapPin,
  Pencil,
  Store,
  UserRound,
} from "lucide-react";
import { ApiError, api, formatMoney } from "../../lib/api";
import {
  cartItemsPayload,
  quoteCartItems,
} from "../../lib/order-quote";
import { cartLinePriceDisplay } from "../../lib/product-pricing";
import type { LinePriceDisplay } from "../../lib/product-pricing";
import {
  Address,
  CartItem,
  CustomerCashTrustState,
  CustomerLoyaltyProgress,
  DeliveryMethod,
  DeliveryQuote,
  OrderQuote,
  OrderPaymentMethod,
  OrderSummary,
  PublicSettings,
  User,
} from "../../lib/types";
import { useCart } from "../../components/cart-provider";

interface CheckoutSessionResponse {
  checkoutUrl: string;
  orderNumber: string;
}

export default function CheckoutPage() {
  const { items, subtotalCents, clear } = useCart();
  const [deliveryMethod, setDeliveryMethod] =
    useState<DeliveryMethod>("PICKUP");
  const [paymentMethod, setPaymentMethod] =
    useState<OrderPaymentMethod>("CARD");
  const [publicSettings, setPublicSettings] = useState<PublicSettings>();
  const [currentUser, setCurrentUser] = useState<User>();
  const [cashTrust, setCashTrust] = useState<CustomerCashTrustState>();
  const [loyalty, setLoyalty] = useState<CustomerLoyaltyProgress>();
  const [useLoyaltyReward, setUseLoyaltyReward] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [addressName, setAddressName] = useState("");
  const [addressPhone, setAddressPhone] = useState("");
  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [notes, setNotes] = useState("");
  const [cashTenderedEuros, setCashTenderedEuros] = useState("");
  const [customerDetailsOpen, setCustomerDetailsOpen] = useState(true);
  const [deliveryDetailsOpen, setDeliveryDetailsOpen] = useState(true);
  const [deliveryQuote, setDeliveryQuote] = useState<DeliveryQuote>();
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string>();
  const [cartQuote, setCartQuote] = useState<OrderQuote>();
  const [cartQuoteLoading, setCartQuoteLoading] = useState(false);
  const [cartQuoteError, setCartQuoteError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [summaryRevision, setSummaryRevision] = useState(0);

  useEffect(() => {
    let active = true;

    api<PublicSettings>("/settings/public")
      .then((settings) => {
        if (active) {
          setPublicSettings(settings);
        }
      })
      .catch((requestError: Error) => {
        if (active) {
          setPublicSettings(undefined);
          setError(requestError.message);
        }
      });

    return () => {
      active = false;
    };
  }, [summaryRevision]);

  useEffect(() => {
    let active = true;

    Promise.all([
      api<User>("/auth/me"),
      api<Address[]>("/customers/addresses"),
      api<CustomerCashTrustState>("/customers/cash-trust").catch(
        () => undefined,
      ),
      api<CustomerLoyaltyProgress>("/customers/loyalty").catch(() => undefined),
    ])
      .then(([user, addresses, cashTrustState, loyaltyProgress]) => {
        if (!active) {
          return;
        }

        setCurrentUser(user);
        setCustomerName((current) => current || user.name || "");
        setCustomerEmail((current) => current || user.email || "");
        setCustomerPhone((current) => current || user.phone || "");
        setAddressName((current) => current || user.name || "");
        setAddressPhone((current) => current || user.phone || "");
        setCashTrust(cashTrustState);
        setLoyalty(loyaltyProgress);
        setUseLoyaltyReward(Boolean(loyaltyProgress?.rewardReady));
        setCustomerDetailsOpen(!(user.name && user.email && user.phone));
        setSavedAddresses(addresses);

        const defaultAddress =
          addresses.find((address) => address.isDefault) ?? addresses[0];
        if (defaultAddress) {
          setSelectedAddressId(defaultAddress.id);
          applySavedAddress(defaultAddress);
          setDeliveryDetailsOpen(false);
        }
      })
      .catch((requestError: Error) => {
        if (!active) {
          return;
        }

        if (requestError instanceof ApiError && requestError.status === 401) {
          return;
        }

        setError(requestError.message);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (items.length === 0) {
      setCartQuote(undefined);
      setCartQuoteError(undefined);
      setCartQuoteLoading(false);
      return;
    }

    let active = true;
    setCartQuoteLoading(true);
    quoteCartItems(items)
      .then((quote) => {
        if (active) {
          setCartQuote(quote);
          setCartQuoteError(undefined);
        }
      })
      .catch((requestError: Error) => {
        if (active) {
          setCartQuote(undefined);
          setCartQuoteError(requestError.message);
        }
      })
      .finally(() => {
        if (active) {
          setCartQuoteLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [items, summaryRevision]);

  const pricedSubtotalCents = cartQuote?.subtotalCents ?? subtotalCents;
  const grossSubtotalCents = cartQuote?.grossSubtotalCents ?? subtotalCents;
  const promotionDiscountCents = cartQuote?.promotionDiscountCents ?? 0;

  useEffect(() => {
    if (deliveryMethod !== "DELIVERY") {
      setDeliveryQuote(undefined);
      setQuoteError(undefined);
      setQuoteLoading(false);
      return;
    }

    const cleanPostalCode = postalCode.trim();
    if (cleanPostalCode.length < 4) {
      setDeliveryQuote(undefined);
      setQuoteError(undefined);
      setQuoteLoading(false);
      return;
    }

    let active = true;
    setQuoteLoading(true);
    setDeliveryQuote(undefined);
    setQuoteError(undefined);
    const timeout = window.setTimeout(() => {
      api<DeliveryQuote>(
        `/settings/delivery-quote?postalCode=${encodeURIComponent(
          cleanPostalCode,
        )}&subtotalCents=${pricedSubtotalCents}`,
      )
        .then((quote) => {
          if (!active) {
            return;
          }

          setDeliveryQuote(quote);
          setQuoteError(
            quote.available
              ? undefined
              : (quote.reason ?? "No repartimos en ese codigo postal."),
          );
        })
        .catch((requestError: Error) => {
          if (active) {
            setDeliveryQuote(undefined);
            setQuoteError(requestError.message);
          }
        })
        .finally(() => {
          if (active) {
            setQuoteLoading(false);
          }
        });
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [deliveryMethod, postalCode, pricedSubtotalCents, summaryRevision]);

  const hasDeliveryZones = (publicSettings?.deliveryZones.length ?? 0) > 0;
  const deliveryFeeCents =
    deliveryMethod === "DELIVERY"
      ? (deliveryQuote?.deliveryFeeCents ??
        (hasDeliveryZones ? 0 : (publicSettings?.deliveryFeeCents ?? 0)))
      : 0;
  const ordersClosed = publicSettings?.openNow === false;
  const ordersClosedReason =
    publicSettings?.serviceStatus?.reason || "Los pedidos están cerrados ahora mismo.";
  const deliveryNeedsQuote =
    deliveryMethod === "DELIVERY" &&
    postalCode.trim().length >= 4 &&
    !deliveryQuote &&
    !quoteError;
  const deliveryBlocked =
    deliveryMethod === "DELIVERY" &&
    (deliveryQuote?.available === false || Boolean(quoteError));
  const loyaltyRewardAvailable = Boolean(
    loyalty?.program.enabled && loyalty.rewardReady,
  );
  const loyaltyDiscountCents = useMemo(
    () =>
      estimateLoyaltyDiscountCents({
        items,
        cartQuote,
        loyalty,
        subtotalCents: pricedSubtotalCents,
        useLoyaltyReward,
      }),
    [cartQuote, items, loyalty, pricedSubtotalCents, useLoyaltyReward],
  );
  const loyaltyRewardBlocked = Boolean(
    useLoyaltyReward &&
      loyaltyRewardAvailable &&
      loyalty?.program.rewardType === "FREE_PRODUCT" &&
      loyaltyDiscountCents <= 0,
  );
  const totalCents = useMemo(
    () =>
      Math.max(0, pricedSubtotalCents + deliveryFeeCents - loyaltyDiscountCents),
    [deliveryFeeCents, loyaltyDiscountCents, pricedSubtotalCents],
  );
  const cashTenderedCents = useMemo(
    () => parseMoneyInputCents(cashTenderedEuros),
    [cashTenderedEuros],
  );
  const cashPaymentAllowed = Boolean(cashTrust?.cashEnabled);
  const cashTrustMessage = cashTrust
    ? cashTrustMessageForState(cashTrust)
    : currentUser
      ? "No se pudo confirmar si tienes efectivo disponible. Usa tarjeta para continuar."
      : "Inicia sesion para pagar en efectivo. Los clientes nuevos deben completar 2 pedidos con tarjeta sin incidencias.";
  const cashChangeCents =
    paymentMethod === "CASH" && cashTenderedCents !== undefined
      ? cashTenderedCents - totalCents
      : undefined;
  const cashNeedsTender =
    paymentMethod === "CASH" && deliveryMethod === "DELIVERY";
  const cashBlocked =
    cashNeedsTender &&
    (cashTenderedCents === undefined || cashTenderedCents < totalCents);
  const cashTrustBlocked = paymentMethod === "CASH" && !cashPaymentAllowed;
  const selectedAddress = savedAddresses.find(
    (address) => address.id === selectedAddressId,
  );
  const hasCustomerDetails = Boolean(
    customerName.trim() && customerEmail.trim() && customerPhone.trim(),
  );
  const hasDeliveryDetails = Boolean(
    addressName.trim() &&
    addressPhone.trim() &&
    street.trim() &&
    city.trim() &&
    postalCode.trim(),
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);

    if (items.length === 0) {
      setError("El carrito esta vacio.");
      return;
    }

    if (!publicSettings || !cartQuote || loading) {
      return;
    }

    if (deliveryMethod === "DELIVERY") {
      if (postalCode.trim().length < 4) {
        setError("Introduce un codigo postal para calcular el envio.");
        return;
      }

      if (quoteLoading || deliveryNeedsQuote) {
        setError("Espera a que confirmemos la zona de reparto.");
        return;
      }

      if (!deliveryQuote?.available) {
        setError(
          quoteError ??
            deliveryQuote?.reason ??
            "No se pudo confirmar la zona de reparto.",
        );
        return;
      }
    }

    if (ordersClosed) {
      setError(ordersClosedReason);
      return;
    }

    if (loyaltyRewardBlocked) {
      setError(
        `Anade ${loyalty?.program.freeProductName ?? "el producto de fidelidad"} al carrito para canjear este premio.`,
      );
      return;
    }

    if (paymentMethod === "CASH" && !cashPaymentAllowed) {
      setError(cashTrustMessage);
      setPaymentMethod("CARD");
      return;
    }

    if (paymentMethod === "CASH" && deliveryMethod === "DELIVERY") {
      if (cashTenderedCents === undefined) {
        setError(
          "Indica con cuanto pagara el cliente para preparar el cambio.",
        );
        return;
      }

      if (cashTenderedCents !== undefined && cashTenderedCents < totalCents) {
        setError("El importe en efectivo debe cubrir el total del pedido.");
        return;
      }
    }

    const form = new FormData(event.currentTarget);
    const idempotencyKey = crypto.randomUUID();
    setLoading(true);

    try {
      const currentSettings = await api<PublicSettings>("/settings/public");
      setPublicSettings(currentSettings);
      if (!currentSettings.openNow) {
        setLoading(false);
        return;
      }

      const currentQuote = await quoteCartItems(items);
      setCartQuote(currentQuote);
      if (currentQuote.subtotalCents !== cartQuote.subtotalCents ||
          currentQuote.items.some((line, index) =>
            line.lineTotalCents !== cartQuote.items[index]?.lineTotalCents)) {
        setError("Los precios han cambiado. Revisa el resumen antes de confirmar.");
        setLoading(false);
        return;
      }

      const order = await api<OrderSummary>("/orders", {
        method: "POST",
        idempotencyKey,
        body: JSON.stringify({
          customerName: String(form.get("customerName")),
          customerEmail: String(form.get("customerEmail")),
          customerPhone: String(form.get("customerPhone")),
          deliveryMethod,
          paymentMethod,
          useLoyaltyReward: loyaltyRewardAvailable && useLoyaltyReward,
          cashTenderedCents:
            paymentMethod === "CASH" && deliveryMethod === "DELIVERY"
              ? cashTenderedCents
              : undefined,
          address:
            deliveryMethod === "DELIVERY"
              ? {
                  name: String(form.get("addressName")),
                  phone: String(form.get("addressPhone")),
                  street: String(form.get("street")),
                  city: String(form.get("city")),
                  postalCode: String(form.get("postalCode")),
                  notes: String(form.get("notes") ?? ""),
                }
              : undefined,
          items: cartItemsPayload(items),
          expectedTotalCents: totalCents,
          acceptLegal: form.get("acceptLegal") === "on",
        }),
      });

      if (paymentMethod === "CASH") {
        if (!order.trackingToken) {
          throw new Error("No se pudo abrir el seguimiento del pedido.");
        }

        clear();
        window.location.href = `/seguimiento/${encodeURIComponent(
          order.orderNumber,
        )}?t=${encodeURIComponent(order.trackingToken)}`;
        return;
      }

      if (!order.trackingToken) {
        throw new Error("No se pudo abrir el pago seguro del pedido.");
      }

      const checkout = await api<CheckoutSessionResponse>(
        "/payments/checkout",
        {
          method: "POST",
          body: JSON.stringify({
            orderId: order.id,
            trackingToken: order.trackingToken,
          }),
        },
      );

      try {
        window.sessionStorage.setItem(
          "mordida_pending_checkout_order",
          checkout.orderNumber,
        );
      } catch {
        // The reference is optional; the payment session already exists.
      }
      window.location.href = checkout.checkoutUrl;
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "No se pudo crear el pedido.",
      );
      setLoading(false);
    }
  }

  function applySavedAddress(address: Address) {
    setAddressName(address.recipientName);
    setAddressPhone(address.phone);
    setStreet(address.street);
    setCity(address.city);
    setPostalCode(address.postalCode);
    setNotes(address.notes ?? "");
  }

  function selectSavedAddress(addressId: string) {
    setSelectedAddressId(addressId);
    const address = savedAddresses.find((item) => item.id === addressId);
    if (address) {
      applySavedAddress(address);
      setDeliveryDetailsOpen(false);
    }
  }

  return (
    <main className="page-shell checkout-page">
      <section className="page-title-row">
        <div>
          <p className="eyebrow">Checkout</p>
          <h1>Datos del pedido</h1>
        </div>
        <CreditCard aria-hidden="true" size={28} />
      </section>

      <form className="checkout-layout" onSubmit={submit}>
        <section className="form-panel">
          <div className="segmented-control">
            <button
              type="button"
              className={deliveryMethod === "PICKUP" ? "active" : ""}
              onClick={() => setDeliveryMethod("PICKUP")}
            >
              <Store aria-hidden="true" size={17} />
              Recogida
            </button>
            <button
              type="button"
              className={deliveryMethod === "DELIVERY" ? "active" : ""}
              onClick={() => {
                setDeliveryMethod("DELIVERY");
                setDeliveryDetailsOpen(!hasDeliveryDetails);
              }}
            >
              <MapPin aria-hidden="true" size={17} />
              Envio
            </button>
          </div>

          {hasCustomerDetails && (
            <section className="checkout-saved-strip">
              <UserRound aria-hidden="true" size={20} />
              <div>
                <span>Cliente</span>
                <strong>{customerName}</strong>
                <small>
                  {customerEmail} - {customerPhone}
                </small>
              </div>
              <button
                type="button"
                className="button secondary"
                onClick={() => setCustomerDetailsOpen((current) => !current)}
              >
                <Pencil aria-hidden="true" size={16} />
                Editar
              </button>
            </section>
          )}

          <details
            className="checkout-details"
            open={customerDetailsOpen}
            onToggle={(event) =>
              setCustomerDetailsOpen(event.currentTarget.open)
            }
          >
            <summary>
              {hasCustomerDetails
                ? "Editar datos de contacto"
                : "Datos de contacto"}
            </summary>
            <div className="form-grid">
              <label>
                Nombre
                <input
                  name="customerName"
                  required
                  minLength={2}
                  autoComplete="name"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                />
              </label>
              <label>
                Email
                <input
                  name="customerEmail"
                  required
                  type="email"
                  autoComplete="email"
                  value={customerEmail}
                  onChange={(event) => setCustomerEmail(event.target.value)}
                />
              </label>
              <label>
                Telefono
                <input
                  name="customerPhone"
                  required
                  autoComplete="tel"
                  placeholder="+34..."
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                />
              </label>
            </div>
          </details>

          {deliveryMethod === "DELIVERY" && (
            <section className="checkout-delivery-section">
              {savedAddresses.length > 0 && (
                <label className="full-field checkout-address-picker">
                  Direccion guardada
                  <select
                    value={selectedAddressId}
                    onChange={(event) => selectSavedAddress(event.target.value)}
                  >
                    {savedAddresses.map((address) => (
                      <option key={address.id} value={address.id}>
                        {address.label}
                        {address.isDefault ? " - predeterminada" : ""} -{" "}
                        {address.street}, {address.postalCode}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {hasDeliveryDetails && (
                <section className="checkout-saved-strip delivery">
                  <CheckCircle2 aria-hidden="true" size={20} />
                  <div>
                    <span>Entrega</span>
                    <strong>
                      {selectedAddress?.label ?? "Direccion de entrega"}
                    </strong>
                    <small>
                      {[street, city, postalCode].filter(Boolean).join(", ")}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() =>
                      setDeliveryDetailsOpen((current) => !current)
                    }
                  >
                    <Pencil aria-hidden="true" size={16} />
                    Editar
                  </button>
                </section>
              )}

              <details
                className="checkout-details"
                open={deliveryDetailsOpen}
                onToggle={(event) =>
                  setDeliveryDetailsOpen(event.currentTarget.open)
                }
              >
                <summary>
                  {hasDeliveryDetails
                    ? "Editar datos de entrega"
                    : "Datos de entrega"}
                </summary>
                <div className="form-grid address-grid">
                  <label>
                    Nombre entrega
                    <input
                      name="addressName"
                      required
                      minLength={2}
                      autoComplete="name"
                      value={addressName}
                      onChange={(event) => setAddressName(event.target.value)}
                    />
                  </label>
                  <label>
                    Telefono entrega
                    <input
                      name="addressPhone"
                      required
                      autoComplete="tel"
                      placeholder="+34..."
                      value={addressPhone}
                      onChange={(event) => setAddressPhone(event.target.value)}
                    />
                  </label>
                  <label className="full-field">
                    Direccion
                    <input
                      name="street"
                      required
                      minLength={4}
                      autoComplete="street-address"
                      value={street}
                      onChange={(event) => setStreet(event.target.value)}
                    />
                  </label>
                  <label>
                    Ciudad
                    <input
                      name="city"
                      required
                      minLength={2}
                      autoComplete="address-level2"
                      value={city}
                      onChange={(event) => setCity(event.target.value)}
                    />
                  </label>
                  <label>
                    Codigo postal
                    <input
                      name="postalCode"
                      required
                      minLength={4}
                      autoComplete="postal-code"
                      value={postalCode}
                      onChange={(event) => setPostalCode(event.target.value)}
                    />
                  </label>
                  {deliveryMethod === "DELIVERY" && (
                    <div
                      className={`delivery-quote full-field ${
                        quoteError || deliveryQuote?.available === false
                          ? "blocked"
                          : ""
                      }`}
                    >
                      {quoteLoading || deliveryNeedsQuote ? (
                        <span>Calculando zona de reparto...</span>
                      ) : quoteError ? (
                        <span>{quoteError}</span>
                      ) : deliveryQuote?.available ? (
                        <span>
                          {deliveryQuote.zone?.name ?? "Zona general"} - Envio{" "}
                          {formatMoney(deliveryQuote.deliveryFeeCents)}
                          {deliveryQuote.minimumOrderCents > 0
                            ? ` - Pedido minimo ${formatMoney(
                                deliveryQuote.minimumOrderCents,
                              )}`
                            : ""}
                        </span>
                      ) : (
                        <span>
                          Introduce tu codigo postal para calcular envio.
                        </span>
                      )}
                    </div>
                  )}
                  <label className="full-field">
                    Notas
                    <textarea
                      name="notes"
                      rows={3}
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                    />
                  </label>
                </div>
              </details>
            </section>
          )}

          {loyaltyRewardAvailable && (
            <section
              className={`checkout-loyalty-panel ${
                useLoyaltyReward ? "active" : ""
              }`}
            >
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={useLoyaltyReward}
                  onChange={(event) =>
                    setUseLoyaltyReward(event.target.checked)
                  }
                />
                <span>
                  <strong>Usar premio Mordida Club</strong>
                  <small>
                    {loyalty?.rewardLabel}
                    {loyaltyDiscountCents > 0
                      ? ` - ${formatMoney(loyaltyDiscountCents)} menos`
                      : ""}
                  </small>
                </span>
              </label>
              <Gift aria-hidden="true" size={28} />
              {loyaltyRewardBlocked && (
                <p className="form-error">
                  Anade {loyalty?.program.freeProductName} al carrito para
                  canjear este premio.
                </p>
              )}
            </section>
          )}

          <section className="payment-method-panel">
            <div className="payment-method-head">
              <h2>Pago</h2>
              <strong>{formatMoney(totalCents)}</strong>
            </div>
            <div className="payment-choice-grid">
              <button
                type="button"
                className={paymentMethod === "CARD" ? "active" : ""}
                onClick={() => setPaymentMethod("CARD")}
              >
                <CreditCard aria-hidden="true" size={17} />
                Tarjeta
              </button>
              <button
                type="button"
                className={paymentMethod === "CASH" ? "active" : ""}
                disabled={!cashPaymentAllowed}
                aria-describedby={
                  cashPaymentAllowed ? undefined : "cash-trust-message"
                }
                onClick={() => {
                  if (cashPaymentAllowed) {
                    setPaymentMethod("CASH");
                    return;
                  }

                  setPaymentMethod("CARD");
                  setError(cashTrustMessage);
                }}
              >
                <Banknote aria-hidden="true" size={18} />
                Efectivo
              </button>
            </div>

            {!cashPaymentAllowed && (
              <p id="cash-trust-message" className="cash-change-preview">
                {cashTrustMessage}
              </p>
            )}

            {paymentMethod === "CASH" && (
              <div className="cash-payment-panel">
                {deliveryMethod === "DELIVERY" ? (
                  <>
                    <label>
                      Paga con
                      <input
                        name="cashTenderedEuros"
                        inputMode="decimal"
                        placeholder={formatMoney(totalCents)}
                        value={cashTenderedEuros}
                        onChange={(event) =>
                          setCashTenderedEuros(event.target.value)
                        }
                      />
                    </label>
                    <p
                      className={
                        cashChangeCents !== undefined && cashChangeCents < 0
                          ? "form-error"
                          : "cash-change-preview"
                      }
                    >
                      {cashTenderedCents === undefined
                        ? "Indica el importe para preparar cambio."
                        : cashChangeCents !== undefined && cashChangeCents < 0
                          ? `Faltan ${formatMoney(Math.abs(cashChangeCents))}.`
                          : `Cambio a preparar: ${formatMoney(
                              cashChangeCents ?? 0,
                            )}`}
                    </p>
                  </>
                ) : (
                  <p className="cash-change-preview">
                    Pagas en caja al recoger tu pedido.
                  </p>
                )}
              </div>
            )}
          </section>

          <label className="checkbox-label legal-consent">
            <input type="checkbox" name="acceptLegal" required />
            <span>
              Acepto la <Link href="/privacidad">politica de privacidad</Link> y
              las <Link href="/condiciones">condiciones</Link>.
            </span>
          </label>
        </section>

        <aside className="summary-panel checkout-summary">
          <h2>Resumen</h2>
          {items.map((item, index) => {
            const lineQuote = cartQuote?.items.find(
              (line) => line.itemIndex === index,
            );
            const linePrice = cartLinePriceDisplay(item, lineQuote);

            return (
              <div key={item.id}>
                <span className="summary-item-copy">
                  <strong>
                    {item.quantity} x {item.name}
                  </strong>
                  {item.options.length > 0 && (
                    <small>
                      {item.options
                        .map(
                          (option) =>
                            `${option.groupName}: ${option.choiceName}`,
                        )
                        .join(", ")}
                    </small>
                  )}
                  {linePrice.hasPromotion && linePrice.promotionName && (
                    <small className="promotion-discount-note">
                      {linePrice.promotionName}
                    </small>
                  )}
                </span>
                <SummaryLinePrice price={linePrice} />
              </div>
            );
          })}
          {promotionDiscountCents > 0 && (
            <>
              <div>
                <span>Subtotal antes</span>
                <strong>{formatMoney(grossSubtotalCents)}</strong>
              </div>
              <div className="summary-discount-row">
                <span>Promos aplicadas</span>
                <strong>-{formatMoney(promotionDiscountCents)}</strong>
              </div>
            </>
          )}
          <div>
            <span>Envio</span>
            <strong>{formatMoney(deliveryFeeCents)}</strong>
          </div>
          {loyaltyDiscountCents > 0 && (
            <div className="summary-discount-row">
              <span>Premio Mordida Club</span>
              <strong>-{formatMoney(loyaltyDiscountCents)}</strong>
            </div>
          )}
          <div className="total-row">
            <span>Total</span>
            <strong>{formatMoney(totalCents)}</strong>
          </div>
          {deliveryMethod === "DELIVERY" && (
            <p
              className={
                deliveryBlocked ? "form-error" : "delivery-summary-note"
              }
            >
              {quoteLoading || deliveryNeedsQuote
                ? "Calculando reparto..."
                : deliveryQuote?.available
                  ? `Zona: ${deliveryQuote.zone?.name ?? "general"}`
                  : (quoteError ?? "Introduce codigo postal para calcular.")}
            </p>
          )}
          {ordersClosed && <p className="form-error" role="status">{ordersClosedReason} Conservamos tu carrito. No puedes confirmar ni pagar hasta la reapertura.</p>}
          {(ordersClosed || error || cartQuoteError) && (
            <button type="button" className="button secondary" onClick={() => {
              setPublicSettings(undefined);
              setCartQuote(undefined);
              setError(undefined);
              setSummaryRevision(revision => revision + 1);
            }}>
              Actualizar resumen
            </button>
          )}
          {cartQuoteLoading && (
            <p className="delivery-summary-note">Actualizando promociones...</p>
          )}
          {cartQuoteError && <p className="form-error">{cartQuoteError}</p>}
          {error && <p className="form-error">{error}</p>}
          <button
            className="button primary full"
            type="submit"
            disabled={
              loading ||
              cartQuoteLoading ||
              items.length === 0 ||
              Boolean(cartQuoteError) ||
              ordersClosed ||
              !publicSettings || !cartQuote ||
              deliveryBlocked ||
              quoteLoading ||
              deliveryNeedsQuote ||
              loyaltyRewardBlocked ||
              cashBlocked ||
              cashTrustBlocked
            }
          >
            {paymentMethod === "CASH" ? (
              <Banknote aria-hidden="true" size={18} />
            ) : (
              <CreditCard aria-hidden="true" size={18} />
            )}
            {loading
              ? paymentMethod === "CASH"
                ? "Confirmando"
                : totalCents <= 0
                  ? "Confirmando"
                  : "Abriendo pago"
              : paymentMethod === "CASH"
                ? "Confirmar pedido"
                : totalCents <= 0
                  ? "Confirmar premio"
                  : "Pagar"}
          </button>
        </aside>
      </form>
    </main>
  );
}

function parseMoneyInputCents(value: string) {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) {
    return undefined;
  }

  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount < 0) {
    return undefined;
  }

  return Math.round(amount * 100);
}

function estimateLoyaltyDiscountCents({
  items,
  cartQuote,
  loyalty,
  subtotalCents,
  useLoyaltyReward,
}: {
  items: CartItem[];
  cartQuote?: OrderQuote;
  loyalty?: CustomerLoyaltyProgress;
  subtotalCents: number;
  useLoyaltyReward: boolean;
}) {
  if (
    !useLoyaltyReward ||
    !loyalty?.program.enabled ||
    !loyalty.rewardReady ||
    subtotalCents <= 0
  ) {
    return 0;
  }

  if (loyalty.program.rewardType === "DISCOUNT_PERCENT") {
    return Math.min(
      subtotalCents,
      Math.round((subtotalCents * loyalty.program.discountPercent) / 100),
    );
  }

  const targetProduct = normalizeComparableText(
    loyalty.program.freeProductName,
  );
  const matchingItemIndex = items.findIndex(
    (item) => normalizeComparableText(item.name) === targetProduct,
  );
  if (matchingItemIndex < 0) {
    return 0;
  }

  const matchingItem = items[matchingItemIndex];
  const matchingQuote = cartQuote?.items.find(
    (line) => line.itemIndex === matchingItemIndex,
  );

  return Math.min(
    subtotalCents,
    matchingQuote?.unitPriceCents ?? matchingItem.priceCents,
  );
}

function SummaryLinePrice({ price }: { price: LinePriceDisplay }) {
  if (!price.hasPromotion) {
    return <strong>{formatMoney(price.finalLineTotalCents)}</strong>;
  }

  return (
    <span className="price-stack checkout-line-price">
      <span className="price-before">
        {formatMoney(price.originalLineTotalCents)}
      </span>
      <strong className="price-final">
        {formatMoney(price.finalLineTotalCents)}
      </strong>
    </span>
  );
}

function cashTrustMessageForState(cashTrust: CustomerCashTrustState) {
  if (cashTrust.cashEnabled) {
    return "Pago en efectivo disponible.";
  }

  const remaining = Math.max(cashTrust.ordersRemaining, 0);
  if (cashTrust.status === "BLOCKED_INCIDENT") {
    return `Completa ${remaining} pedidos con tarjeta sin incidencias para recuperar efectivo.`;
  }

  return `Completa ${remaining} pedidos con tarjeta sin incidencias para activar efectivo.`;
}

function normalizeComparableText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}
