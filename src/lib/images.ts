import type { SyntheticEvent } from "react";

/** Small version of an uploaded photo, for grids and tiles. Other images are returned as is. */
export function thumbUrl(url: string): string {
  return url.replace(/\/uploads\/([\w-]+\.(?:jpe?g|png|webp))$/i, "/api/thumb.php?f=$1");
}

/** onError handler: show the full photo if the small one can't be loaded. */
export function fallBackTo(url: string) {
  return (e: SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.dataset["fallback"]) return;
    img.dataset["fallback"] = "1";
    img.src = url;
  };
}
