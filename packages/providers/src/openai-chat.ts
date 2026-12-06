import type { JsonObject, ModelAdapter, ModelMessage, ToolCall, ToolSpec } from "../../core/src/contracts.ts";
import { ProviderError, record, type ProviderProfile } from "./profile.ts";
import { frames, index, items, object, send, string, toolCall, truncated, usage } from "./wire.ts";
import type { Attachment } from "./compatible.ts";
import { checkedAttachment, functions, images, userAttachments } from "./compatible.ts";

function openaiMessages(messages: readonly ModelMessage[]): JsonObject[] {
  return messages.map((message): JsonObject => {
    if (message.role === "tool") {
      // Formatear respuestas de herramientas
      return { 
        role: "tool", 
        tool_call_id: message.callId, 
        content: typeof message.result.output === "string" 
          ? message.result.output 
          : JSON.stringify(message.result.output) 
      };
    }
    
    if (message.role === "assistant" && message.calls?.length) {
      // Formatear llamadas a herramientas del asistente
      const calls = message.calls.map((call): JsonObject => ({
        id: call.id,
        type: "function",
        function: { 
          name: call.name, 
          arguments: JSON.stringify(call.args) 
        }
      }));
      return { 
        role: "assistant", 
        content: message.text || null, 
        tool_calls: calls 
      };
    }
    
    const attachments = userAttachments(message);
    if (!attachments.length) {
      // Mensaje simple de texto
      return { role: message.role, content: message.text };
    }
    
    // Mensaje con adjuntos
    const content: JsonObject[] = [{ type: "text", text: message.text }];
    // OpenAI soporta imágenes y algunos tipos de archivos
    const allowed = [...images, "application/pdf", "audio/mpeg", "audio/wav"];
    
    for (const value of attachments) {
      const attachment = checkedAttachment(value, allowed);
      if (attachment.mimeType === "application/pdf") {
        content.push({ 
          type: "file", 
          file: { 
            filename: attachment.name ?? "document.pdf", 
            file_data: `data:${attachment.mimeType};base64,${attachment.data}` 
          } 
        });
      } else if (attachment.mimeType.startsWith("audio/")) {
        content.push({ 
          type: "input_audio", 
          input_audio: { 
            format: attachment.mimeType === "audio/wav" ? "wav" : "mp3", 
            data: attachment.data 
          } 
        });
      } else {
        content.push({ 
          type: "image_url", 
          image_url: { 
            url: `data:${attachment.mimeType};base64,${attachment.data}` 
          } 
        });
      }
    }
    
    return { role: "user", content };
  });
}

export function openaiChatAdapter(profile: ProviderProfile, secret: string | undefined): ModelAdapter {
  return { 
    async *stream(messages, tools, signal) {
      // Validar que las credenciales sean correctas
      if (profile.credential && !secret) {
        throw new ProviderError("Credencial del perfil no disponible.", "access");
      }
      
      // Preparar el cuerpo de la solicitud
      const requestBody: JsonObject = {
        model: profile.model,
        stream: true,
        messages: openaiMessages(messages),
        [profile.chatTokenLimit ?? "max_completion_tokens"]: profile.maxOutputTokens,
        ...((profile.chatUsage ?? true) ? { stream_options: { include_usage: true } } : {})
      };
      
      // Agregar herramientas si existen
      if (tools.length) {
        requestBody.tools = functions(tools).map((fn) => ({ 
          type: "function", 
          function: fn 
        }));
      }
      
      const response = await send(profile, secret, "chat/completions", signal, requestBody);
      
      const pending = new Map<number, { id: string; name: string; args: string }>();
      let reason: string | undefined;
      
      for await (const frame of frames(response, "sse")) {
        if (frame === "done") break;
        if (frame.error) throw new ProviderError("El proveedor interrumpió la generación.", "remote");
        
        // Procesar métricas de uso
        const metrics = record(frame.usage);
        const measured = usage(metrics?.prompt_tokens, metrics?.completion_tokens);
        if (measured) yield measured;
        
        // Procesar opciones (choices)
        for (const raw of frame.choices === undefined ? [] : items(frame.choices)) {
          const choice = object(raw, "choice");
          if (choice.index !== 0) throw new ProviderError("El proveedor devolvió una opción no solicitada.", "protocol");
          
          // Razón de finalización
          if (typeof choice.finish_reason === "string" && choice.finish_reason) {
            if (reason) throw new ProviderError("El proveedor duplicó el cierre de una opción.", "protocol");
            reason = choice.finish_reason;
          }
          
          // Delta de contenido
          const delta = record(choice.delta);
          if (typeof delta?.content === "string" && delta.content) {
            yield { type: "text", text: delta.content };
          }
          
          // Manejar llamadas a herramientas en fragmentos
          for (const part of delta?.tool_calls === undefined ? [] : items(delta.tool_calls)) {
            const chunk = object(part, "tool delta");
            const position = index(chunk.index);
            const state = pending.get(position) ?? { id: "", name: "", args: "" };
            const fn = record(chunk.function);
            
            // Acumular partes de la llamada a herramienta
            if (typeof chunk.id === "string" && chunk.id !== state.id) {
              state.id += chunk.id;
            }
            if (typeof fn?.name === "string" && fn.name !== state.name) {
              state.name += fn.name;
            }
            if (typeof fn?.arguments === "string") {
              state.args += fn.arguments;
            }
            
            // Validar tamaño máximo
            if (state.args.length > 2_000_000) {
              throw new ProviderError("Argumentos de herramientas demasiado grandes.", "protocol");
            }
            
            pending.set(position, state);
          }
        }
      }
      
      // Validar que haya una razón de finalización
      if (!reason) return truncated();
      
      // Procesar las llamadas a herramientas completas
      if (reason === "tool_calls") {
        if (!pending.size) return truncated();
        
        // Ordenar y convertir las llamadas acumuladas
        const calls = [...pending.entries()]
          .sort(([left], [right]) => left - right)
          .map(([, { id, name, args }]) => toolCall(id, name, args));
          
        // Emitir todas las llamadas a herramientas
        for (const call of calls) {
          yield { type: "call", call };
        }
        
        yield { type: "end", reason: "tools" };
      } else if (["length", "content_filter"].includes(reason)) {
        // Finalización por límite o filtro de contenido
        yield { type: "end", reason: "limit" };
      } else if (reason === "stop" && !pending.size) {
        // Finalización normal
        yield { type: "end", reason: "stop" };
      } else {
        // Estado inconsistente
        return truncated();
      }
    } 
  };
}
