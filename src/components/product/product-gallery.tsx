import { component$, isBrowser, useSignal, useTask$, type Signal } from "@qwik.dev/core";
import { LuChevronLeft, LuChevronRight, LuPlay, LuX } from "@qwikest/icons/lucide";
import type { ScreenshotCredit } from "~/screenshot-credit";

/** How many tiles the gallery shows before folding the rest into "+N". */
const MAX_TILES = 5;

/** One thing the gallery shows: a screenshot (a GIF is one too) or a demo video. */
export interface GalleryItem {
  kind: "image" | "video";
  src: string;
  /** Its place among the items of its kind, from 1, and how many there are. */
  no: number;
  of: number;
}

/**
 * An app's screenshots and videos as one list, in the order the page shows
 * them: videos first, as app stores do, since a demo says more than a
 * still. `heroShot`: the first screenshot sits in the page's header, so it
 * stays first and the videos follow it.
 */
export function galleryItems(
  screenshots: readonly string[],
  videos: readonly string[],
  heroShot: boolean,
): GalleryItem[] {
  const images = screenshots.map((src, i): GalleryItem => ({
    kind: "image",
    src,
    no: i + 1,
    of: screenshots.length,
  }));
  const clips = videos.map((src, i): GalleryItem => ({
    kind: "video",
    src,
    no: i + 1,
    of: videos.length,
  }));
  return heroShot ? [...images.slice(0, 1), ...clips, ...images.slice(1)] : [...clips, ...images];
}

/**
 * The full-size viewer for an app's screenshots and videos: a native `<dialog>` (focus
 * trapped, Escape closes it for free) with previous/next buttons and arrow
 * keys. It opens when `index` gets a number and clears it when it closes,
 * so anything on the page can open it: a gallery tile, the header's
 * picture.
 */
export const ScreenshotViewer = component$<{
  items: GalleryItem[];
  appName: string;
  index: Signal<number | undefined>;
}>(({ items, appName, index }) => {
  const dialog = useSignal<HTMLDialogElement>();
  const count = items.length;

  useTask$(({ track }) => {
    const current = track(() => index.value);
    if (!isBrowser || current === undefined) return;
    if (!dialog.value?.open) dialog.value?.showModal();
  });

  const shown = index.value ?? 0;
  const current = index.value === undefined ? undefined : items[shown];
  return (
    <dialog
      ref={dialog}
      class="modal"
      aria-label={`${appName} screenshots`}
      onClose$={() => (index.value = undefined)}
      onKeyDown$={(event) => {
        if (index.value === undefined) return;
        if (event.key === "ArrowRight") index.value = (index.value + 1) % count;
        if (event.key === "ArrowLeft") index.value = (index.value - 1 + count) % count;
      }}
    >
      <div class="modal-box w-auto max-w-[95vw] p-2 flex flex-col items-center gap-2 bg-base-100">
        {/* Nothing while it is closed: a video left there would keep playing. */}
        {current?.kind === "image" && (
          <img
            src={current.src}
            alt={`Screenshot ${current.no} of ${current.of} of ${appName}`}
            class="max-h-[80vh] max-w-full rounded-box object-contain"
          />
        )}
        {current?.kind === "video" && (
          <video
            key={current.src}
            src={current.src}
            controls
            autoplay
            muted
            playsInline
            aria-label={`Video ${current.no} of ${current.of} of ${appName}`}
            class="max-h-[80vh] max-w-full rounded-box"
          >
            <track kind="captions" label="No captions available" />
          </video>
        )}
        <div class="flex items-center gap-3">
          {count > 1 && (
            <button
              type="button"
              class="btn btn-ghost btn-sm btn-square"
              aria-label="Previous screenshot"
              onClick$={() => (index.value = (shown - 1 + count) % count)}
            >
              <LuChevronLeft class="text-lg" />
            </button>
          )}
          <span class="text-sm text-base-content/70" aria-live="polite">
            {shown + 1} / {count}
          </span>
          {count > 1 && (
            <button
              type="button"
              class="btn btn-ghost btn-sm btn-square"
              aria-label="Next screenshot"
              onClick$={() => (index.value = (shown + 1) % count)}
            >
              <LuChevronRight class="text-lg" />
            </button>
          )}
          <form method="dialog">
            <button type="submit" class="btn btn-ghost btn-sm gap-1">
              <LuX class="text-base" />
              Close
            </button>
          </form>
        </div>
      </div>
      {/* Clicking the backdrop closes it too. */}
      <form method="dialog" class="modal-backdrop">
        <button type="submit" aria-label="Close">
          close
        </button>
      </form>
    </dialog>
  );
});

/**
 * The screenshots and videos as tiles of one grid (see `.product-gallery`
 * in global.css), each a button opening the viewer. `from` skips what the
 * page already shows elsewhere (an app's first screenshot sits in its
 * header); the viewer still holds everything, so a tile opens it at its
 * place in the whole list.
 */
export const ProductGallery = component$<{
  items: GalleryItem[];
  appName: string;
  from?: number;
  viewer: Signal<number | undefined>;
}>(({ items, appName, from = 0, viewer }) => {
  const rest = items.slice(from);
  const tiles = rest.slice(0, MAX_TILES);
  const folded = rest.length - tiles.length;
  if (tiles.length === 0) return null;

  return (
    <div class={`product-gallery product-gallery-${tiles.length}`}>
      {tiles.map((item, i) => {
        const position = from + i;
        const last = i === tiles.length - 1 && folded > 0;
        const label =
          item.kind === "video"
            ? `Play video ${item.no} of ${item.of} of ${appName}`
            : `Open screenshot ${item.no} of ${item.of} of ${appName}`;
        return (
          <button
            key={item.src}
            type="button"
            class={[
              "relative overflow-hidden rounded-box border border-base-300 bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-base-content",
              item.kind === "video" ? "cursor-pointer" : "cursor-zoom-in",
            ]}
            aria-label={last ? `${label}, and ${folded} more` : label}
            data-shot
            onClick$={() => (viewer.value = position)}
          >
            {item.kind === "video" ? (
              <>
                {/* Its first frame as the picture; it plays in the viewer. No
                    captions track: a button can't hold one, and nothing
                    plays here. */}
                <video
                  src={item.src}
                  muted
                  playsInline
                  preload="metadata"
                  tabIndex={-1}
                  aria-hidden="true"
                  class="w-full h-full object-cover object-top pointer-events-none"
                />
                {!last && (
                  <span
                    class="absolute inset-0 grid place-items-center bg-neutral/20"
                    aria-hidden="true"
                  >
                    <span class="size-14 rounded-full bg-neutral/80 text-neutral-content text-2xl grid place-items-center pl-1">
                      <LuPlay />
                    </span>
                  </span>
                )}
              </>
            ) : (
              <img
                src={item.src}
                alt=""
                loading="lazy"
                class="w-full h-full object-cover object-top"
              />
            )}
            {last && (
              <span
                class="absolute inset-0 grid place-items-center bg-neutral/70 text-neutral-content text-2xl font-extrabold"
                aria-hidden="true"
              >
                +{folded}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
});

/**
 * Where the screenshots come from, in one quiet line: the place by name,
 * never "the publisher" (a store listing isn't always the developer's
 * own). Pictures an AI model found and nobody has looked at yet say so,
 * with a way to report a wrong one.
 */
export const ScreenshotCreditLine = ({
  credit,
  wrongImageUrl,
  single,
}: {
  credit: ScreenshotCredit;
  wrongImageUrl: string;
  /** The page shows one picture only. */
  single?: boolean;
}) => (
  <>
    {single ? "Screenshot from " : "Screenshots from "}
    {credit.url ? (
      <a href={credit.url} class="link" target="_blank" rel="noopener">
        {credit.place}
      </a>
    ) : (
      credit.place
    )}
    {credit.automatic && (
      <>
        {" · Found automatically · "}
        <a href={wrongImageUrl} class="link">
          Wrong image?
        </a>
      </>
    )}
  </>
);
