import { useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { trpc } from "@/providers/trpc-client";
import { formatPrice } from "@/lib/shop";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function AdminCustomRequests() {
  const {
    data: requests,
    isLoading,
    error,
  } = trpc.admin.customRequests.useQuery();

  const utils = trpc.useUtils();

  const [alert, setAlert] = useState<{
    variant: "success" | "destructive";
    title: string;
    message: string;
  } | null>(null);

  const [prices, setPrices] = useState<Record<number, string>>({});
  const [days, setDays] = useState<Record<number, string>>({});

  const review = trpc.admin.reviewCustomRequest.useMutation({
    onSuccess: (_, variables) => {
      utils.admin.customRequests.invalidate();
      setAlert({
        variant: "success",
        title: "Request Updated",
        message: `Request #${variables.id} has been ${variables.status}.`,
      });
    },
    onError: (error) => {
      setAlert({
        variant: "destructive",
        title: "Update Failed",
        message: error.message,
      });
    },
  });

  if (isLoading) {
    return <p className="p-8 text-crochic-muted">Loading custom requests...</p>;
  }

  if (error) {
    return <p className="p-8 text-red-600">{error.message}</p>;
  }

  return (
    <div>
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
      <h1 className="font-display text-4xl mb-8">Custom Requests</h1>

      {!requests?.length ? (
        <div className="bg-crochic-ivory border border-crochic-blush p-10 text-center">
          <p className="text-crochic-muted italic">No custom requests yet.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {requests.map((request) => (
            <div
              key={request.id}
              className="bg-crochic-ivory border border-crochic-blush p-6"
            >
              <div className="flex flex-col md:flex-row gap-6">
                <img
                  src={request.photoUrl}
                  alt="Customer inspiration"
                  className="w-full md:w-48 h-48 object-cover"
                />

                <div className="flex-1 space-y-3">
                  <div className="flex flex-wrap justify-between gap-3">
                    <h2 className="font-medium text-lg">
                      Request #{request.id}
                    </h2>
                    <span className="text-xs uppercase tracking-wider bg-crochic-blush px-3 py-1">
                      {request.status}
                    </span>
                  </div>

                  <p className="text-sm">
                    <strong>Customer:</strong>{" "}
                    {request.customer?.name || "Unknown"}
                    {" · "}
                    {request.customer?.email || ""}
                  </p>

                  <p className="text-sm whitespace-pre-wrap">
                    {request.description}
                  </p>

                  <div className="flex flex-wrap gap-4 text-sm text-crochic-muted">
                    {request.preferredColor && (
                      <span>Color: {request.preferredColor}</span>
                    )}
                    {request.preferredSize && (
                      <span>Size: {request.preferredSize}</span>
                    )}
                    <span>Quantity: {request.quantity}</span>
                  </div>

                  <p className="text-xs text-crochic-muted">
                    Submitted:{" "}
                    {new Date(request.createdAt).toLocaleDateString()}
                  </p>

                  {request.quotedPrice && (
                    <p className="font-medium">
                      Price: {formatPrice(request.quotedPrice)}
                    </p>
                  )}
                  {request.status === "pending" && (
                    <div className="border-t border-crochic-blush pt-4 mt-4 space-y-3">
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-sm mb-1">Price</label>
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={prices[request.id] || ""}
                            onChange={(e) =>
                              setPrices((prev) => ({
                                ...prev,
                                [request.id]: e.target.value,
                              }))
                            }
                            placeholder="Enter price"
                            className="w-full bg-crochic-cream border border-crochic-blush px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-sm mb-1">
                            Estimated days (optional)
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="365"
                            step="1"
                            value={days[request.id] || ""}
                            onChange={(e) =>
                              setDays((prev) => ({
                                ...prev,
                                [request.id]: e.target.value,
                              }))
                            }
                            placeholder="e.g. 14"
                            className="w-full bg-crochic-cream border border-crochic-blush px-3 py-2 text-sm"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          disabled={
                            review.isPending ||
                            !prices[request.id] ||
                            Number(prices[request.id]) <= 0
                          }
                          onClick={() =>
                            review.mutate({
                              id: request.id,
                              status: "accepted",
                              quotedPrice: Number(prices[request.id]),
                              estimatedDays: days[request.id]
                                ? Number(days[request.id])
                                : null,
                            })
                          }
                          className="bg-crochic-rose text-white px-5 py-2 text-sm disabled:opacity-50"
                        >
                          Accept Request
                        </button>

                        <button
                          type="button"
                          disabled={review.isPending}
                          onClick={() =>
                            review.mutate({
                              id: request.id,
                              status: "rejected",
                            })
                          }
                          className="border border-red-300 text-red-700 px-5 py-2 text-sm disabled:opacity-50"
                        >
                          Decline Request
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
