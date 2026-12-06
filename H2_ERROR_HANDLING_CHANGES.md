# Cambios realizados al manejo de errores 403

## Resumen

Se ha verificado que la implementación actual ya trataba correctamente los errores 403 como "bloqueados" en lugar de "no soportados", según los requisitos del hito H2. Se identificó y corrigió un problema en una prueba unitaria que impedía su ejecución correcta.

## Implementación actual

1. **Clasificación de errores en `wire.ts`:**
   - Los errores 401 y 403 se clasifican como `kind: "access"`
   - Esta clasificación ocurre en la línea 98:
   ```typescript
   const kind = unsupported ? "unsupported" : status === 401 || status === 403 ? "access" : status === 429 ? "rate" : "remote";
   ```

2. **Transformación en `probeTools`:**
   - Los errores de tipo "access" se convierten en estado "blocked"
   - Esta transformación ocurre en las líneas 85-87:
   ```typescript
   if (error instanceof ProviderError) {
     const status = error.kind === "access" ? "blocked" : error.kind === "unsupported" ? "unsupported" : "indeterminate";
     return evidence(profile, status, error.message);
   }
   ```

## Cambios realizados

1. **Corrección en prueba unitaria (`tests/h2.test.ts`):**
   - Se modificó la llamada a `listModels` y `probeTools` para proporcionar un secreto ("some-secret")
   - Esto corrige el problema donde la prueba fallaba porque los perfiles con credenciales requerían un secreto para funcionar

## Verificación

Las pruebas confirman que:
1. Los errores 403 se clasifican correctamente como errores de tipo "access"
2. En el contexto de `probeTools`, estos errores se traducen a estado "blocked"
3. El comportamiento es consistente en todos los componentes relacionados

Esto cumple con los requisitos del hito H2 que establece que los errores 403 deben interpretarse como "bloqueados" en lugar de "no soportados".