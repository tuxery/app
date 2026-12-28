import { component$, isBrowser, useSignal, useTask$, type Signal } from "@qwik.dev/core";
import { LuChevronLeft, LuChevronRight, LuX } from "@qwikest/icons/lucide";
import type { ScreenshotCredit } from "~/screenshot-credit";

/** How many tiles the gallery shows before folding the rest into "+N". */
const MAX_TILES = 5;

/**
 * The full-size viewer for an app's screenshots: a native `<dialog>` (focus
 * trapped, Escape closes it for free) with previous/next buttons and arrow
 * keys. It opens when `index` gets a number and clears it when it closes,
 * so anything on the page can open it: a gallery tile, the header's
 * picture.
 */
export const ScreenshotViewer = component$<{
  screenshots: string[];
  appName: string;
  index: Signal<number | undefined>;
}>(({ screenshots, appName, index }) => {
  const dialog = useSignal<HTMLDialogElement>();
  const count = screenshots.length;

  useTask$(({ track }) => {
    const current = track(() => index.value);
    if (!isBrowser || current === undefined) return;
    if (!dialog.value?.open) dialog.value?.showModal();
  });

  const shown = index.value ?? 0;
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
        <img
          src={screenshots[shown]}
          alt={`Screenshot ${shown + 1} of ${count} of ${appName}`}
          class="max-h-[80vh] max-w-full rounded-box object-contain"
        />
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
 * The screenshots as tiles (see `.product-gallery` in global.css), each a
 * button opening the viewer. `from` skips the pictures the page already
 * shows elsewhere (an app's first one sits in its header); the viewer still
 * holds them all, so a tile's number is its place in the whole set.
 */
export const ProductGallery = component$<{
  screenshots: string[];
  appName: string;
  from?: number;
  viewer: Signal<number | undefined>;
}>(({ screenshots, appName, from = 0, viewer }) => {
  const rest = screenshots.slice(from);
  const tiles = rest.slice(0, MAX_TILES);
  const folded = rest.length - tiles.length;
  if (tiles.length === 0) return null;

  return (
    <div class={`product-gallery product-gallery-${tiles.length}`}>
      {tiles.map((src, i) => {
        const position = from + i;
        const last = i === tiles.length - 1 && folded > 0;
        return (
          <button
            key={src}
            type="button"
            class="relative overflow-hidden rounded-box border border-base-300 bg-base-200 cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-base-content"
            aria-label={
              last
                ? `Open screenshot ${position + 1} of ${screenshots.length} of ${appName}, and ${folded} more`
                : `Open screenshot ${position + 1} of ${screenshots.length} of ${appName}`
            }
            data-shot
            onClick$={() => (viewer.value = position)}
          >
            <img src={src} alt="" loading="lazy" class="w-full h-full object-cover object-top" />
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
