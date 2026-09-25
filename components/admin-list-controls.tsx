"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";

import { DensidadDeLaLista } from "@/components/admin-density";

export function useAdminPager<T>(items: T[], pageSize = 12) {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));

  useEffect(() => {
    setPage(1);
  }, [items, pageSize]);

  useEffect(() => {
    setPage((current) => Math.min(Math.max(1, current), totalPages));
  }, [totalPages]);

  const pageItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, page, pageSize]);

  return {
    page,
    pageItems,
    pageSize,
    setPage,
    totalItems: items.length,
    totalPages
  };
}

export function AdminListControls({
  count,
  label,
  onQueryChange,
  page,
  placeholder = "Buscar",
  query,
  setPage,
  showSearch = true,
  totalPages
}: {
  count: number;
  label: string;
  onQueryChange: (value: string) => void;
  page: number;
  placeholder?: string;
  query: string;
  setPage: (page: number) => void;
  showSearch?: boolean;
  totalPages: number;
}) {
  return (
    <div className="admin-list-controls">
      {showSearch ? (
        <label>
          <Search size={15} />
          <input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder={placeholder} />
        </label>
      ) : null}
      {/* La cuenta cambia cuando alguien escribe en el buscador o cambia de filtro, y quien usa un
          lector de pantalla no ve ese cambio: sin region viva, la lista se reordena en silencio.
          `role="status"` lo anuncia sin interrumpir -es un dato, no una alarma- y el numero de
          pagina tiene la suya, porque cambia en otro momento y no arrastra la cuenta consigo. */}
      <span aria-live="polite" role="status">
        {count} {label}
      </span>
      <div>
        <button aria-label="Pagina anterior" disabled={page <= 1} onClick={() => setPage(page - 1)} type="button">
          <ChevronLeft size={15} />
        </button>
        <strong aria-live="polite">{page}/{totalPages}</strong>
        <button aria-label="Pagina siguiente" disabled={page >= totalPages} onClick={() => setPage(page + 1)} type="button">
          <ChevronRight size={15} />
        </button>
      </div>
      {/* La densidad va con los controles de la lista, que es donde molesta o ayuda: no en una
          pantalla de preferencias que nadie visita. La eleccion es una sola para todo el panel y
          se recuerda. */}
      <DensidadDeLaLista />
    </div>
  );
}

export function matchesAdminQuery(query: string, values: Array<string | number | null | undefined>) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  return values.some((value) => String(value ?? "").toLowerCase().includes(normalized));
}
