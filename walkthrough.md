# Security Summary

**Reviewed Files**: 26
**Issues Resolved**: 4

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Lead Seller Ownership Check | `firestore.rules`, `src/context/VoltPakContext.tsx` | 599, 2609 | Lead creation verified that the referenced marketplace item existed, without confirming that `sellerUid` matched the listing's actual owner (and client submission fell back to the buyer's UID if `sellerUid` was absent in local state). | Medium | Fixed | Added a Firestore rule check requiring `sellerUid` on new leads to match the marketplace item's `sellerUid`, and updated `submitMarketplaceInquiry` to fetch the authoritative listing document when needed before submitting. |
| Profile Vehicle Array Validation | `firestore.rules` | 210 | The user profile rule validated only the first item of `garageVehicles`, leaving indices 1–3 unchecked for string type and length limits. | Low | Fixed | Added explicit type and length (`2..80` characters) validation across all four allowed entries (indices 0–3) in `garageVehicles`. |
| Numeric Bounds & Status Guards | `src/context/VoltPakContext.tsx` | 1928, 2115, 2325, 2499, 2535 | `NaN` or non-finite values in charging energy, wallet top-ups, station bay/kW setup, or card limit updates could bypass `Math.max`/`Math.min` clamping, and `updateVoltraCard` did not explicitly check status values before sending to Firestore. | Low | Fixed | Added `Number.isFinite` and positive-value checks on energy, top-ups, and card limits, clamped hosted station bays/ports (`1..24`) and connectors (`1..5`), and restricted card status updates to `'ordered'`, `'active'`, or `'frozen'`. |
| Predictable Hold & Card Codes | `src/context/VoltPakContext.tsx`, `src/screens/ListChargerScreen.tsx` | 67, 1699, 2494, 90 | Bay reservation codes, Voltra Card numbers, and host confirmation codes were generated with `Math.random()`. | Low | Fixed | Replaced `Math.random()` with a rejection-sampled `window.crypto.getRandomValues` helper (`generateSecureFourDigitCode`) for unpredictable code generation. |

> **Dependency Audit Note**: Running `bun audit` flagged two transitive advisories in `@grpc/grpc-js@1.9.16` pulled in by `@firebase/firestore` inside `firebase@13.4.0`. Because `@grpc/grpc-js` is a Node.js transport dependency not executed in the Vite browser bundle, runtime browser exposure does not apply, and `firebase` is already at the latest compatible release installed in `package.json`.

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Access Control & Ownership | `firestore.rules` | Default-deny root rule, authenticated ownership checks (`isOwner`, `hostUid`, `buyerUid`, `sellerUid`), field-level `affectedKeys().hasOnly(...)` update allowlists, and strict role immutability prevent cross-user reads or privilege escalation. |
| PII Isolation | `firestore.rules`, `src/context/VoltPakContext.tsx` | Sensitive host bank/Raast/IBAN details (`hostAccounts`), host phone submissions (`hostApplications`), and buyer inquiries (`leads`) are separated from public `stations` and `marketplace` documents, and only masked labels appear in public UI. |
| Secrets & Environment Handling | `.env.example`, `src/firebase.ts`, `src/utils/maps.ts` | No private backend secrets or admin credentials exist in source; Maps demo keys and client Firebase config are kept out of privileged paths, and `.env` patterns are excluded from builds. |
| Safe Rendering & Storage | `src/App.tsx`, `src/screens/*` | All user-entered strings render through React JSX text bindings with zero raw HTML injection (`dangerouslySetInnerHTML`, `innerHTML`, or `eval`), and `localStorage` holds only non-sensitive UI theme and corridor preferences. |
| Build & Rules Validation | `firestore.rules`, `package.json` | Security rules pass `@firebase/eslint-plugin-security-rules` linting (`npx eslint firestore.rules`) and are deployed cleanly alongside a zero-error TypeScript and Vite production build. |

---

## PoC Verification

### 1. Marketplace Lead Seller UID Spoofing

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Cross-Document Ownership Validation |
| Impact | Medium |
| Affected File | `firestore.rules:591-599`, `src/context/VoltPakContext.tsx:2609-2636` |
| Test Scenario | Signed-in user `buyer_123` submits a `create` request to `/leads/lead-test` referencing marketplace item `byd-atto-3` (owned by `dealer_999`), but supplies a forged `sellerUid: "attacker_777"`. |

#### How It Was Fixed
Firestore's `leads/{leadId}` `allow create` rule now reads the target `/marketplace/{itemId}` document on the server and requires its `sellerUid` to match the incoming lead's `sellerUid`. On the client, `submitMarketplaceInquiry` fetches `/marketplace/{itemId}` directly if `sellerUid` is missing from local state and aborts rather than falling back to the buyer's UID.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Forged payload `{ buyerUid: "buyer_123", sellerUid: "attacker_777", itemId: "byd-atto-3", status: "New", ... }` arrives at Firestore `leads/lead-test`. | Request enters rule evaluation |
| 2 | Evaluates `firestore.rules:598-599`: checks `exists(/marketplace/byd-atto-3)` (true), then checks `get(/marketplace/byd-atto-3).data.sellerUid == "attacker_777"`. | Condition evaluates to `false` (`"dealer_999" != "attacker_777"`) |
| 3 | Firestore rejects the write with `PERMISSION_DENIED` before any document is stored or `attacker_777` gains read access. | **Handled Safely** |

#### Conclusion
**Fix Verified** - A signed-in user can no longer attach an arbitrary `sellerUid` to a buyer lead or route customer contact details to an unauthorized account.

---

### 2. Unchecked Elements in `garageVehicles` Profile List

#### Summary
| Field | Value |
|---|---|
| Issue Type | Incomplete Input Schema Validation |
| Impact | Low |
| Affected File | `firestore.rules:210-217` |
| Test Scenario | Signed-in user updates `/users/{uid}` with `garageVehicles: ["BYD Atto 3 (CCS2 · 60 kWh)", 99999, "", "x"]`. |

#### How It Was Fixed
Expanded `isValidUserProfile` in `firestore.rules` to validate indices `0`, `1`, `2`, and `3` individually so every element present in `garageVehicles` must be a string between 2 and 80 characters.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Update payload reaches `/users/{uid}` `allow update`. | Request enters rule evaluation |
| 2 | `isValidUserProfile(incoming())` evaluates index `1` (`99999`) at `firestore.rules:214` (`garageVehicles[1] is string`). | Condition evaluates to `false` |
| 3 | Firestore rejects the update before persisting malformed or oversized list items. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Every slot in a driver's multi-vehicle garage list is strictly type- and length-checked at the database boundary.

---

### 3. Non-Finite Numeric Inputs & Unvalidated Card Status Updates

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Numeric & Enum Input Validation |
| Impact | Low |
| Affected File | `src/context/VoltPakContext.tsx:1928, 2115, 2325, 2499, 2535` |
| Test Scenario | Calling `topUpWallet(Number.NaN)`, `completeChargingSession(Number.NaN)`, `addHostedStation({ ..., bays: 50, kw: Number.NaN })`, or `updateVoltraCard({ status: 'none' })`. |

#### How It Was Fixed
Added explicit `Number.isFinite` and positive-value checks in `topUpWallet`, `completeChargingSession`, `orderVoltraCard`, and `updateVoltraCard`, clamped station `bays`/`ports` to `1..24` and `connectors` to `1..5`, and validated card status updates against `['ordered', 'active', 'frozen']`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `Number.NaN` enters `topUpWallet` or `completeChargingSession`, or `bays: 50` enters `addHostedStation`. | Input enters context handler |
| 2 | `Number.isFinite(...)` guard at `VoltPakContext.tsx:1928` / `2325` immediately catches non-finite values; `Math.min(24, ...)` at `VoltPakContext.tsx:2115` caps station ports; `allowedStatuses.includes(...)` at `VoltPakContext.tsx:2536` checks status transitions. | Invalid inputs rejected or safely bounded before `writeBatch` / `updateDoc` |
| 3 | No `NaN` balances, oversized station arrays, or invalid card statuses reach Firestore. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Client state mutations reject non-finite numbers and invalid status values before constructing Firestore payloads.

---

### 4. Weak Random Generation for Bay Hold & Card Numbers

#### Summary
| Field | Value |
|---|---|
| Issue Type | Predictable Code Generation |
| Impact | Low |
| Affected File | `src/context/VoltPakContext.tsx:67-79, 1699, 2494`, `src/screens/ListChargerScreen.tsx:90` |
| Test Scenario | Generating reservation hold codes (`VP-...`), Voltra Card numbers (`VT-XXXX-XXXX`), and host confirmation codes (`VP-HOST-XXXX`). |

#### How It Was Fixed
Replaced `Math.random()` with `generateSecureFourDigitCode()`, which uses `window.crypto.getRandomValues` with rejection sampling over `[1000, 9999]`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Driver confirms a bay hold, orders a Voltra Card, or submits a hosted charger. | Code generator invoked |
| 2 | `generateSecureFourDigitCode()` at `VoltPakContext.tsx:67-79` draws unbiased 32-bit cryptographic entropy from `window.crypto.getRandomValues`. | Unpredictable 4-digit segment produced |
| 3 | Formatted code (`VP-...` / `VT-...` / `VP-HOST-...`) is stored or displayed without relying on `Math.random()`. | **Handled Safely** |

#### Conclusion
**Fix Verified** - All user-facing hold codes, card identifiers, and host reference numbers now use Web Crypto randomness.
