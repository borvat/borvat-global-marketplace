import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { managedPath, readPhoto } from "@/lib/catalog/seller-photos";
import { cataloguePhoto } from "@/lib/catalog/product-photos";

/** Object URLs are only ever made here for locally decoded bytes or an
 * owner-bound product-image object. Never render a caller-supplied blob URL. */
export function useLocalUrl(bytes?: Blob) {
  const [picture, set] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    if (!bytes) {
      set(undefined);
      return;
    }
    const url = URL.createObjectURL(bytes);
    set({ blob: bytes, url });
    return () => URL.revokeObjectURL(url);
  }, [bytes]);
  return picture && picture.blob === bytes ? picture.url : null;
}
export function useListingPhoto(src: string | null, seller?: string | null, thumb = false) {
  const path = managedPath(src, seller);
  const target = useRef<HTMLSpanElement>(null);
  const [seen, mark] = useState(false);
  useEffect(() => {
    const node = target.current;
    if (!thumb || !path || seen || !node) return;
    if (typeof IntersectionObserver === "undefined") {
      mark(true);
      return;
    }
    const watcher = new IntersectionObserver(
      (events) => {
        if (events.some((e) => e.isIntersecting)) mark(true);
      },
      { rootMargin: "160px" },
    );
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [path, thumb, seen]);
  const q = useQuery({
    queryKey: ["product-photo", path],
    enabled: !!path && (!thumb || seen),
    queryFn: () => readPhoto(supabase, seller!, src!),
    retry: false,
    staleTime: 5 * 60_000,
    gcTime: 30_000,
  });
  const url = useLocalUrl(path ? q.data : undefined);
  return { target, url: path ? url : cataloguePhoto(src), waiting: !!path && !url && !q.isError };
}
