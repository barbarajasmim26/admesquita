# Architecture

- Use `payment-summary` for dashboard and monthly-panel live totals: match duplicates by tenant, reference month and amount, exclude inactive/orphan accounts, and keep overdue separate from in-time receivables so receipt extras never offset another debt.