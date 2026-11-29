"use client";

import { displayableImage } from "@/lib/displayable-image";
import { useEffect, useState } from "react";

/** The generated client returns a Blob, or bytes when the response has no type. */
export const toBlob = (data: unknown): Blob =>
  data instanceof Blob ? data : new Blob([data as BlobPart]);

/**
 * An object URL for image bytes loaded by a query, made safe first with
 * `displayableImage` (SVGs are cleaned, US-116.2), and revoked when the bytes
 * change or the component unmounts. `type` defaults to the blob's own type;
 * `undrawable` means an SVG with nothing left to draw.
 */
export function useDisplayableImageUrl(
  data: unknown,
  type?: string | null,
): { url: string | null; undrawable: boolean } {
  const [url, setUrl] = useState<string | null>(null);
  const [undrawable, setUndrawable] = useState(false);
  // Object URL lifecycle only; the bytes themselves come from the query.
  useEffect(() => {
    if (!data) return;
    const blob = toBlob(data);
    const mime = type ?? blob.type;
    if (!mime) return;
    let active = true;
    let objectUrl: string | null = null;
    void displayableImage(blob, mime).then((image) => {
      if (!active) return;
      if (!image) {
        setUndrawable(true);
        return;
      }
      objectUrl = URL.createObjectURL(image);
      setUrl(objectUrl);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setUrl(null);
      setUndrawable(false);
    };
  }, [data, type]);
  return { url, undrawable };
}
