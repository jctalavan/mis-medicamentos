"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { CimaFicha } from "@/components/medicamentos/cima-ficha";
import { buscarCima, consultarNregistroCima } from "@/actions/cima";
import type { CodigoLeido } from "@/lib/cima/codigos";
import type {
  FichaCima,
  ResultadoBusquedaCima,
  SugerenciaCima,
} from "@/lib/cima/ficha";
import { Check, Loader2, Search } from "lucide-react";

/** Lo que se aplica al formulario: la sugerencia y, del DataMatrix, la caducidad. */
export interface DatosCima extends SugerenciaCima {
  fecha_caducidad: string | null;
}

interface CimaBuscadorProps {
  /** Editando un medicamento existente (solo se completan campos vacíos). */
  edicion?: boolean;
  onAplicar: (datos: DatosCima) => void;
}

/**
 * Busca en CIMA por código de la caja (C.N., código de barras, DataMatrix;
 * también con un lector de códigos, que "teclea" el código y pulsa Intro)
 * o por nombre, y permite volcar los datos oficiales al formulario.
 */
export function CimaBuscador({ edicion, onAplicar }: CimaBuscadorProps) {
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [lista, setLista] = useState<ResultadoBusquedaCima[] | null>(null);
  const [total, setTotal] = useState(0);
  const [ficha, setFicha] = useState<FichaCima | null>(null);
  const [codigo, setCodigo] = useState<CodigoLeido | null>(null);
  const [aplicado, setAplicado] = useState(false);
  const [pendiente, startTransition] = useTransition();

  const limpiar = () => {
    setError(null);
    setLista(null);
    setFicha(null);
    setCodigo(null);
    setAplicado(false);
  };

  const buscar = () => {
    if (!texto.trim()) return;
    limpiar();
    startTransition(async () => {
      const r = await buscarCima(texto);
      if (!r.ok) return setError(r.error);
      if (r.datos.tipo === "ficha") {
        setFicha(r.datos.consulta.ficha);
        setCodigo(r.datos.consulta.codigo);
      } else if (r.datos.busqueda.total === 0) {
        setError(
          "CIMA no tiene medicamentos con ese nombre. Prueba con menos palabras o con el principio activo.",
        );
      } else {
        setLista(r.datos.busqueda.resultados);
        setTotal(r.datos.busqueda.total);
      }
    });
  };

  const elegir = (nregistro: string) => {
    startTransition(async () => {
      const r = await consultarNregistroCima(nregistro);
      if (!r.ok) return setError(r.error);
      setLista(null);
      setFicha(r.datos);
    });
  };

  const aplicar = () => {
    if (!ficha) return;
    onAplicar({
      ...ficha.sugerencia,
      fecha_caducidad: codigo?.caducidad ?? null,
    });
    setAplicado(true);
  };

  return (
    <div className="space-y-3 rounded-lg border bg-muted/40 p-4">
      <div className="space-y-1">
        <Label htmlFor="cima-buscar">Rellenar con datos oficiales (CIMA)</Label>
        <p className="text-xs text-muted-foreground">
          Escribe o escanea el C.N. de la caja (p. ej. 712729.1), el código de
          barras o el DataMatrix, o busca por nombre.
        </p>
      </div>

      <div className="flex gap-2">
        <Input
          id="cima-buscar"
          value={texto}
          placeholder="C.N., código de barras o nombre"
          autoComplete="off"
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            // Intro busca (los lectores de códigos lo envían al final)
            // en lugar de enviar el formulario.
            if (e.key === "Enter") {
              e.preventDefault();
              buscar();
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          onClick={buscar}
          disabled={pendiente || !texto.trim()}
        >
          {pendiente ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          ) : (
            <Search className="h-4 w-4 shrink-0" />
          )}
          <span className="hidden sm:inline">Buscar</span>
        </Button>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {lista && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">
            {total > lista.length
              ? `${total} resultados; se muestran ${lista.length}. Añade la dosis o el laboratorio para afinar.`
              : "Elige el medicamento:"}
          </p>
          <ul className="divide-y rounded-md border bg-card">
            {lista.map((r) => (
              <li key={r.nregistro}>
                <button
                  type="button"
                  onClick={() => elegir(r.nregistro)}
                  disabled={pendiente}
                  className="w-full px-3 py-2 text-left hover:bg-accent"
                >
                  <span className="block text-sm">{r.nombre}</span>
                  <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {r.laboratorio}
                    {r.receta && <Badge variant="warning">Con receta</Badge>}
                    {r.problemas_suministro && (
                      <Badge variant="danger">Problemas de suministro</Badge>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {ficha && (
        <div className="space-y-3 rounded-md border bg-card p-3">
          <CimaFicha ficha={ficha} />
          {codigo?.caducidad && (
            <p className="text-xs text-muted-foreground">
              Caducidad leída del DataMatrix: {codigo.caducidad}
              {codigo.lote && ` · Lote ${codigo.lote}`}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" size="sm" onClick={aplicar}>
              {edicion
                ? "Vincular y completar campos vacíos"
                : "Usar estos datos"}
            </Button>
            {aplicado && (
              <span className="inline-flex items-center gap-1 text-sm text-emerald-700">
                <Check className="h-4 w-4" />
                Aplicado: revisa el formulario antes de guardar.
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
