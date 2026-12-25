import React, { useCallback, useEffect, useRef, useState } from 'react';

// Lange Liste im eigenen Scrollbereich. Aufgebaut sind nur die Blöcke in der
// Nähe des sichtbaren Bereichs, für die übrigen steht ein Platzhalter in ihrer
// Höhe. Mit allen Zeilen auf einmal kam das iPhone bei einem Stapel von 600
// Karten nicht mehr mit dem Zeichnen nach: Beim schnellen Scrollen blieb die
// Liste leer.

const CHUNK = 12;
/** So weit ober- und unterhalb des sichtbaren Bereichs ist schon aufgebaut. */
const MARGIN_PX = 1500;

interface ChunkedListProps<T> {
  items: T[];
  /** Ein `<li>` je Eintrag, mit `key`. */
  renderItem: (item: T) => React.ReactElement;
  /** Geschätzte Zeilenhöhe, bis echte Zeilen gemessen sind. */
  rowHeight: number;
  className?: string;
  listClassName?: string;
}

const ChunkedList = <T,>({ items, renderItem, rowHeight, className = '', listClassName = '' }: ChunkedListProps<T>) => {
  const root = useRef<HTMLDivElement>(null);
  const observer = useRef<IntersectionObserver | null>(null);
  const nodes = useRef(new Map<number, Element>());
  /** Gemessene Höhe je Block und die daraus gelernte Zeilenhöhe. */
  const heights = useRef(new Map<string, number>());
  const row = useRef(rowHeight);
  const supported = typeof IntersectionObserver !== 'undefined';
  const [near, setNear] = useState<ReadonlySet<number>>(() => new Set([0]));

  useEffect(() => {
    if (!supported) return;
    const seen = new IntersectionObserver(
      (entries) =>
        setNear((before) => {
          const next = new Set(before);
          for (const { target, isIntersecting, boundingClientRect } of entries) {
            const index = Number((target as HTMLElement).dataset.chunk);
            const rows = Number((target as HTMLElement).dataset.rows);
            if (isIntersecting) next.add(index);
            else if (next.delete(index) && boundingClientRect.height > 0) {
              heights.current.set(`${index}:${rows}`, boundingClientRect.height);
              row.current = boundingClientRect.height / rows;
            }
          }
          return next;
        }),
      { root: root.current, rootMargin: `${MARGIN_PX}px 0px` }
    );
    observer.current = seen;
    nodes.current.forEach((node) => seen.observe(node));
    return () => {
      seen.disconnect();
      observer.current = null;
    };
  }, [supported]);

  const attach = useCallback((node: HTMLUListElement | null) => {
    if (!node) return;
    const index = Number(node.dataset.chunk);
    nodes.current.set(index, node);
    observer.current?.observe(node);
    return () => {
      nodes.current.delete(index);
      observer.current?.unobserve(node);
    };
  }, []);

  const chunks = Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) => items.slice(i * CHUNK, (i + 1) * CHUNK));
  return (
    <div ref={root} className={`overflow-y-auto ${className}`}>
      {chunks.map((chunk, index) => {
        const shown = !supported || near.has(index);
        return (
          <ul
            key={index}
            ref={attach}
            data-chunk={index}
            data-rows={chunk.length}
            className={listClassName}
            style={shown ? undefined : { height: heights.current.get(`${index}:${chunk.length}`) ?? chunk.length * row.current }}
          >
            {shown && chunk.map(renderItem)}
          </ul>
        );
      })}
    </div>
  );
};

export default ChunkedList;
