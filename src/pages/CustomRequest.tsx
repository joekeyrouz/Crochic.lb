import { useEffect, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Link } from "react-router";
import { trpc } from "@/providers/trpc-client";
import { useAuth } from "@/hooks/useAuth";

function discardRequestImage(photoKey: string) {
  void fetch("/api/custom-request-images", {
    method: "DELETE",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ photoKey }),
  })
    .then((response) => {
      if (!response.ok) {
        console.error(
          "Could not clean up an unused custom-request image:",
          response.status,
        );
      }
    })
    .catch((error: unknown) => {
      console.error(
        "Could not clean up an unused custom-request image:",
        error,
      );
    });
}

export default function CustomRequest() {
  const { user, isLoading: authLoading } = useAuth({
    redirectOnUnauthenticated: true,
  });

  const { data: requests, isLoading: requestsLoading } =
    trpc.customRequest.myRequests.useQuery(undefined, {
      enabled: !!user,
    });

  const [description, setDescription] = useState("");
  const [preferredColor, setPreferredColor] = useState("");
  const [preferredSize, setPreferredSize] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!photo) {
      setPhotoPreview(null);
      return;
    }

    const previewUrl = URL.createObjectURL(photo);
    setPhotoPreview(previewUrl);

    return () => URL.revokeObjectURL(previewUrl);
  }, [photo]);

  const utils = trpc.useUtils();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const submitRequest = trpc.customRequest.submit.useMutation({
    onSuccess: async () => {
      setDescription("");
      setPreferredColor("");
      setPreferredSize("");
      setQuantity("1");
      setPhoto(null);

      if (fileInput.current) {
        fileInput.current.value = "";
      }

      await utils.customRequest.myRequests.invalidate();
    },
  });

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!photo || isSubmitting) return;

    setSubmitError("");

    if (photo.size > 5 * 1024 * 1024) {
      setSubmitError("Your image must be 5 MB or smaller.");
      return;
    }

    setIsSubmitting(true);

    let uploadedPhotoKey: string | null = null;
    try {
      const formData = new FormData();
      formData.append("image", photo);

      const response = await fetch("/api/custom-request-images", {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      const result: { photoKey?: string; error?: string } =
        await response.json();

      if (!response.ok || !result.photoKey) {
        throw new Error(result.error || "Image upload failed.");
      }

      uploadedPhotoKey = result.photoKey;
      await submitRequest.mutateAsync({
        description: description.trim(),
        preferredColor: preferredColor.trim() || undefined,
        preferredSize: preferredSize.trim() || undefined,
        quantity: Number(quantity),
        photoKey: result.photoKey,
      });
      uploadedPhotoKey = null;
    } catch (error) {
      if (uploadedPhotoKey) {
        discardRequestImage(uploadedPhotoKey);
      }
      setSubmitError(
        error instanceof Error
          ? error.message
          : "Could not submit your request.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (authLoading || !user) {
    return <div className="container py-16 text-center">Loading...</div>;
  }

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
      <h1 className="font-display text-4xl mb-3">Create Something Custom</h1>
      <p className="text-crochic-muted mb-10">
        Share your inspiration and tell us what you'd love us to crochet.
      </p>

      <div className="bg-crochic-ivory border border-crochic-blush p-6 md:p-8">
        <h2 className="font-display text-2xl mb-6">Your Custom Request</h2>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-sm mb-2">Inspiration Photo *</label>

            <input
              ref={fileInput}
              id="custom-request-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              aria-label="Choose inspiration image from device"
              onChange={(e) => setPhoto(e.target.files?.[0] || null)}
            />

            <div className="mb-3">
              <button
                type="button"
                className="flex items-center gap-2 bg-crochic-dark text-crochic-cream px-5 py-3 text-xs uppercase tracking-[0.14em] hover:bg-crochic-rose transition-colors disabled:opacity-60"
                onClick={() => fileInput.current?.click()}
                disabled={isSubmitting || submitRequest.isPending}
              >
                <ImagePlus className="w-4 h-4" />
                {isSubmitting
                  ? "Uploading…"
                  : photo
                    ? "Change image"
                    : "Add image from device"}
              </button>

              <p className="mt-2 text-xs text-crochic-muted">
                JPEG, PNG, WebP, or GIF; maximum 5 MB.
              </p>
            </div>

            {photoPreview && (
              <div className="mt-3 flex items-start gap-4">
                <img
                  src={photoPreview}
                  alt="Selected inspiration"
                  className="w-24 h-24 object-cover border border-crochic-blush"
                />

                <div className="min-w-0">
                  <p className="text-sm break-all">{photo?.name}</p>

                  <button
                    type="button"
                    onClick={() => {
                      setPhoto(null);
                      if (fileInput.current) {
                        fileInput.current.value = "";
                      }
                    }}
                    className="mt-2 text-xs text-crochic-rose underline"
                  >
                    Remove image
                  </button>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm mb-2">Describe Your Design *</label>
            <textarea
              required
              minLength={10}
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={5}
              placeholder="Tell us what you'd like us to create..."
              className="w-full bg-crochic-cream border border-crochic-blush p-3 text-sm"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm mb-2">Preferred Color</label>
              <input
                value={preferredColor}
                onChange={(e) => setPreferredColor(e.target.value)}
                maxLength={120}
                placeholder="e.g. Cream and beige"
                className="w-full bg-crochic-cream border border-crochic-blush p-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm mb-2">Preferred Size</label>
              <input
                value={preferredSize}
                onChange={(e) => setPreferredSize(e.target.value)}
                maxLength={120}
                placeholder="e.g. Medium"
                className="w-full bg-crochic-cream border border-crochic-blush p-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm mb-2">Quantity</label>
            <input
              type="number"
              min="1"
              max="20"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full sm:w-32 bg-crochic-cream border border-crochic-blush p-3 text-sm"
            />
          </div>

          <p className="text-sm text-crochic-muted">
            We'll review your request and let you know the price before you
            decide whether to order.
          </p>

          {submitError && <p className="text-sm text-red-600">{submitError}</p>}

          <button
            type="submit"
            disabled={
              !photo ||
              description.trim().length < 10 ||
              isSubmitting ||
              submitRequest.isPending
            }
            className="bg-crochic-rose text-white px-8 py-3 text-sm uppercase tracking-wider disabled:opacity-50"
          >
            {isSubmitting ? "Submitting..." : "Submit Custom Request"}
          </button>
        </form>
      </div>

      <section className="mt-16">
        <h2 className="font-display text-3xl mb-6">My Custom Requests</h2>

        {requestsLoading ? (
          <p className="text-crochic-muted">Loading your requests...</p>
        ) : !requests?.length ? (
          <p className="text-crochic-muted italic">
            You haven't submitted a custom request yet.
          </p>
        ) : (
          <div className="space-y-6">
            {requests.map((request) => (
              <div
                key={request.id}
                className="bg-crochic-ivory border border-crochic-blush p-6"
              >
                <p className="font-medium">Request #{request.id}</p>

                <p className="text-sm text-crochic-muted mt-2">
                  Status: {request.status}
                </p>

                <p className="mt-3 whitespace-pre-wrap">
                  {request.description}
                </p>

                {request.quotedPrice && (
                  <p className="mt-3 font-medium">
                    Price: {request.quotedPrice}
                  </p>
                )}

                {request.estimatedDays && (
                  <p className="text-sm text-crochic-muted mt-1">
                    Estimated completion: {request.estimatedDays} days
                  </p>
                )}

                {request.status === "accepted" && (
                  <div className="mt-4">
                    <p className="text-sm text-crochic-rose mb-3">
                      Your request has been accepted!
                    </p>
                    <Link
                      to={`/custom-request/checkout/${request.id}`}
                      className="inline-block bg-crochic-dark text-crochic-cream px-6 py-3 text-xs uppercase tracking-[0.18em] hover:bg-crochic-rose transition-colors"
                    >
                      Order Now
                    </Link>
                  </div>
                )}

                {request.status === "rejected" && (
                  <p className="text-sm text-red-600 mt-3">
                    Unfortunately, this request was declined.
                  </p>
                )}

                {request.photoUrl && (
                  <img
                    src={request.photoUrl}
                    alt="Your inspiration"
                    className="w-32 h-32 object-cover mt-4"
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="mt-10 text-sm text-crochic-muted">
        Want to discuss your design?{" "}
        <Link to="/contact" className="text-crochic-rose underline">
          Contact us
        </Link>
      </p>
    </div>
  );
}
