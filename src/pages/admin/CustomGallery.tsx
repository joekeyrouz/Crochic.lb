import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Trash2,
  X,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { trpc } from "@/providers/trpc-client";

type GalleryDraft = {
  title: string;
  description: string;
};

function discardGalleryImage(imageKey: string, keepalive = false) {
  void fetch("/api/admin/custom-gallery-images", {
    method: "DELETE",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageKey }),
    keepalive,
  })
    .then((response) => {
      if (!response.ok) {
        console.error(
          "Could not clean up an unused gallery image:",
          response.status,
        );
      }
    })
    .catch((error: unknown) => {
      console.error("Could not clean up an unused gallery image:", error);
    });
}

export default function AdminCustomGallery() {
  const utils = trpc.useUtils();
  const fileInput = useRef<HTMLInputElement>(null);
  const { data: images, isLoading, error } =
    trpc.admin.customGalleryImages.useQuery();
  const [pendingImage, setPendingImage] = useState<{
    imageKey: string;
    previewUrl: string;
  } | null>(null);
  const pendingImageRef = useRef(pendingImage);
  const creatingEntryRef = useRef(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [drafts, setDrafts] = useState<Record<number, GalleryDraft>>({});
  const [alert, setAlert] = useState<{
    variant: "success" | "destructive";
    title: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (images) {
      setDrafts(
        Object.fromEntries(
          images.map((image) => [
            image.id,
            {
              title: image.title,
              description: image.description ?? "",
            },
          ]),
        ),
      );
    }
  }, [images]);

  useEffect(
    () => () => {
      if (pendingImage) URL.revokeObjectURL(pendingImage.previewUrl);
    },
    [pendingImage],
  );

  useEffect(() => {
    pendingImageRef.current = pendingImage;
  }, [pendingImage]);

  useEffect(
    () => () => {
      const image = pendingImageRef.current;
      if (!image || creatingEntryRef.current) return;

      discardGalleryImage(image.imageKey, true);
    },
    [],
  );

  const createImage = trpc.admin.createCustomGalleryImage.useMutation();
  const updateImage = trpc.admin.updateCustomGalleryImage.useMutation();
  const setPublished = trpc.admin.setCustomGalleryImagePublished.useMutation();
  const deleteImage = trpc.admin.deleteCustomGalleryImage.useMutation();
  const isBusy =
    createImage.isPending ||
    updateImage.isPending ||
    setPublished.isPending ||
    deleteImage.isPending;

  const uploadImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      setAlert({
        variant: "destructive",
        title: "Image size not supported",
        message: "Choose an image between 1 byte and 5 MB.",
      });
      event.target.value = "";
      return;
    }

    const formData = new FormData();
    formData.append("image", file);

    try {
      const response = await fetch("/api/admin/custom-gallery-images", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const result: { imageKey?: string; error?: string } =
        await response.json();

      if (!response.ok || !result.imageKey) {
        throw new Error(result.error || "Image upload failed.");
      }

      const previousImage = pendingImageRef.current;
      if (previousImage) {
        discardGalleryImage(previousImage.imageKey);
      }

      const nextImage = {
        imageKey: result.imageKey,
        previewUrl: URL.createObjectURL(file),
      };
      pendingImageRef.current = nextImage;
      setPendingImage(nextImage);
      setAlert({
        variant: "success",
        title: "Image uploaded",
        message: "Add a title and save to create the gallery entry.",
      });
    } catch (uploadError) {
      setAlert({
        variant: "destructive",
        title: "Upload failed",
        message:
          uploadError instanceof Error
            ? uploadError.message
            : "Image upload failed. Please try again.",
      });
    } finally {
      event.target.value = "";
    }
  };

  const createEntry = async () => {
    if (!pendingImage) return;
    creatingEntryRef.current = true;
    try {
      await createImage.mutateAsync({
        imageKey: pendingImage.imageKey,
        title: newTitle,
        description: newDescription.trim() || null,
      });
      await utils.admin.customGalleryImages.invalidate();
      pendingImageRef.current = null;
      setPendingImage(null);
      setNewTitle("");
      setNewDescription("");
      setAlert({
        variant: "success",
        title: "Gallery entry created",
        message: "The image is saved as unpublished until you publish it.",
      });
    } catch (saveError) {
      setAlert({
        variant: "destructive",
        title: "Could not save gallery entry",
        message:
          saveError instanceof Error
            ? saveError.message
            : "Please try again.",
      });
    } finally {
      creatingEntryRef.current = false;
    }
  };

  const saveEntry = async (id: number) => {
    const draft = drafts[id];
    if (!draft) return;
    try {
      await updateImage.mutateAsync({
        id,
        title: draft.title,
        description: draft.description.trim() || null,
      });
      await utils.admin.customGalleryImages.invalidate();
      setAlert({
        variant: "success",
        title: "Changes saved",
        message: "The gallery title and description have been updated.",
      });
    } catch (saveError) {
      setAlert({
        variant: "destructive",
        title: "Update failed",
        message:
          saveError instanceof Error ? saveError.message : "Please try again.",
      });
    }
  };

  const togglePublished = async (id: number, isPublished: boolean) => {
    try {
      await setPublished.mutateAsync({ id, isPublished: !isPublished });
      await utils.admin.customGalleryImages.invalidate();
      await utils.customGallery.published.invalidate();
      setAlert({
        variant: "success",
        title: isPublished ? "Image unpublished" : "Image published",
        message: isPublished
          ? "This photo is no longer visible to visitors."
          : "This photo is now visible in the custom orders gallery.",
      });
    } catch (publishError) {
      setAlert({
        variant: "destructive",
        title: "Publication update failed",
        message:
          publishError instanceof Error
            ? publishError.message
            : "Please try again.",
      });
    }
  };

  const removeEntry = async (id: number, title: string) => {
    if (
      !window.confirm(
        `Permanently delete "${title}" and its stored image? This cannot be undone.`,
      )
    ) {
      return;
    }

    try {
      await deleteImage.mutateAsync({ id });
      await utils.admin.customGalleryImages.invalidate();
      await utils.customGallery.published.invalidate();
      setAlert({
        variant: "success",
        title: "Gallery image deleted",
        message: "The gallery entry and its stored image were removed.",
      });
    } catch (deleteError) {
      await utils.admin.customGalleryImages.invalidate();
      setAlert({
        variant: "destructive",
        title: "Delete failed",
        message:
          deleteError instanceof Error
            ? deleteError.message
            : "Please try again.",
      });
    }
  };

  const inputClass =
    "w-full bg-crochic-cream border border-crochic-blush px-4 py-3 text-sm focus:outline-none focus:border-crochic-rose disabled:opacity-60";
  const labelClass =
    "mb-2 block text-[11px] uppercase tracking-[0.16em] text-crochic-muted";

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-8">
        <p className="eyebrow mb-2">Studio</p>
        <h1 className="font-display text-4xl">Custom Gallery</h1>
        <p className="mt-2 text-sm text-crochic-muted">
          Add CroChic creations for customers to browse. New photos stay
          unpublished until you choose to share them.
        </p>
      </div>

      {alert && (
        <div className="mb-6">
          <Alert variant={alert.variant} className="relative pr-10">
            {alert.variant === "success" ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <AlertCircle className="h-4 w-4" />
            )}
            <AlertTitle>{alert.title}</AlertTitle>
            <AlertDescription>{alert.message}</AlertDescription>
            <button
              type="button"
              onClick={() => setAlert(null)}
              className="absolute right-3 top-3 rounded-sm p-1 text-muted-foreground hover:text-foreground"
              aria-label="Dismiss alert"
            >
              <X className="h-4 w-4" />
            </button>
          </Alert>
        </div>
      )}

      <section className="mb-10 border border-crochic-blush bg-crochic-ivory p-5 sm:p-7">
        <h2 className="mb-5 font-display text-2xl">Add a gallery photo</h2>
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          aria-label="Choose gallery image from device"
          onChange={uploadImage}
        />
        <button
          type="button"
          className="mb-6 flex items-center gap-2 bg-crochic-dark px-5 py-3 text-xs uppercase tracking-[0.14em] text-crochic-cream transition-colors hover:bg-crochic-rose disabled:opacity-60"
          onClick={() => fileInput.current?.click()}
          disabled={isBusy}
        >
          <ImagePlus className="h-4 w-4" />
          {createImage.isPending ? "Saving…" : "Add image from device"}
        </button>
        <p className="-mt-4 mb-6 text-xs text-crochic-muted">
          JPEG, PNG, WebP, or GIF; maximum 5 MB.
        </p>

        {pendingImage && (
          <div className="grid gap-5 sm:grid-cols-[12rem_1fr]">
            <img
              src={pendingImage.previewUrl}
              alt="Preview of the new gallery upload"
              className="aspect-square w-full border border-crochic-blush object-cover"
            />
            <div className="space-y-4">
              <div>
                <label className={labelClass} htmlFor="new-gallery-title">
                  Title
                </label>
                <input
                  id="new-gallery-title"
                  className={inputClass}
                  maxLength={200}
                  value={newTitle}
                  onChange={(event) => setNewTitle(event.target.value)}
                  disabled={isBusy}
                />
              </div>
              <div>
                <label
                  className={labelClass}
                  htmlFor="new-gallery-description"
                >
                  Description (optional)
                </label>
                <textarea
                  id="new-gallery-description"
                  className={inputClass}
                  rows={3}
                  maxLength={5000}
                  value={newDescription}
                  onChange={(event) => setNewDescription(event.target.value)}
                  disabled={isBusy}
                />
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={createEntry}
                  disabled={isBusy || !newTitle.trim()}
                  className="bg-crochic-rose px-5 py-3 text-xs uppercase tracking-[0.14em] text-white transition-colors hover:bg-crochic-dark disabled:opacity-60"
                >
                  Save photo
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setPendingImage(null);
                    setNewTitle("");
                    setNewDescription("");
                  }}
                  className="border border-crochic-blush px-5 py-3 text-xs uppercase tracking-[0.14em] text-crochic-dark hover:bg-crochic-blush/30 disabled:opacity-60"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-5 font-display text-2xl">Gallery photos</h2>
        {isLoading ? (
          <p role="status" className="py-8 text-sm text-crochic-muted">
            Loading gallery photos…
          </p>
        ) : error ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Gallery could not be loaded</AlertTitle>
            <AlertDescription>{error.message}</AlertDescription>
          </Alert>
        ) : !images?.length ? (
          <div className="border border-crochic-blush bg-crochic-ivory p-10 text-center">
            <p className="font-display text-xl italic text-crochic-muted">
              Your custom gallery is ready for its first photo.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {images.map((image) => {
              const draft = drafts[image.id] ?? {
                title: image.title,
                description: image.description ?? "",
              };

              return (
                <article
                  key={image.id}
                  className="overflow-hidden border border-crochic-blush bg-crochic-ivory"
                >
                  <img
                    src={image.imageUrl}
                    alt={draft.title || image.title}
                    className="aspect-[4/3] w-full bg-crochic-blush/20 object-cover"
                    loading="lazy"
                  />
                  <div className="space-y-4 p-5">
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className={`text-[10px] uppercase tracking-[0.16em] ${
                          image.isPublished
                            ? "text-green-700"
                            : "text-crochic-muted"
                        }`}
                      >
                        {image.isPublished ? "Published" : "Unpublished"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          togglePublished(image.id, image.isPublished)
                        }
                        disabled={isBusy}
                        className="text-xs text-crochic-rose underline underline-offset-4 disabled:opacity-50"
                      >
                        {image.isPublished ? "Unpublish" : "Publish"}
                      </button>
                    </div>
                    <div>
                      <label
                        className={labelClass}
                        htmlFor={`gallery-title-${image.id}`}
                      >
                        Title
                      </label>
                      <input
                        id={`gallery-title-${image.id}`}
                        className={inputClass}
                        maxLength={200}
                        value={draft.title}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [image.id]: {
                              ...draft,
                              title: event.target.value,
                            },
                          }))
                        }
                        disabled={isBusy}
                      />
                    </div>
                    <div>
                      <label
                        className={labelClass}
                        htmlFor={`gallery-description-${image.id}`}
                      >
                        Description (optional)
                      </label>
                      <textarea
                        id={`gallery-description-${image.id}`}
                        className={inputClass}
                        rows={3}
                        maxLength={5000}
                        value={draft.description}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [image.id]: {
                              ...draft,
                              description: event.target.value,
                            },
                          }))
                        }
                        disabled={isBusy}
                      />
                    </div>
                    <div className="flex flex-wrap justify-between gap-3 border-t border-crochic-blush pt-4">
                      <button
                        type="button"
                        onClick={() => saveEntry(image.id)}
                        disabled={isBusy || !draft.title.trim()}
                        className="bg-crochic-dark px-4 py-2.5 text-xs uppercase tracking-[0.12em] text-crochic-cream hover:bg-crochic-rose disabled:opacity-50"
                      >
                        Save changes
                      </button>
                      <button
                        type="button"
                        onClick={() => removeEntry(image.id, image.title)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-2 px-2 py-2.5 text-xs text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete photo
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
