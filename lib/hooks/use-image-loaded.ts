import { useEffect, useRef, useState } from "react";

/**
 * Backs every card's onLoad-gated image fade-in (skeleton → opacity-100).
 * `onLoad` alone has a well-documented React/<img> race: if the browser
 * already has the image in its disk cache and paints it synchronously
 * before this component's effect runs, the native `load` event has
 * already fired and is gone by the time onLoad is attached — `loaded`
 * would then stay false forever, leaving the photo stuck invisible
 * behind its skeleton for a repeat visit or back-navigation. Checking
 * `img.complete` on mount catches exactly that case as a fallback.
 *
 * The same race applies to failures: an image that is blocked or dead
 * (404, CSP, removed file) can fail before hydration, so React's onError
 * never fires. `complete` is also true for a failed image, which used to
 * mark it "loaded" and show the browser's broken-image glyph. A completed
 * image with no decoded pixels is therefore reported as `failed`, so the
 * caller can render its own placeholder instead. SVGs are excluded because
 * an SVG without intrinsic size can legitimately report naturalWidth 0.
 */
function isBrokenImage(img: HTMLImageElement) {
  return img.complete && img.naturalWidth === 0 && !/\.svg(\?|#|$)/i.test(img.currentSrc || img.src);
}

export function useImageLoaded() {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (!img?.complete) return;
    if (isBrokenImage(img)) setFailed(true);
    else setLoaded(true);
  }, []);

  return { loaded, failed, imgRef, onLoad: () => setLoaded(true), onError: () => setFailed(true) };
}

export { isBrokenImage };
