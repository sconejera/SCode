import { expect, test, describe } from "bun:test";
import { gitTools } from "../packages/tools/src/git.ts";

describe("H3-GIT Validación de Herramientas Git", () => {
  // Test 1: Verificación de registro de todas las herramientas Git
  test("H3-GIT-01: Validar registro completo de herramientas Git (15 operaciones)", () => {
    const tools = gitTools();
    
    // Verificación de cantidad total
    expect(tools).toHaveLength(15);
    
    // Lista de todas las herramientas Git requeridas según especificación H3
    const expectedTools = [
      "git_status", "git_diff", "git_commit", "git_push", "git_pull",
      "git_checkout", "git_log", "git_branch", "git_merge", "git_add",
      "git_reset", "git_remote", "git_stash", "git_fetch", "git_tag"
    ];
    
    const toolNames = tools.map(tool => tool.name);
    
    // Verificar que todas las herramientas requeridas están presentes
    for (const expectedTool of expectedTools) {
      expect(toolNames).toContain(expectedTool);
    }
    
    // Verificar estructura básica de cada herramienta
    for (const tool of tools) {
      expect(tool.name).toMatch(/^git_/);
      expect(tool.description).toBeTruthy();
      expect(tool.description.length).toBeGreaterThan(10);
      expect(tool.effect).toBe("process");
      expect(tool.schema).toBeDefined();
      expect(typeof tool.run).toBe("function");
    }
  });

  // Test 2: Validación de esquemas de herramientas
  test("H3-GIT-02: Validación de esquemas y estructuras de herramientas", () => {
    const tools = gitTools();
    
    // Verificar que todas las herramientas tienen esquemas válidos
    for (const tool of tools) {
      expect(tool.schema).toBeDefined();
      expect(tool.schema.type).toBe("object");
      
      // Todos los esquemas deben tener additionalProperties: false para seguridad
      expect(tool.schema.additionalProperties).toBe(false);
      
      // Verificar que las propiedades están bien definidas
      expect(tool.schema.properties).toBeDefined();
    }
  });

  // Test 3: Validación específica de esquema git_commit
  test("H3-GIT-03: Validación de esquema git_commit", () => {
    const tools = gitTools();
    const commitTool = tools.find(t => t.name === "git_commit");
    expect(commitTool).toBeDefined();
    
    if (commitTool) {
      const schema = commitTool.schema;
      
      // Verificar propiedad message requerida
      expect(schema.required).toContain("message");
      expect(schema.properties.message).toBeDefined();
      expect(schema.properties.message.type).toBe("string");
      expect(schema.properties.message.minLength).toBe(1);
      
      // Verificar propiedad allowEmpty opcional
      expect(schema.properties.allowEmpty).toBeDefined();
      expect(schema.properties.allowEmpty.type).toBe("boolean");
    }
  });

  // Test 4: Validación específica de esquema git_reset
  test("H3-GIT-04: Validación de esquema git_reset", () => {
    const tools = gitTools();
    const resetTool = tools.find(t => t.name === "git_reset");
    expect(resetTool).toBeDefined();
    
    if (resetTool) {
      const schema = resetTool.schema;
      
      // Verificar modo de reset con valores permitidos
      expect(schema.properties.mode).toBeDefined();
      expect(schema.properties.mode.enum).toEqual(["soft", "mixed", "hard"]);
      
      // Verificar otras propiedades
      expect(schema.properties.commit).toBeDefined();
      expect(schema.properties.commit.type).toBe("string");
      expect(schema.properties.filePath).toBeDefined();
    }
  });

  // Test 5: Validación específica de esquema git_log
  test("H3-GIT-05: Validación de esquema git_log", () => {
    const tools = gitTools();
    const logTool = tools.find(t => t.name === "git_log");
    expect(logTool).toBeDefined();
    
    if (logTool) {
      const schema = logTool.schema;
      
      // Verificar límites de limit
      expect(schema.properties.limit).toBeDefined();
      expect(schema.properties.limit.minimum).toBe(1);
      expect(schema.properties.limit.maximum).toBe(100);
      
      // Verificar otras propiedades
      expect(schema.properties.format).toBeDefined();
      expect(schema.properties.author).toBeDefined();
      expect(schema.properties.since).toBeDefined();
    }
  });

  // Test 6: Validación específica de esquema git_diff
  test("H3-GIT-06: Validación de esquema git_diff", () => {
    const tools = gitTools();
    const diffTool = tools.find(t => t.name === "git_diff");
    expect(diffTool).toBeDefined();
    
    if (diffTool) {
      const schema = diffTool.schema;
      
      // Verificar propiedades booleanas
      expect(schema.properties.staged).toBeDefined();
      expect(schema.properties.staged.type).toBe("boolean");
      
      // Verificar propiedad de ruta
      expect(schema.properties.filePath).toBeDefined();
    }
  });

  // Test 7: Validación específica de esquema git_branch
  test("H3-GIT-07: Validación de esquema git_branch", () => {
    const tools = gitTools();
    const branchTool = tools.find(t => t.name === "git_branch");
    expect(branchTool).toBeDefined();
    
    if (branchTool) {
      const schema = branchTool.schema;
      
      // Verificar acciones de rama
      expect(schema.properties.create).toBeDefined();
      expect(schema.properties.delete).toBeDefined();
      expect(schema.properties.move).toBeDefined();
      expect(schema.properties.force).toBeDefined();
      expect(schema.properties.list).toBeDefined();
    }
  });

  // Test 8: Validación específica de esquema git_merge
  test("H3-GIT-08: Validación de esquema git_merge", () => {
    const tools = gitTools();
    const mergeTool = tools.find(t => t.name === "git_merge");
    expect(mergeTool).toBeDefined();
    
    if (mergeTool) {
      const schema = mergeTool.schema;
      
      // Verificar rama requerida
      expect(schema.required).toContain("branch");
      expect(schema.properties.branch).toBeDefined();
      expect(schema.properties.branch.type).toBe("string");
      
      // Verificar opciones de merge
      expect(schema.properties.noCommit).toBeDefined();
      expect(schema.properties.squash).toBeDefined();
      expect(schema.properties.noFastForward).toBeDefined();
    }
  });

  // Test 9: Validación específica de esquema git_remote
  test("H3-GIT-09: Validación de esquema git_remote", () => {
    const tools = gitTools();
    const remoteTool = tools.find(t => t.name === "git_remote");
    expect(remoteTool).toBeDefined();
    
    if (remoteTool) {
      const schema = remoteTool.schema;
      
      // Verificar acciones remotas
      expect(schema.properties.action).toBeDefined();
      expect(schema.properties.action.enum).toEqual(["list", "add", "remove"]);
      
      // Verificar propiedades de nombre y URL
      expect(schema.properties.name).toBeDefined();
      expect(schema.properties.url).toBeDefined();
    }
  });

  // Test 10: Validación específica de esquema git_tag
  test("H3-GIT-10: Validación de esquema git_tag", () => {
    const tools = gitTools();
    const tagTool = tools.find(t => t.name === "git_tag");
    expect(tagTool).toBeDefined();
    
    if (tagTool) {
      const schema = tagTool.schema;
      
      // Verificar acciones de tag
      expect(schema.properties.create).toBeDefined();
      expect(schema.properties.delete).toBeDefined();
      expect(schema.properties.list).toBeDefined();
      expect(schema.properties.annotated).toBeDefined();
      expect(schema.properties.message).toBeDefined();
    }
  });

  // Test 11: Validación de metadatos de herramientas
  test("H3-GIT-11: Validación de metadatos de herramientas", () => {
    const tools = gitTools();
    
    for (const tool of tools) {
      // Verificar nombre con prefijo git_
      expect(tool.name).toMatch(/^git_/);
      
      // Verificar descripción no vacía
      expect(tool.description).toBeDefined();
      expect(tool.description.length).toBeGreaterThan(10);
      
      // Verificar tipo de efecto
      expect(tool.effect).toBe("process");
      
      // Verificar función run
      expect(typeof tool.run).toBe("function");
    }
  });

  // Test 12: Validación de seguridad en esquemas
  test("H3-GIT-12: Validación de seguridad en esquemas", () => {
    const tools = gitTools();
    
    // Todas las herramientas deben tener additionalProperties: false
    for (const tool of tools) {
      expect(tool.schema.additionalProperties).toBe(false);
    }
    
    // Verificar propiedades de seguridad comunes
    for (const tool of tools) {
      const schema = tool.schema;
      if (schema.properties.cwd) {
        expect(schema.properties.cwd.type).toBe("string");
        expect(schema.properties.cwd.minLength).toBe(1);
        expect(schema.properties.cwd.maxLength).toBe(1024);
      }
      
      if (schema.properties.timeoutMs) {
        expect(schema.properties.timeoutMs.type).toBe("integer");
        expect(schema.properties.timeoutMs.minimum).toBe(1);
        expect(schema.properties.timeoutMs.maximum).toBe(300000);
      }
    }
  });

  // Test 13: Validación de descripciones en español
  test("H3-GIT-13: Validación de descripciones en español", () => {
    const tools = gitTools();
    
    const spanishDescriptions = [
      "Muestra el estado detallado del repositorio Git",
      "Muestra diferencias entre el árbol de trabajo y el índice",
      "Registra cambios en el repositorio con un mensaje de commit",
      "Actualiza referencias remotas junto con objetos asociados",
      "Incorpora cambios de un repositorio remoto",
      "Cambia ramas o restaura archivos del árbol de trabajo",
      "Muestra historial de commits con filtros y formatos personalizados",
      "Lista, crea o elimina ramas del repositorio",
      "Une una o más historiales de desarrollo juntos",
      "Agrega contenido de archivos al índice para el próximo commit",
      "Restablece el HEAD actual a un estado específico",
      "Administra conjuntos de repositorios rastreados",
      "Guarda temporalmente cambios sin hacer commit",
      "Descarga objetos y referencias de otro repositorio",
      "Crea, lista o elimina etiquetas de objetos"
    ];
    
    // Verificar que todas las descripciones estén en español
    for (const tool of tools) {
      expect(spanishDescriptions.some(desc => tool.description.includes(desc))).toBe(true);
    }
  });

  // Test 14: Validación de cobertura de operaciones Git requeridas
  test("H3-GIT-14: Cobertura de operaciones Git requeridas", () => {
    const tools = gitTools();
    const toolNames = tools.map(tool => tool.name);
    
    // Operaciones Git básicas requeridas según H3
    const basicOperations = [
      "git_status", "git_diff", "git_commit", "git_push", "git_pull"
    ];
    
    // Operaciones Git avanzadas requeridas según H3
    const advancedOperations = [
      "git_checkout", "git_log", "git_branch", "git_merge", "git_add",
      "git_reset", "git_remote", "git_stash", "git_fetch", "git_tag"
    ];
    
    // Verificar cobertura de operaciones básicas
    for (const op of basicOperations) {
      expect(toolNames).toContain(op);
    }
    
    // Verificar cobertura de operaciones avanzadas
    for (const op of advancedOperations) {
      expect(toolNames).toContain(op);
    }
  });

  // Test 15: Validación de consistencia de nombres
  test("H3-GIT-15: Consistencia de nombres y estructura", () => {
    const tools = gitTools();
    
    // Verificar consistencia en el nombramiento
    for (const tool of tools) {
      expect(tool.name).toMatch(/^git_[a-z]+$/); // formato git_xxxx
    }
    
    // Verificar unicidad de nombres
    const toolNames = tools.map(tool => tool.name);
    const uniqueNames = [...new Set(toolNames)];
    expect(toolNames).toHaveLength(uniqueNames.length);
  });
});
