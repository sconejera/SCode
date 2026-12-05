# Control normativo de skills y paridad
Complemento de AGENTS.md. Aplica a la construcción de SCode; no modifica las seis skills vendorizadas ni limita la futura compatibilidad del producto con skills originales. En conflicto prevalecen las decisiones explícitas del usuario, AGENTS.md, INSTRUCCIONES.md y los contratos de SCode sobre plantillas genéricas de las skills. No se concede autorización nueva.

## Adaptación de las seis skills al flujo de trabajo
| Skill | Uso autorizado en SCode | Instrucciones genéricas que no se aplican al encargo |
|---|---|---|
| replica-recon | ampliar inventario y fuentes, crear hijos trazados | no recortar alcance, no reemplazar matriz ni quitar filas con skip |
| replica-architect | desarrollar contratos y schema sobre stack fijado | no sustituir Bun/SQLite y Desktop opcional por su plantilla web/servicios |
| replica-design | tokens y componentes propios, estados y accesibilidad | no imponer Tailwind, Storybook u otra tecnología sin aprobación |
| replica-build | implementar solo bloque autorizado y preparar pruebas | no marcar yes por haber escrito código; no ejecutar pruebas de producto; fixtures solo de ensayo, no producto simulado |
| replica-test | preparar pruebas y comandos para Sebastián | no instalar herramientas, ejecutar test ni conducir pruebas del producto por cuenta propia |
| replica-diff | herramientas auxiliares de diagnóstico, revisión por la Dot | no usar umbral 80%, ponderación de UI, skip o crédito parcial como certificación; no sobrescribir parity.md con reporte genérico |

La skill replica-skill externa se conserva como referencia metodológica y las seis copias vendorizadas como insumos; no invocar las cinco skills adicionales que no están instaladas como si existieran. MegaCave, Ponytail FULL, Token Efficiency y RTK se resuelven según AGENTS.md. El orquestador del producto SCode es distinto de los roles de construcción del repositorio.

## Regla de certificación
Inventario histórico: 117 padres (F001–F117) y 117 T, 108 referencias y 9 extensiones F098/F099/F111–F117. No retirar ni renumerar. Hijos D-* y F023.x/F064.x son pruebas adicionales, no sustituyen padres; futuras variantes se agregan separadamente con trazabilidad. Paridad estricta = referencias con yes verificado / 108; extensiones = propias con yes verificado / 9. Mostrar no/partial/blocked y no evaluado por separado. 100% exige inventario atomizado por perfil, resultados comparables y ninguna variante exigible pendiente. Un número de UI jamás cambia el numerador. Todo resultado de producto exige versión/perfil, fixture, referencia, salida réplica, auditoría Dot, evidencia de prueba de Sebastián y commit. No usar un 403 o catálogo como resultado de producto.
Un yes exige prueba de todos los hijos aplicables; no basta código, captura, salida sintética ni auditoría. Para extensiones propias se usa contrato esperado en vez de función inexistente en original, con evidencia de prueba real cuando corresponda. Si cambia código/entorno/contrato que afecta resultado, invalidar evidencia y reabrir.
La herramienta vendorizada parity.py se conserva intacta; no es certificador SCode. Reconoce una convención original=no en vez de extension, permite skip, suma partial y pondera layout. Su salida solo es diagnóstico auxiliar y no debe escribir replica/parity.md.

## Validador documental: criterios pendientes de implementar/probar
El script actual comprueba estructura y vínculos, no es certificador. Siguiente mejora documental propuesta: comparar campos históricos inmutables con commit df013ceb4b91ab5e381173222b6fb8f536165fa4 (no hash completo de columnas mutables); asegurar clasificación correcta, URLs, correspondencia T/F, fuentes y padres de hijos; distinguir inventario base de futuras ampliaciones. Rechazar yes si caso y delta no tienen resultados, veredicto aprobado, evidencia y auditoría trazables; definir schema de evidencia y verificar referencias concretas. Añadir casos negativos de borrado/duplicado, cambio simultáneo de textos, extensión mal clasificada, fuente ausente, yes sin pruebas, partial/blocked y derivados futuros. Validar nueve hijos F023.x/F064.x y 41 D-* históricos sin bloquear nuevas variantes. No declarar script aprobado sin ejecución real.
Paridad.md sigue siendo dictamen humano con evidencia. Antes de implementar un bloque, convertir sus criterios a casos de contrato reproducibles sin alterar los originales; no hace falta inventar resultados de referencia faltantes. Los requisitos pendientes se mantienen en la cola.

## Evidencia mínima por entrega
commit/diff, hito e IDs F/T/hijos, archivos, decisiones y desvíos autorizados, comandos para usuario, fixtures, observación esperada, logs reales cuando existan, estado de auditoría y bloqueos. Registro de resultados del original y réplica separado. Se conserva el historial; no reescribir resultados previos como si hubieran sucedido.
Las [ampliaciones A-01…A-12](AMPLIACIONES-SCODE-CLI.md) se verifican por separado y se trazan a F/T cuando corresponda; no alteran los denominadores históricos. La biblioteca de skills del producto y su aprendizaje experiencial son distintos de las skills de desarrollo de Codex.
