import { dataDirectory } from "./data-dir.ts";
import { promises as fs } from "fs";
import os from "os";

const { AES, enc, lib, PBKDF2 } = require("crypto-js");

// Tipos para las credenciales
export type CredentialKey = string;
export type CredentialValue = string;

// Constantes para configuración
const CREDENTIALS_FILENAME = "credentials.json";
const KEY_LENGTH = 256 / 32; // 256 bits
const IV_LENGTH = 128 / 8;   // 128 bits
const SALT_LENGTH = 128 / 8; // 128 bits
const ITERATIONS = 10000;

/**
 * Interface para el almacenamiento de credenciales
 */
interface CredentialsStorage {
  set(key: CredentialKey, value: CredentialValue): Promise<void>;
  get(key: CredentialKey): Promise<CredentialValue | null>;
  delete(key: CredentialKey): Promise<void>;
  list(): Promise<CredentialKey[]>;
}

/**
 * Implementación usando Bun.secrets cuando está disponible
 */
class BunSecretsStorage implements CredentialsStorage {
  async set(key: CredentialKey, value: CredentialValue): Promise<void> {
    // @ts-ignore - Bun.secret es experimental
    await Bun.secret.set(key, value);
  }

  async get(key: CredentialKey): Promise<CredentialValue | null> {
    try {
      // @ts-ignore - Bun.secret es experimental
      return await Bun.secret.get(key) || null;
    } catch {
      return null;
    }
  }

  async delete(key: CredentialKey): Promise<void> {
    // @ts-ignore - Bun.secret es experimental
    await Bun.secret.delete(key);
  }

  async list(): Promise<CredentialKey[]> {
    // @ts-ignore - Bun.secret es experimental
    return await Bun.secret.list() || [];
  }
}

/**
 * Fallback usando keyring del sistema operativo
 */
class SystemKeyringStorage implements CredentialsStorage {
  private serviceName: string;

  constructor(serviceName: string = "scode") {
    this.serviceName = serviceName;
  }

  async set(key: CredentialKey, value: CredentialValue): Promise<void> {
    const keytar = this.getKeytar();
    if (keytar) {
      await keytar.setPassword(this.serviceName, key, value);
    } else {
      throw new Error("keytar no disponible");
    }
  }

  async get(key: CredentialKey): Promise<CredentialValue | null> {
    try {
      const keytar = this.getKeytar();
      if (keytar) {
        return await keytar.getPassword(this.serviceName, key);
      }
    } catch {
      // Falla silenciosamente si keytar no está disponible
    }
    return null;
  }

  async delete(key: CredentialKey): Promise<void> {
    const keytar = this.getKeytar();
    if (keytar) {
      await keytar.deletePassword(this.serviceName, key);
    }
  }

  async list(): Promise<CredentialKey[]> {
    const keytar = this.getKeytar();
    if (keytar) {
      const accounts = await keytar.findCredentials(this.serviceName);
      return accounts.map((acc: { account: string }) => acc.account);
    }
    return [];
  }

  private getKeytar() {
    try {
      // Intentamos cargar keytar dinámicamente
      return require("keytar");
    } catch {
      return null;
    }
  }
}

/**
 * Fallback usando cifrado local para cuando no hay keyring
 */
class EncryptedLocalStorage implements CredentialsStorage {
  private filepath: string;
  private encryptionKey: string;

  constructor() {
    this.filepath = `${dataDirectory()}/${CREDENTIALS_FILENAME}`;
    // Generamos una clave desde el hostname y un valor fijo
    this.encryptionKey = PBKDF2(os.hostname(), "scode_credentials", {
      keySize: KEY_LENGTH,
      iterations: ITERATIONS
    }).toString();
  }

  async set(key: CredentialKey, value: CredentialValue): Promise<void> {
    const credentials = await this.loadCredentials();
    credentials[key] = this.encrypt(value);
    await this.saveCredentials(credentials);
  }

  async get(key: CredentialKey): Promise<CredentialValue | null> {
    const credentials = await this.loadCredentials();
    const encryptedValue = credentials[key];
    if (!encryptedValue) return null;
    
    try {
      return this.decrypt(encryptedValue);
    } catch {
      return null;
    }
  }

  async delete(key: CredentialKey): Promise<void> {
    const credentials = await this.loadCredentials();
    delete credentials[key];
    await this.saveCredentials(credentials);
  }

  async list(): Promise<CredentialKey[]> {
    const credentials = await this.loadCredentials();
    return Object.keys(credentials);
  }

  private async loadCredentials(): Promise<Record<string, string>> {
    try {
      await fs.access(this.filepath);
      const encryptedData = await fs.readFile(this.filepath, "utf-8");
      const decryptedData = this.decrypt(encryptedData);
      return JSON.parse(decryptedData);
    } catch {
      return {};
    }
  }

  private async saveCredentials(credentials: Record<string, string>): Promise<void> {
    // Crear directorio si no existe
    await fs.mkdir(dataDirectory(), { recursive: true });
    
    // Encriptar y guardar
    const data = JSON.stringify(credentials);
    const encryptedData = this.encrypt(data);
    await fs.writeFile(this.filepath, encryptedData, { mode: 0o600 });
  }

  private encrypt(text: string): string {
    // Generar salt aleatorio
    const salt = lib.WordArray.random(SALT_LENGTH);
    
    // Derivar clave usando PBKDF2
    const key = PBKDF2(this.encryptionKey, salt, {
      keySize: KEY_LENGTH,
      iterations: ITERATIONS
    });
    
    // Generar IV aleatorio
    const iv = lib.WordArray.random(IV_LENGTH);
    
    // Encriptar
    const encrypted = AES.encrypt(text, key, { iv });
    
    // Concatenar salt, iv y datos encriptados
    const result = salt.concat(iv).concat(encrypted.ciphertext);
    return result.toString(enc.Base64);
  }

  private decrypt(encryptedText: string): string {
    try {
      // Convertir de Base64
      const data = enc.Base64.parse(encryptedText);
      
      // Extraer partes
      const salt = lib.WordArray.create(data.words.slice(0, SALT_LENGTH / 4));
      const iv = lib.WordArray.create(
        data.words.slice(SALT_LENGTH / 4, (SALT_LENGTH + IV_LENGTH) / 4)
      );
      const ciphertext = lib.WordArray.create(
        data.words.slice((SALT_LENGTH + IV_LENGTH) / 4)
      );
      
      // Derivar clave usando PBKDF2
      const key = PBKDF2(this.encryptionKey, salt, {
        keySize: KEY_LENGTH,
        iterations: ITERATIONS
      });
      
      // Desencriptar
      const decrypted = AES.decrypt(
        { ciphertext } as any, 
        key, 
        { iv }
      );
      
      return decrypted.toString(enc.Utf8);
    } catch (error) {
      throw new Error("Failed to decrypt credentials");
    }
  }
}

/**
 * Factory para obtener el almacenamiento apropiado
 */
async function getStorage(): Promise<CredentialsStorage> {
  // Verificar si Bun.secrets está disponible
  // @ts-ignore
  if (typeof Bun !== "undefined" && typeof Bun.secret !== "undefined") {
    return new BunSecretsStorage();
  }
  
  // Para sistemas donde keytar puede estar disponible
  try {
    // Intentamos crear el almacenamiento de keyring
    const keyringStorage = new SystemKeyringStorage();
    // Verificamos si keytar está realmente disponible
    const keytar = (keyringStorage as any).getKeytar();
    if (keytar) {
      return keyringStorage;
    }
  } catch (error) {
    // Falla silenciosamente
    console.debug("keytar no disponible, usando almacenamiento cifrado local:", (error as Error).message);
  }
  
  // Fallback a almacenamiento cifrado local
  return new EncryptedLocalStorage();
}

/**
 * Establece una credencial de forma segura
 * @param key - La clave de la credencial
 * @param value - El valor de la credencial
 */
export async function setCredential(key: CredentialKey, value: CredentialValue): Promise<void> {
  const storage = await getStorage();
  await storage.set(key, value);
}

/**
 * Obtiene una credencial de forma segura
 * @param key - La clave de la credencial
 * @returns El valor de la credencial o null si no existe
 */
export async function getCredential(key: CredentialKey): Promise<CredentialValue | null> {
  const storage = await getStorage();
  return await storage.get(key);
}

/**
 * Elimina una credencial de forma segura
 * @param key - La clave de la credencial
 */
export async function deleteCredential(key: CredentialKey): Promise<void> {
  const storage = await getStorage();
  await storage.delete(key);
}

/**
 * Lista todas las claves de credenciales disponibles
 * @returns Array de claves de credenciales
 */
export async function listCredentials(): Promise<CredentialKey[]> {
  const storage = await getStorage();
  return await storage.list();
}
