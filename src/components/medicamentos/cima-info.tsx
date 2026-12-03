"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CimaFicha } from "@/components/medicamentos/cima-ficha";
import { fichaCimaGuardado } from "@/actions/cima";
import { Loader2 } from "lucide-react";

interface CimaInfoProps {
  cn: string | null;
  nregistro: string | null;
}

/**
 * Información oficial (CIMA) de un medicamento del botiquín, consultada al
 * momento: avisos al día (problemas de suministro…) y enlaces al prospecto.
 * No se muestra si el medicamento no tiene C.N. ni nº de registro.
 */
export function CimaInfo({ cn, nregistro }: CimaInfoProps) {
  const { data, isLoading } = useQuery({
    queryKey: ["cima", cn, nregistro],
    queryFn: () => fichaCimaGuardado({ cn, nregistro }),
    enabled: !!(cn || nregistro),
    staleTime: 60 * 60 * 1000,
  });

  if (!cn && !nregistro) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Información oficial (CIMA)</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : !data ? null : data.ok && data.datos ? (
          <CimaFicha ficha={data.datos} />
        ) : (
          <p className="text-sm text-destructive">
            {data.ok ? "Sin datos en CIMA." : data.error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
