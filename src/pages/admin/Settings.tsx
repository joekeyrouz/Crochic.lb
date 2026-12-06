import { useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { trpc } from "@/providers/trpc-client";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

const FIELDS: { key: string; label: string; hint?: string }[] = [
  { key: "brand_name", label: "Brand name" },
  { key: "tagline", label: "Tagline" },
  { key: "announcement", label: "Announcement bar" },
  { key: "currency", label: "Currency", hint: "e.g. USD" },
  {
    key: "whatsapp_number",
    label: "WhatsApp number",
    hint: "Digits with country code",
  },
  { key: "instagram_url", label: "Instagram URL" },
  { key: "store_email", label: "Store email" },
  { key: "delivery_fee", label: "Delivery fee" },
  { key: "delivery_message", label: "Delivery message" },
];

export default function AdminSettings() {
  const utils = trpc.useUtils();
  const { data: settings } = trpc.admin.settings.useQuery();
  const [formEdits, setFormEdits] = useState<Record<string, string> | null>(
    null,
  );
  const form = formEdits ?? settings ?? {};
  const deliveryEnabled = form.delivery_enabled === "true";
  const [alert, setAlert] = useState<{
    variant: "success" | "destructive";
    title: string;
    message: string;
  } | null>(null);

  const save = trpc.admin.saveSettings.useMutation({
    onSuccess: async () => {
      await utils.admin.settings.invalidate();
      utils.shop.settings.invalidate();
      setFormEdits(null);
      setAlert({
        variant: "success",
        title: "Settings Saved",
        message: "Settings saved — the boutique is updated.",
      });
    },
    onError: (e) =>
      setAlert({
        variant: "destructive",
        title: "Save Failed",
        message: e.message,
      }),
  });

  const input =
    "w-full bg-crochic-cream border border-crochic-blush px-4 py-3 text-sm focus:outline-none focus:border-crochic-rose";

  return (
    <div className="max-w-2xl">
      <h1 className="font-display text-4xl mb-8">Settings</h1>

      {alert && (
        <div className="mb-6">
          <Alert variant={alert.variant} className="relative pr-10">
            {alert.variant === "success" ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <AlertCircle className="w-4 h-4" />
            )}
            <AlertTitle>{alert.title}</AlertTitle>
            <AlertDescription>{alert.message}</AlertDescription>
            <button
              type="button"
              onClick={() => setAlert(null)}
              className="absolute top-3 right-3 p-1 text-muted-foreground hover:text-foreground rounded-sm"
              aria-label="Dismiss alert"
            >
              <X className="w-4 h-4" />
            </button>
          </Alert>
        </div>
      )}
      <div className="bg-crochic-ivory border border-crochic-blush p-6 space-y-5">
        {FIELDS.map((f) => (
          <div key={f.key}>
            <label
              className="block text-[11px] uppercase tracking-[0.16em] text-crochic-muted mb-2"
              htmlFor={f.key}
            >
              {f.label}
            </label>
            <input
              id={f.key}
              className={input}
              value={form[f.key] ?? ""}
              disabled={!settings}
              onChange={(e) =>
                setFormEdits({ ...form, [f.key]: e.target.value })
              }
            />
            {f.hint && (
              <p className="text-xs text-crochic-muted mt-1">{f.hint}</p>
            )}
          </div>
        ))}
        <label className="flex items-center gap-3 text-sm cursor-pointer pt-2">
          <input
            type="checkbox"
            className="accent-crochic-rose w-4 h-4"
            checked={deliveryEnabled}
            disabled={!settings}
            onChange={(e) =>
              setFormEdits({
                ...form,
                delivery_enabled: String(e.target.checked),
              })
            }
          />
          Delivery enabled (turn off to mark delivery as unavailable)
        </label>
        <button
          onClick={() =>
            save.mutate({ ...form, delivery_enabled: String(deliveryEnabled) })
          }
          disabled={!settings || save.isPending}
          className="bg-crochic-dark text-crochic-cream px-8 py-3.5 text-xs uppercase tracking-[0.18em] hover:bg-crochic-rose transition-colors disabled:opacity-60"
        >
          {save.isPending ? "Saving…" : "Save settings"}
        </button>
      </div>
    </div>
  );
}
