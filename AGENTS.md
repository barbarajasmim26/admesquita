# Architecture

- Keep payment classification in `supabase/functions/_shared/payment-summary.ts`, re-exported to the frontend: live totals exclude inactive/orphan accounts, match duplicates by tenant/reference month/amount, and separate overdue from in-time receivables; the payment cycle shifts the effective deadline with month-end clamping, and paid records are never rewritten by classification.
- The late-rent calculator is a read-only simulation using `calcLateFee` and the shared effective deadline, so calculations never create or modify payment records.