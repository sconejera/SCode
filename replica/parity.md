# Dictamen de paridad

**No evaluada en ejecución.** La matriz contiene 117 requisitos y 117 pruebas especificadas, todas pendientes. Esta cifra mide el inventario inicial, no el porcentaje implementado.

Por cada ID: versión/plataforma/plan/rol/modelo, fixture y huella inicial, escenario, comportamiento original observado, comportamiento de la app, pruebas repetibles, evidencia, diferencias y dictamen. Los tests de contrato pueden usar dobles deterministas en CI; para certificar una integración real se exige prueba real adicional. Comparar salidas estructuradas, estados y efectos; no exigir el mismo texto generado.

Estados: `no`, `partial`, `yes`, `blocked`. Un `yes` exige evidencia original y propia. `blocked` sigue en el total. Los casos propios se reportan por separado porque no son funciones del original. No aplicar un umbral del 80 % a un encargo de igualdad exacta. No fusionar casos de plataformas o perfiles si difieren. Nada da paridad si falta completar el inventario por versión.

**Responsables de la evidencia:** Codex prepara código y casos sin ejecutarlos. La Dot emite el dictamen de auditoría estática posterior a la entrega. Sebastián ejecuta las pruebas y aporta los resultados. No marcar una fila como aprobada solo por auditoría.

| ID | Fuente/observación de referencia | Prueba app | Diferencia | Veredicto |
|---|---|---|---|---|
| Pendiente | Solo documentación | No ejecutada | No medida | Abierto |

## Control de certificación

Aplicar [CONTROL-PARIDAD-Y-SKILLS.md](CONTROL-PARIDAD-Y-SKILLS.md): reportar 108 requisitos de referencia y 9 extensiones propias por separado. El script vendorizado parity.py es diagnóstico, no certificación. No sobrescribir este dictamen con su salida. Los hijos son criterios adicionales del padre; no reducen el inventario original.
