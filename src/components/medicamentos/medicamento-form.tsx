"use client";

import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  medicamentoSchema,
  type MedicamentoFormData,
  type MedicamentoFormInput,
  type Medicamento,
  CATEGORIAS,
  UNIDADES,
} from "@/lib/types";
import {
  CimaBuscador,
  type DatosCima,
} from "@/components/medicamentos/cima-buscador";
import { Loader2 } from "lucide-react";
import { format } from "date-fns";

interface MedicamentoFormProps {
  defaultValues?: Partial<Medicamento>;
  onSubmit: (data: MedicamentoFormData) => void;
  isSubmitting?: boolean;
}

export function MedicamentoForm({
  defaultValues,
  onSubmit,
  isSubmitting,
}: MedicamentoFormProps) {
  const {
    register,
    handleSubmit,
    setValue,
    getValues,
    control,
    formState: { errors },
  } = useForm<MedicamentoFormInput, unknown, MedicamentoFormData>({
    resolver: zodResolver(medicamentoSchema),
    defaultValues: {
      nombre: defaultValues?.nombre ?? "",
      principio_activo: defaultValues?.principio_activo ?? "",
      categoria: defaultValues?.categoria ?? "",
      fecha_caducidad: defaultValues?.fecha_caducidad
        ? format(defaultValues.fecha_caducidad, "yyyy-MM-dd")
        : "",
      cantidad: defaultValues?.cantidad ?? 1,
      unidad: defaultValues?.unidad ?? "comprimidos",
      dosis: defaultValues?.dosis ?? "",
      indicaciones: defaultValues?.indicaciones ?? "",
      notas: defaultValues?.notas ?? "",
      cn: defaultValues?.cn ?? "",
      nregistro: defaultValues?.nregistro ?? "",
    },
  });

  const edicion = !!defaultValues?.id;

  // Datos de CIMA: al crear se rellenan todos los que haya; al editar se
  // vincula el C.N./nº de registro y solo se completan los campos vacíos
  // (el stock nunca se toca al editar).
  const aplicarCima = (datos: DatosCima) => {
    const opciones = { shouldDirty: true, shouldValidate: true };
    const poner = (
      campo:
        | "nombre"
        | "principio_activo"
        | "categoria"
        | "unidad"
        | "fecha_caducidad",
      valor: string | null,
    ) => {
      if (valor && (!edicion || !getValues(campo))) {
        setValue(campo, valor, opciones);
      }
    };
    poner("nombre", datos.nombre);
    poner("principio_activo", datos.principio_activo);
    poner("categoria", datos.categoria);
    poner("fecha_caducidad", datos.fecha_caducidad);
    if (!edicion) {
      if (datos.unidad) setValue("unidad", datos.unidad, opciones);
      if (datos.cantidad !== null) {
        setValue("cantidad", datos.cantidad, opciones);
      }
    }
    setValue("cn", datos.cn ?? "", opciones);
    setValue("nregistro", datos.nregistro, opciones);
  };

  // El stock cambia al registrar/borrar tomas en el historial: sincroniza el
  // campo para no sobrescribirlo con un valor antiguo al guardar.
  const cantidadActual = defaultValues?.cantidad;
  useEffect(() => {
    if (cantidadActual !== undefined) setValue("cantidad", cantidadActual);
  }, [cantidadActual, setValue]);

  const categoriaValue = useWatch({ control, name: "categoria" });
  const unidadValue = useWatch({ control, name: "unidad" });

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <CimaBuscador edicion={edicion} onAplicar={aplicarCima} />

      {/* Nombre */}
      <div className="space-y-2">
        <Label htmlFor="nombre">
          Nombre <span className="text-destructive">*</span>
        </Label>
        <Input
          id="nombre"
          placeholder="Ej: Ibuprofeno 600mg"
          {...register("nombre")}
        />
        {errors.nombre && (
          <p className="text-sm text-destructive">{errors.nombre.message}</p>
        )}
      </div>

      {/* Principio activo */}
      <div className="space-y-2">
        <Label htmlFor="principio_activo">Principio activo</Label>
        <Input
          id="principio_activo"
          placeholder="Ej: Ibuprofeno"
          {...register("principio_activo")}
        />
      </div>

      {/* Categoría y Fecha caducidad en grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Categoría</Label>
          <Select
            value={categoriaValue}
            onValueChange={(v) => setValue("categoria", v)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Seleccionar..." />
            </SelectTrigger>
            <SelectContent>
              {CATEGORIAS.map((cat) => (
                <SelectItem key={cat.value} value={cat.value}>
                  {cat.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="fecha_caducidad">Fecha de caducidad</Label>
          <Input
            id="fecha_caducidad"
            type="date"
            {...register("fecha_caducidad")}
          />
        </div>
      </div>

      {/* Cantidad y Unidad en grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="cantidad">Cantidad</Label>
          <Input
            id="cantidad"
            type="number"
            min="0"
            {...register("cantidad")}
          />
          {errors.cantidad && (
            <p className="text-sm text-destructive">
              {errors.cantidad.message}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label>Unidad</Label>
          <Select
            value={unidadValue}
            onValueChange={(v) => setValue("unidad", v)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Seleccionar..." />
            </SelectTrigger>
            <SelectContent>
              {UNIDADES.map((u) => (
                <SelectItem key={u.value} value={u.value}>
                  {u.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Dosis */}
      <div className="space-y-2">
        <Label htmlFor="dosis">Dosis / Posología</Label>
        <Input
          id="dosis"
          placeholder="Ej: 1 comprimido cada 8 horas"
          {...register("dosis")}
        />
      </div>

      {/* Indicaciones */}
      <div className="space-y-2">
        <Label htmlFor="indicaciones">Indicaciones (¿para qué es?)</Label>
        <Textarea
          id="indicaciones"
          placeholder="Ej: Dolor de cabeza, fiebre..."
          {...register("indicaciones")}
        />
      </div>

      {/* Notas */}
      <div className="space-y-2">
        <Label htmlFor="notas">Notas adicionales</Label>
        <Textarea
          id="notas"
          placeholder="Observaciones, precauciones..."
          {...register("notas")}
        />
      </div>

      {/* Códigos de CIMA */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="cn">Código Nacional (C.N.)</Label>
          <Input
            id="cn"
            placeholder="Ej: 712729.1"
            autoComplete="off"
            {...register("cn")}
          />
          {errors.cn && (
            <p className="text-sm text-destructive">{errors.cn.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="nregistro">Nº de registro (CIMA)</Label>
          <Input
            id="nregistro"
            placeholder="Ej: 51347"
            inputMode="numeric"
            autoComplete="off"
            {...register("nregistro")}
          />
          {errors.nregistro && (
            <p className="text-sm text-destructive">
              {errors.nregistro.message}
            </p>
          )}
        </div>
      </div>

      {/* Botón submit */}
      <Button
        type="submit"
        className="w-full sm:w-auto"
        disabled={isSubmitting}
      >
        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {defaultValues?.id ? "Guardar cambios" : "Crear medicamento"}
      </Button>
    </form>
  );
}
