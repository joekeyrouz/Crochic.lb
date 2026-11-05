import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import { formatPrice, useSettings } from "@/lib/shop";

const FIELDS = [
  { name: "name", label: "Full name", type: "text" },
  { name: "email", label: "Email", type: "email" },
  { name: "phone", label: "Phone", type: "tel" },
  { name: "address", label: "Address", type: "text" },
  { name: "city", label: "City", type: "text" },
  { name: "country", label: "Country", type: "text" },
] as const;

export default function CustomRequestCheckout() {
  const { id } = useParams();
  const requestId = Number(id);
  const navigate = useNavigate();
  const { user } = useAuth({ redirectOnUnauthenticated: true });
  const { get } = useSettings();
  const currency = get("currency", "USD");

  const [form, setForm] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");

  const requests = trpc.customRequest.myRequests.useQuery(undefined, {
    enabled: !!user && Number.isInteger(requestId) && requestId > 0,
  });

  const request = requests.data?.find((item) => item.id === requestId);

  useEffect(() => {
    if (user) {
      setForm((previous) => ({
        ...previous,
        name: previous.name || user.name || "",
        email: previous.email || user.email || "",
      }));
    }
  }, [user]);

  const checkout = trpc.shop.checkoutCustomRequest.useMutation({
    onSuccess: (data) => {
      navigate(`/order-success/${data.orderNumber}`, {
        state: {
          total: data.total,
          deliveryMessage: data.deliveryMessage,
        },
      });
    },
    onError: (error) => toast.error(error.message),
  });

  if (requests.isLoading) {
    return (
      <div className="container-crochic py-32 text-center">
        Loading your custom request…
      </div>
    );
  }

  if (!request || request.status !== "accepted" || request.orderId !== null) {
    return (
      <div className="container-crochic py-32 text-center">
        <h1 className="font-display text-3xl mb-4">
          This request is not available for checkout.
        </h1>
        <Link to="/custom-request" className="text-crochic-rose underline">
          Back to custom requests
        </Link>
      </div>
    );
  }

  const unitPrice = Number(request.quotedPrice ?? 0);
  const subtotal = unitPrice * request.quantity;

  return (
    <div className="container-crochic py-10 lg:py-16">
      <Link
        to="/custom-request"
        className="text-xs uppercase tracking-[0.15em] text-crochic-muted"
      >
        ← Back to custom requests
      </Link>

      <h1 className="font-display text-4xl sm:text-5xl mt-6 mb-3">
        Custom Order Checkout
      </h1>
      <p className="text-sm text-crochic-muted italic mb-10">
        Payment: Cash on delivery.
      </p>

      <form
        className="grid lg:grid-cols-[1fr_380px] gap-12"
        onSubmit={(event) => {
          event.preventDefault();

          checkout.mutate({
            requestId,
            customer: {
              name: form.name ?? "",
              email: form.email ?? "",
              phone: form.phone ?? "",
              address: form.address ?? "",
              city: form.city ?? "",
              country: form.country ?? "",
              notes: notes || undefined,
            },
          });
        }}
      >
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 gap-6">
            {FIELDS.map((field) => (
              <div
                key={field.name}
                className={field.name === "address" ? "sm:col-span-2" : ""}
              >
                <label
                  htmlFor={field.name}
                  className="block text-[11px] uppercase tracking-[0.16em] text-crochic-muted mb-2"
                >
                  {field.label}
                </label>
                <input
                  id={field.name}
                  name={field.name}
                  type={field.type}
                  required
                  autoComplete={field.name}
                  value={form[field.name] ?? ""}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      [field.name]: event.target.value,
                    })
                  }
                  className="w-full bg-crochic-ivory border border-crochic-blush px-4 py-3.5 text-sm focus:outline-none focus:border-crochic-rose"
                />
              </div>
            ))}
          </div>

          <div>
            <label
              htmlFor="custom-notes"
              className="block text-[11px] uppercase tracking-[0.16em] text-crochic-muted mb-2"
            >
              Additional notes (optional)
            </label>
            <textarea
              id="custom-notes"
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Any delivery instructions or extra details?"
              className="w-full bg-crochic-ivory border border-crochic-blush px-4 py-3.5 text-sm focus:outline-none focus:border-crochic-rose"
            />
          </div>
        </div>

        <aside className="bg-crochic-ivory border border-crochic-blush p-7 self-start lg:sticky lg:top-28">
          <h2 className="font-display text-2xl mb-6">Your custom order</h2>

          {request.photoUrl && (
            <img
              src={request.photoUrl}
              alt="Custom crochet inspiration"
              className="w-full max-h-64 object-cover mb-5"
            />
          )}

          <p className="text-sm whitespace-pre-wrap mb-4">
            {request.description}
          </p>

          {request.preferredColor && (
            <p className="text-xs text-crochic-muted mb-2">
              Preferred color: {request.preferredColor}
            </p>
          )}

          {request.preferredSize && (
            <p className="text-xs text-crochic-muted mb-2">
              Preferred size: {request.preferredSize}
            </p>
          )}

          <p className="text-xs text-crochic-muted mb-5">
            Quantity: {request.quantity}
          </p>

          <div className="flex justify-between py-3 border-t border-crochic-blush text-sm">
            <span>Price per item</span>
            <span>{formatPrice(unitPrice, currency)}</span>
          </div>

          <div className="flex justify-between py-3 border-t border-crochic-blush font-medium">
            <span>Subtotal</span>
            <span>{formatPrice(subtotal, currency)}</span>
          </div>

          <p className="text-xs text-crochic-muted leading-relaxed">
            Delivery fee will be confirmed based on your location.
          </p>

          <button
            type="submit"
            disabled={checkout.isPending}
            className="mt-5 w-full bg-crochic-dark text-crochic-cream py-4 text-xs uppercase tracking-[0.2em] hover:bg-crochic-rose transition-colors disabled:opacity-60"
          >
            {checkout.isPending
              ? "Placing order…"
              : "Place order — cash on delivery"}
          </button>
        </aside>
      </form>
    </div>
  );
}
