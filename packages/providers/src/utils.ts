/**
 * Valida que un nombre sea una variable de entorno válida
 * - Debe comenzar con letra o guion bajo
 * - Solo puede contener caracteres alfanuméricos y guiones bajos
 * - No puede ser una palabra reservada de JavaScript
 */
export function validateEnvironmentVariableName(name: string): boolean {
  // Verificar que no esté vacío
  if (!name) return false;
  
  // Verificar longitud razonable
  if (name.length > 255) return false;
  
  // Verificar que comience con letra o guion bajo
  if (!/^[a-zA-Z_]/.test(name)) return false;
  
  // Verificar que solo contenga caracteres alfanuméricos y guiones bajos
  if (!/^[a-zA-Z0-9_]+$/.test(name)) return false;
  
  // Palabras reservadas de JavaScript que no deberían usarse como nombres de variables
  const reservedWords = new Set([
    'abstract', 'await', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class',
    'const', 'continue', 'debugger', 'default', 'delete', 'do', 'double', 'else',
    'enum', 'export', 'extends', 'false', 'final', 'finally', 'float', 'for',
    'function', 'goto', 'if', 'implements', 'import', 'in', 'instanceof', 'int',
    'interface', 'let', 'long', 'native', 'new', 'null', 'package', 'private',
    'protected', 'public', 'return', 'short', 'static', 'super', 'switch',
    'synchronized', 'this', 'throw', 'throws', 'transient', 'true', 'try',
    'typeof', 'var', 'void', 'volatile', 'while', 'with', 'yield'
  ]);
  
  // Verificar que no sea una palabra reservada
  if (reservedWords.has(name.toLowerCase())) return false;
  
  return true;
}