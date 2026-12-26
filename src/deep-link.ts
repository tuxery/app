// Starting an install from the browser, for a link whose success can't be
// read from a click. Snap's own store (canonical/snapcraft.io's
// openDesktop.ts) doesn't use a plain link for `snap://`: a missing handler
// either silently works or silently does nothing. It opens the link in a
// hidden frame and waits for the page to lose focus (the system switching
// to the handler blurs it). Same technique here, same 1.5 s window.

const FRAME_CLASS = "js-deep-link-frame";
const WAIT_MS = 1500;

/** Opens `url` in a hidden frame; resolves `false` when nothing seemed to open. Browser only. */
export function openDeepLinkInFrame(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    document.querySelector(`.${FRAME_CLASS}`)?.remove();
    const frame = document.createElement("iframe");
    frame.className = FRAME_CLASS;
    frame.style.cssText = "position:absolute;top:-9999px;left:-9999px";
    frame.src = url;
    document.body.appendChild(frame);

    let settled = false;
    let timer = 0;
    const finish = (opened: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      resolve(opened);
    };
    const onBlur = () => finish(true);
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") finish(true);
    };
    timer = window.setTimeout(() => finish(false), WAIT_MS);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibilityChange);
  });
}
