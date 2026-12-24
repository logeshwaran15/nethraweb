import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { fetchCategories, fetchProducts, type Category, type Product } from "./catalog";
import { useDelayedLoading } from "./use-delayed-loading";

type CatalogState = {
  products: Product[];
  categories: Category[];
  loading: boolean;
  error: boolean;
  reload: () => void;
};

// the last catalogue seen, so a returning shopper sees products at once
const CACHE_KEY = "nethras_catalog_v1";

function readCache(): { products: Product[]; categories: Category[] } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
    return Array.isArray(saved?.products) && Array.isArray(saved?.categories) ? saved : null;
  } catch {
    return null;
  }
}

const CatalogContext = createContext<CatalogState | null>(null);

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [cached] = useState(readCache);
  const [products, setProducts] = useState<Product[]>(cached?.products ?? []);
  const [categories, setCategories] = useState<Category[]>(cached?.categories ?? []);
  const [loading, setLoading] = useState(!cached);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    // with a saved copy on screen, the fresh one is fetched quietly
    setLoading(!cached);
    setError(false);
    Promise.all([fetchProducts(), fetchCategories()])
      .then(([p, c]) => {
        setProducts(p);
        setCategories(c);
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ products: p, categories: c }));
        } catch {
          // storage full or blocked: the shop still works, just without the saved copy
        }
      })
      .catch((err) => {
        console.error("Failed to load catalog:", err);
        setError(!cached);
      })
      .finally(() => setLoading(false));
  }, [cached]);

  useEffect(() => {
    load();
  }, [load]);

  // Only surface "loading" to pages once the fetch has genuinely taken a
  // while — fast/cached loads never show a skeleton at all.
  const showLoading = useDelayedLoading(loading);

  return (
    <CatalogContext.Provider
      value={{ products, categories, loading: showLoading, error, reload: load }}
    >
      {children}
    </CatalogContext.Provider>
  );
}

export function useCatalog() {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error("useCatalog must be used inside CatalogProvider");
  return ctx;
}
