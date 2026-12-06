// Simple test to verify our DI modules can be imported without errors
import { DependencyContainer } from "../packages/core/src/DependencyContainer.ts";
import { ServiceLocator } from "../packages/core/src/ServiceLocator.ts";
import { PermissionManager } from "../packages/core/src/PermissionManager.ts";

console.log("DependencyContainer, ServiceLocator, and PermissionManager imported successfully");

// Test basic functionality
const container = new DependencyContainer();
container.register("test", () => "Hello World", true);
const result = container.resolve<string>("test");
console.log("Container resolves:", result);

// Test ServiceLocator initialization
ServiceLocator.initialize();
console.log("ServiceLocator initialized successfully");

// Test PermissionManager through ServiceLocator
const pm = ServiceLocator.getPermissionManager();
console.log("PermissionManager accessed through ServiceLocator:", pm instanceof PermissionManager);

export {};