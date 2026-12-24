import { useEffect, useState } from "react";

/**
 * Shows a long list a screenful at a time. Put `moreRef` on an element after the
 * list; the next batch appears as the shopper scrolls near it.
 */
export function useBatched<T>(list: T[], resetKey: string, size = 24) {
  const [count, setCount] = useState(size);
  const [sentinel, moreRef] = useState<HTMLDivElement | null>(null);

  useEffect(() => setCount(size), [resetKey, size]);

  useEffect(() => {
    if (!sentinel || count >= list.length) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setCount((c) => c + size);
      },
      { rootMargin: "1800px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [sentinel, count, list.length, size]);

  return { visible: list.slice(0, count), moreRef };
}
