"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Caja con scroll para tablas anchas del admin.
 *
 * Los `<th>` son `sticky top-0` y eso los deja fijos al hacer scroll DENTRO de la
 * caja. Pero una caja con scroll horizontal no se puede fijar a la página, así
 * que al hacer scroll de la PÁGINA el encabezado se iba con la caja. Para eso,
 * cuando el encabezado real queda tapado por arriba, se muestra una copia fija
 * justo debajo del encabezado del admin (alineada con el scroll horizontal), y
 * los clics en la copia se reenvían al encabezado real (ordenar, seleccionar todo).
 */
export function TableScroll({ className, children }: { className?: string; children: ReactNode }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const floatRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    const floating = floatRef.current;
    if (!box || !floating) return;

    let frame = 0;

    const hide = () => {
      floating.style.display = "none";
    };

    const sync = () => {
      frame = 0;
      const table = box.querySelector("table");
      const thead = table?.querySelector("thead");
      const row = thead?.querySelector("tr");
      if (!table || !thead || !row) return hide();

      const shell = document.querySelector("header");
      const offset = shell && getComputedStyle(shell).position === "sticky" ? shell.getBoundingClientRect().bottom : 0;
      const boxRect = box.getBoundingClientRect();
      const headHeight = thead.getBoundingClientRect().height;

      // Encabezado real todavía visible (arriba de la caja o pegado dentro de ella): sin copia.
      const realTop = row.getBoundingClientRect().top;
      const tableVisibleBelow = boxRect.bottom > offset + headHeight;
      if (realTop >= offset - 1 || !tableVisibleBelow) return hide();

      const ths = Array.from(row.children) as HTMLElement[];
      const widths = ths.map((th) => th.getBoundingClientRect().width);
      const copy = table.cloneNode(false) as HTMLTableElement;
      copy.style.width = `${table.getBoundingClientRect().width}px`;
      copy.style.minWidth = "0";
      copy.style.tableLayout = "fixed";
      copy.style.marginLeft = `${-box.scrollLeft}px`;
      const copyHead = thead.cloneNode(true) as HTMLElement;
      Array.from(copyHead.querySelectorAll("tr:first-child > th")).forEach((th, index) => {
        (th as HTMLElement).style.width = `${widths[index]}px`;
      });
      // Los checkboxes clonados no conservan su estado "checked" ni "indeterminate".
      const realInputs = thead.querySelectorAll("input");
      copyHead.querySelectorAll("input").forEach((input, index) => {
        const real = realInputs[index];
        if (real) {
          input.checked = real.checked;
          input.indeterminate = real.indeterminate;
        }
      });
      copy.appendChild(copyHead);

      floating.style.display = "block";
      floating.style.top = `${offset}px`;
      floating.style.left = `${boxRect.left}px`;
      floating.style.width = `${box.clientWidth}px`;
      floating.replaceChildren(copy);
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(sync);
    };

    const onFloatClick = (event: MouseEvent) => {
      const th = (event.target as HTMLElement).closest("th");
      const copyRow = th?.parentElement;
      const realRow = box.querySelector("thead tr");
      if (!th || !copyRow || !realRow) return;
      const index = Array.from(copyRow.children).indexOf(th);
      const real = realRow.children[index] as HTMLElement | undefined;
      event.preventDefault();
      const control = real?.querySelector<HTMLElement>("button, input, a, [role='button']");
      control?.click();
      setTimeout(schedule, 60);
    };

    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    box.addEventListener("scroll", schedule, { passive: true });
    floating.addEventListener("click", onFloatClick);
    const observer = new MutationObserver(schedule);
    observer.observe(box, { childList: true, subtree: true, attributes: true, characterData: true });
    schedule();

    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      box.removeEventListener("scroll", schedule);
      floating.removeEventListener("click", onFloatClick);
      observer.disconnect();
    };
  }, []);

  return (
    <>
      <div ref={boxRef} className={cn("overflow-auto max-h-[calc(100vh-4.5rem)]", className)}>
        {children}
      </div>
      <div
        ref={floatRef}
        aria-hidden="true"
        style={{ display: "none", position: "fixed", zIndex: 20, overflow: "hidden" }}
        className="text-xs shadow-[0_2px_0_var(--xt-black)]"
      />
    </>
  );
}
