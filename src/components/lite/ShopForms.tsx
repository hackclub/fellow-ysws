"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { saveItemAction, type ItemState } from "@/app/lite/admin/actions";
import { Button, Field, TextArea } from "@/components/ui";
import { formatCoins } from "@/lib/lite/coins";
import { SCREENSHOT_TYPES } from "@/lib/screenshots/upload";

/** A submit button that can't be pressed twice while its form is being sent. */
export function SubmitOnce({ children, pendingLabel, className = "button", testId }: { children: React.ReactNode; pendingLabel: string; className?: string; testId?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} data-testid={testId}>
      {pending ? pendingLabel : children}
    </button>
  );
}

/**
 * The end of checkout: how many to buy, what that comes to, and the button that spends the coins.
 * `max` is the most this buyer can order now (stock, their coins and the cap per order).
 */
export function QuantityBuy({ price, balance, max }: { price: number; balance: number; max: number }) {
  const [quantity, setQuantity] = useState(1);
  const total = price * quantity;
  return (
    <div className="shop-checkout">
      <label className="shop-qty">
        <span>Qty:</span>
        <select name="quantity" value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} data-testid="confirm-quantity">
          {Array.from({ length: max }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {i + 1}
            </option>
          ))}
        </select>
      </label>
      <dl className="shop-totals" aria-live="polite">
        <dt>Order total</dt>
        <dd data-testid="confirm-total">{formatCoins(total)} alt coins</dd>
        <dt>Alt coins left after</dt>
        <dd data-testid="confirm-left">{formatCoins(balance - total)}</dd>
      </dl>
      <SubmitOnce className="shop-buy" pendingLabel="Ordering…">
        Buy for {formatCoins(total)} alt coins
      </SubmitOnce>
    </div>
  );
}

type ItemValues = { id?: string; name: string; description: string; price: string; stock: string };

/** Adds a shop item, or edits one when `item.id` is set. */
export function ItemForm({ item }: { item?: ItemValues }) {
  const [state, action, pending] = useActionState<ItemState, FormData>(saveItemAction, null);
  const [v, setV] = useState<ItemValues>(item ?? { name: "", description: "", price: "", stock: "" });
  const errors = state?.errors ?? {};
  const text = (key: "name" | "description" | "price" | "stock") => ({
    name: key,
    value: v[key],
    onChange: (e: { target: { value: string } }) => setV((prev) => ({ ...prev, [key]: e.target.value })),
    error: errors[key],
  });
  return (
    <form action={action} className="stack" noValidate>
      {item?.id && <input type="hidden" name="id" value={item.id} />}
      <Field label="Item name" {...text("name")} />
      <TextArea label="Description" {...text("description")} />
      <Field label="Price in alt coins" inputMode="decimal" placeholder="25" {...text("price")} />
      <Field label="How many are left" inputMode="numeric" hint="leave blank for unlimited." {...text("stock")} />
      <Field label="Picture" name="screenshot" type="file" accept={SCREENSHOT_TYPES} hint={item?.id ? "leave empty to keep the current picture." : "optional."} error={errors.picture} />
      {errors.form && (
        <p className="field-error" role="alert">
          {errors.form}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : item?.id ? "Save item" : "Add item"}
        </Button>
      </div>
    </form>
  );
}
