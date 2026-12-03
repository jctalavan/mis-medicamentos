import { Badge } from "@/components/ui/badge";
import { avisosFicha, type FichaCima } from "@/lib/cima/ficha";
import { ExternalLink, FileText } from "lucide-react";

const enlace =
  "inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline";

/** Resumen de la ficha oficial de CIMA, con avisos y enlaces al prospecto. */
export function CimaFicha({ ficha }: { ficha: FichaCima }) {
  const avisos = avisosFicha(ficha);
  const principio = ficha.sugerencia.principio_activo;

  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        {ficha.fotos.caja && (
          // Miniatura servida por CIMA; no pasa por next/image.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={ficha.fotos.caja}
            alt="Caja del medicamento"
            className="h-16 w-16 shrink-0 rounded-md border bg-white object-contain"
          />
        )}
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-semibold leading-snug break-words">
            {ficha.nombre}
          </p>
          {principio && (
            <p className="text-sm text-muted-foreground">{principio}</p>
          )}
          {ficha.laboratorio && (
            <p className="text-xs text-muted-foreground">{ficha.laboratorio}</p>
          )}
          {ficha.presentacion && (
            <p className="text-xs text-muted-foreground">
              Envase: {ficha.presentacion.nombre.split(/,\s+(?=\d)/).pop()} ·
              C.N. {ficha.presentacion.cn}
            </p>
          )}
        </div>
      </div>

      {avisos.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {avisos.map((a) => (
            <Badge key={a.texto} variant={a.grave ? "danger" : "warning"}>
              {a.texto}
            </Badge>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-x-4">
        {ficha.prospecto?.pdf && (
          <a
            href={ficha.prospecto.pdf}
            target="_blank"
            rel="noreferrer"
            className={enlace}
          >
            <FileText className="h-4 w-4 shrink-0" />
            Prospecto (PDF)
          </a>
        )}
        {ficha.prospecto?.html && (
          <a
            href={ficha.prospecto.html}
            target="_blank"
            rel="noreferrer"
            className={enlace}
          >
            <FileText className="h-4 w-4 shrink-0" />
            Prospecto (web)
          </a>
        )}
        {ficha.ficha_tecnica?.pdf && (
          <a
            href={ficha.ficha_tecnica.pdf}
            target="_blank"
            rel="noreferrer"
            className={enlace}
          >
            <FileText className="h-4 w-4 shrink-0" />
            Ficha técnica
          </a>
        )}
        <a
          href={ficha.url_cima}
          target="_blank"
          rel="noreferrer"
          className={enlace}
        >
          <ExternalLink className="h-4 w-4 shrink-0" />
          Ver en CIMA
        </a>
      </div>
    </div>
  );
}
