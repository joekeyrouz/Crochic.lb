import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
  ArrowLeft,
  ArrowRight,
  Pause,
  Play,
} from "lucide-react";
import { trpc } from "@/providers/trpc";

export default function CustomGallery() {
  const { data: images, isLoading, error } =
    trpc.customGallery.published.useQuery();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);

  useEffect(() => {
    document.title = "Custom Orders Gallery — CroChic";
  }, []);

  useEffect(() => {
    const motionPreference = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    const updateMotionPreference = () => {
      if (motionPreference.matches) setIsPlaying(false);
    };

    updateMotionPreference();
    motionPreference.addEventListener("change", updateMotionPreference);
    return () =>
      motionPreference.removeEventListener("change", updateMotionPreference);
  }, []);

  useEffect(() => {
    if (images?.length && currentIndex >= images.length) {
      setCurrentIndex(0);
    }
  }, [currentIndex, images]);

  useEffect(() => {
    if (!isPlaying || !images || images.length < 2) return;

    const interval = window.setInterval(() => {
      setCurrentIndex((index) => (index + 1) % images.length);
    }, 5000);

    return () => window.clearInterval(interval);
  }, [images, isPlaying]);

  const currentImage = images?.[currentIndex] ?? images?.[0];
  const showControls = (images?.length ?? 0) > 1;

  const showPrevious = () => {
    if (!images?.length) return;
    setCurrentIndex((index) => (index - 1 + images.length) % images.length);
  };

  const showNext = () => {
    if (!images?.length) return;
    setCurrentIndex((index) => (index + 1) % images.length);
  };

  return (
    <div>
      <section className="bg-crochic-ivory py-16 sm:py-20">
        <div className="container-crochic text-center">
          <p className="eyebrow mb-3">Made just for you</p>
          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl">
            Custom orders
          </h1>
          <p className="mx-auto mt-5 max-w-xl leading-relaxed text-crochic-muted">
            A little inspiration from pieces we have lovingly made by hand.
            Find an idea you adore, then let’s make something special for you.
          </p>
          <Link
            to="/custom-request"
            className="mt-8 inline-flex items-center gap-2 bg-crochic-dark px-7 py-4 text-xs uppercase tracking-[0.18em] text-crochic-cream transition-colors hover:bg-crochic-rose"
          >
            Request Something Similar <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <section className="container-crochic py-14 sm:py-20">
        {isLoading ? (
          <p role="status" className="py-16 text-center text-crochic-muted">
            Gathering inspiration…
          </p>
        ) : error ? (
          <p role="alert" className="py-16 text-center text-red-700">
            The gallery could not be loaded right now. Please try again later.
          </p>
        ) : !images?.length ? (
          <div className="mx-auto max-w-2xl border border-crochic-blush bg-crochic-ivory px-6 py-14 text-center">
            <p className="eyebrow mb-3">A little inspiration is on its way</p>
            <h2 className="font-display text-3xl">
              Let’s dream up something lovely.
            </h2>
            <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-crochic-muted">
              Our custom gallery is being filled with handmade creations. You
              can still tell us what you have in mind.
            </p>
            <Link
              to="/custom-request"
              className="mt-7 inline-block border border-crochic-dark px-7 py-3.5 text-xs uppercase tracking-[0.16em] transition-colors hover:bg-crochic-dark hover:text-crochic-cream"
            >
              Request Something Similar
            </Link>
          </div>
        ) : currentImage ? (
          <div
            className="mx-auto max-w-5xl"
            role="region"
            aria-roledescription="carousel"
            aria-label="Custom order inspiration"
          >
            <div className="grid gap-8 md:grid-cols-[minmax(0,1.15fr)_minmax(16rem,0.85fr)] md:items-center md:gap-12">
              <div className="relative overflow-hidden bg-crochic-blush/20">
                <img
                  key={currentImage.id}
                  src={currentImage.imageUrl}
                  alt={currentImage.title}
                  className="aspect-[4/5] max-h-[42rem] w-full object-cover"
                />
                {showControls && (
                  <>
                    <button
                      type="button"
                      onClick={showPrevious}
                      aria-label="Show previous photo"
                      className="absolute left-3 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-crochic-ivory/90 text-crochic-dark shadow transition-colors hover:bg-white"
                    >
                      <ArrowLeft className="size-5" />
                    </button>
                    <button
                      type="button"
                      onClick={showNext}
                      aria-label="Show next photo"
                      className="absolute right-3 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-crochic-ivory/90 text-crochic-dark shadow transition-colors hover:bg-white"
                    >
                      <ArrowRight className="size-5" />
                    </button>
                  </>
                )}
              </div>

              <div
                aria-live={isPlaying ? "off" : "polite"}
                aria-atomic="true"
              >
                <p className="eyebrow mb-3">Custom inspiration</p>
                <p className="mb-3 text-xs uppercase tracking-[0.16em] text-crochic-muted">
                  {currentIndex + 1} / {images.length}
                </p>
                <h2 className="font-display text-3xl sm:text-4xl">
                  {currentImage.title}
                </h2>
                {currentImage.description && (
                  <p className="mt-4 whitespace-pre-wrap leading-relaxed text-crochic-muted">
                    {currentImage.description}
                  </p>
                )}
                <Link
                  to="/custom-request"
                  className="mt-8 inline-flex items-center gap-2 bg-crochic-dark px-7 py-4 text-xs uppercase tracking-[0.16em] text-crochic-cream transition-colors hover:bg-crochic-rose"
                >
                  Request Something Similar
                  <ArrowRight className="size-4" />
                </Link>

                {showControls && (
                  <div className="mt-8 flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setIsPlaying((playing) => !playing)}
                      aria-label={
                        isPlaying ? "Pause slideshow" : "Play slideshow"
                      }
                      className="inline-flex items-center gap-2 border border-crochic-blush px-4 py-2.5 text-xs uppercase tracking-[0.12em] text-crochic-dark transition-colors hover:border-crochic-rose hover:text-crochic-rose"
                    >
                      {isPlaying ? (
                        <Pause className="size-4" />
                      ) : (
                        <Play className="size-4" />
                      )}
                      {isPlaying ? "Pause" : "Play"}
                    </button>
                    <div
                      role="group"
                      className="flex items-center gap-2"
                      aria-label="Choose a photo"
                    >
                      {images.map((image, index) => (
                        <button
                          key={image.id}
                          type="button"
                          onClick={() => setCurrentIndex(index)}
                          aria-label={`Show photo ${index + 1}: ${image.title}`}
                          aria-current={
                            index === currentIndex ? "true" : undefined
                          }
                          className={`size-2.5 rounded-full transition-colors ${
                            index === currentIndex
                              ? "bg-crochic-rose"
                              : "bg-crochic-blush hover:bg-crochic-rose/60"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {images && images.length > 0 && (
        <section className="bg-crochic-ivory py-14">
          <div className="container-crochic text-center">
            <h2 className="font-display text-3xl sm:text-4xl">
              Have an idea of your own?
            </h2>
            <Link
              to="/custom-request"
              className="mt-6 inline-flex items-center gap-2 bg-crochic-rose px-7 py-4 text-xs uppercase tracking-[0.18em] text-white transition-colors hover:bg-crochic-dark"
            >
              Request Something Similar <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
