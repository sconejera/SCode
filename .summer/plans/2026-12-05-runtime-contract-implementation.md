# Runtime Contract Implementation Plan

> **For agentic workers:** implement this plan task-by-task, in order, checking off each step as it lands. Steps use checkbox (`- [ ]`) syntax for tracking. Dispatch a fresh subagent per task where the tasks are independent (see dispatching-parallel-agents), otherwise execute inline with a review checkpoint after each task.

**Goal:** Implement missing components from runtime-contract.md to ensure compliance with operational specifications

**Architecture:** Minimal modifications to existing codebase to add specified features without breaking existing functionality

**Tech Stack:** TypeScript, Bun, SQLite

---

### Task 1: Implement TaskState in contracts.ts

**Files:**
- Modify: `packages/core/src/contracts.ts`

- [ ] **Step 1: Define TaskState type**

Modify contracts.ts to add TaskState type definition matching TurnState semantics with parentTurnId

- [ ] **Step 2: Add related interfaces**

Add agent_task table interface and any other required interfaces for TaskState implementation

- [ ] **Step 3: Verify compilation**

Run tsc to ensure no type errors

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/contracts.ts
git commit -m "feat: add TaskState type to contracts"
```

### Task 2: Add restore system to journal.ts

**Files:**
- Modify: `packages/core/src/journal.ts`

- [ ] **Step 1: Analyze checkpoint system**

Examine existing checkpoint functionality to understand integration points

- [ ] **Step 2: Add restore method**

Implement restore functionality in Journal class according to contract specification

- [ ] **Step 3: Add checkpoint validation**

Add validation for incomplete JSON fragments before execution

- [ ] **Step 4: Ensure idempotency key consistency**

Verify all references use "idempotency key" terminology consistently

- [ ] **Step 5: Verify compilation**

Run tsc to ensure no type errors

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/journal.ts
git commit -m "feat: implement restore system and effect reconciliation in journal"
```

### Task 3: Implement explicit effect reconciliation mechanism

**Files:**
- Modify: `packages/core/src/journal.ts`

- [ ] **Step 1: Enhance reconciliation API**

Extend existing reconcile method with explicit effect reconciliation parameters

- [ ] **Step 2: Add validation methods**

Implement validation for fragment completeness before execution

- [ ] **Step 3: Verify integration**

Ensure new reconciliation mechanism integrates properly with existing outcome_unknown handling

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/journal.ts
git commit -m "feat: enhance effect reconciliation mechanism"
```