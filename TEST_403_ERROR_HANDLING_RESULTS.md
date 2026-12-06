# Test Results: 403 Error Handling in probeTools

## Objective
Verify that HTTP 403 (and 401) errors are correctly handled as "blocked" status in the `probeTools` function.

## Test Execution
- Created a test profile with invalid credentials to trigger an authentication error
- Called `probeTools` with the invalid profile
- Examined the resulting capability evidence

## Results
✅ **SUCCESS**: Authentication errors are correctly handled as "blocked" status

```
📊 Probe result: {
  status: "blocked",
  source: "El proveedor devolvió HTTP 401.",
  checkedAt: "2026-12-05T22:52:26.837Z",
  fingerprint: "[\"test-403-profile\",\"openai-chat\",\"https://api.openai.com/v1\",\"gpt-3.5-turbo\",\"INVALID_API_KEY\",null,null,null]",
}
```

## Implementation Details Verified

1. **Error Classification in wire.ts** (line 99):
   ```typescript
   const kind = unsupported ? "unsupported" : status === 401 || status === 403 ? "access" : status === 429 ? "rate" : "remote";
   ```
   HTTP status codes 401 and 403 are correctly classified as "access" errors.

2. **Status Mapping in index.ts** (line 88):
   ```typescript
   const status = error.kind === "access" ? "blocked" : error.kind === "unsupported" ? "unsupported" : "indeterminate";
   ```
   "access" errors are properly mapped to "blocked" status when probing capabilities.

## Conclusion
The error handling mechanism works correctly. When a provider returns HTTP 401 or 403 errors (authentication/access denied), the `probeTools` function correctly identifies this as a "blocked" status rather than treating it as an unsupported capability or leaving it indeterminate.

This ensures that access-related issues are properly distinguished from capability limitations in the SCode CLI profile system.